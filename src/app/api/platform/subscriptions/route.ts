import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { ehDonoPlataforma } from "@/lib/server/platform"
import type { Database, Json } from "@/lib/supabase/database.types"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const CICLOS = ["monthly", "annual"]
const BENEFICIOS = ["none", "A", "B"]
const STATUS = ["trial", "piloto", "ativa", "inadimplente", "cancelada", "suspensa"]
const IMPLANT_STATUS = ["pendente", "paga", "isenta", "nao_aplicavel"]
const METRICAS = [
  "users",
  "workspaces",
  "funnels",
  "whatsapp_numbers",
  "active_agents",
  "ai_conversations",
]

export async function PATCH(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  if (!(await ehDonoPlataforma(user))) {
    return NextResponse.json({ erro: "Acesso restrito ao proprietário." }, { status: 403 })
  }
  const admin = createAdminClient()
  if (!admin) return NextResponse.json({ erro: "Servidor indisponível." }, { status: 503 })

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const workspaceId = typeof body.workspaceId === "string" ? body.workspaceId : ""
  if (!/^[0-9a-f-]{36}$/i.test(workspaceId)) {
    return NextResponse.json({ erro: "Workspace inválido." }, { status: 400 })
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (typeof body.planSlug === "string" && body.planSlug) patch.plan_slug = body.planSlug
  if (CICLOS.includes(String(body.cycle))) patch.cycle = body.cycle
  if (BENEFICIOS.includes(String(body.annualBenefit))) patch.annual_benefit = body.annualBenefit
  if (STATUS.includes(String(body.status))) patch.status = body.status
  if (body.extras && typeof body.extras === "object") patch.extras = body.extras
  if (IMPLANT_STATUS.includes(String(body.implantationStatus))) {
    patch.implantation_status = body.implantationStatus
  }
  if (typeof body.implantationWaivedReason === "string") {
    patch.implantation_waived_reason = body.implantationWaivedReason.slice(0, 500) || null
  }
  if (typeof body.notes === "string") patch.notes = body.notes.slice(0, 1000) || null
  if (typeof body.currentPeriodEnd === "string" && body.currentPeriodEnd) {
    patch.current_period_end = new Date(body.currentPeriodEnd).toISOString()
  }
  if (typeof body.loyaltyUntil === "string") {
    patch.loyalty_until = body.loyaltyUntil || null
  }

  // Criar a assinatura quando o workspace ainda não tem uma; atualizar caso contrário.
  const { data: existente } = await admin
    .from("workspace_subscriptions")
    .select("workspace_id")
    .eq("workspace_id", workspaceId)
    .maybeSingle()

  let payload: Record<string, unknown>
  if (existente) {
    payload = { workspace_id: workspaceId, ...patch }
  } else {
    const { data: workspace } = await admin
      .from("workspaces")
      .select("id")
      .eq("id", workspaceId)
      .maybeSingle()
    if (!workspace) {
      return NextResponse.json({ erro: "Workspace não encontrado." }, { status: 404 })
    }

    const planSlug =
      typeof patch.plan_slug === "string" && patch.plan_slug ? patch.plan_slug : "essencial"
    const { data: plano } = await admin
      .from("plan_catalog")
      .select("slug, implantation_amount_brl")
      .eq("slug", planSlug)
      .maybeSingle()
    if (!plano) {
      return NextResponse.json({ erro: "Plano selecionado não existe no catálogo." }, { status: 400 })
    }

    const agora = new Date()
    const fimCiclo = new Date(agora)
    if (patch.cycle === "annual") fimCiclo.setFullYear(fimCiclo.getFullYear() + 1)
    else fimCiclo.setMonth(fimCiclo.getMonth() + 1)
    const fidelidade = new Date(agora)
    fidelidade.setFullYear(fidelidade.getFullYear() + 1)
    const valorImplantacao = Number(plano.implantation_amount_brl ?? 0)

    payload = {
      workspace_id: workspaceId,
      plan_slug: planSlug,
      cycle: patch.cycle === "annual" ? "annual" : "monthly",
      annual_benefit:
        typeof patch.annual_benefit === "string" ? patch.annual_benefit : "none",
      status: typeof patch.status === "string" ? patch.status : "trial",
      current_period_start: agora.toISOString(),
      current_period_end:
        typeof patch.current_period_end === "string"
          ? patch.current_period_end
          : fimCiclo.toISOString(),
      loyalty_until:
        patch.loyalty_until !== undefined
          ? patch.loyalty_until
          : patch.cycle === "annual"
            ? fidelidade.toISOString().slice(0, 10)
            : null,
      extras: patch.extras && typeof patch.extras === "object" ? patch.extras : {},
      implantation_amount_brl: valorImplantacao,
      implantation_status:
        typeof patch.implantation_status === "string"
          ? patch.implantation_status
          : valorImplantacao > 0
            ? "pendente"
            : "nao_aplicavel",
      implantation_waived_reason:
        typeof patch.implantation_waived_reason === "string"
          ? patch.implantation_waived_reason
          : null,
      notes: typeof patch.notes === "string" ? patch.notes : null,
      updated_at: agora.toISOString(),
    }
  }

  const { error } = await admin
    .from("workspace_subscriptions")
    .upsert(
      payload as Database["public"]["Tables"]["workspace_subscriptions"]["Insert"],
      { onConflict: "workspace_id" }
    )
  if (error) {
    return NextResponse.json({ erro: error.message }, { status: 500 })
  }

  // Overrides pontuais por métrica (valor null remove o override).
  if (Array.isArray(body.overrides)) {
    for (const item of body.overrides as Array<Record<string, unknown>>) {
      const metric = String(item.metric ?? "")
      if (!METRICAS.includes(metric)) continue
      if (item.limitValue === null || item.limitValue === undefined || item.limitValue === "") {
        await admin
          .from("workspace_limit_overrides")
          .delete()
          .eq("workspace_id", workspaceId)
          .eq("metric", metric)
      } else {
        const valor = Math.round(Number(item.limitValue))
        if (!Number.isFinite(valor)) continue
        const { error: erroOverride } = await admin
          .from("workspace_limit_overrides")
          .upsert(
            {
              workspace_id: workspaceId,
              metric,
              limit_value: valor,
              reason:
                typeof item.reason === "string" ? item.reason.slice(0, 500) : null,
              created_by: user.id,
            },
            { onConflict: "workspace_id,metric" }
          )
        if (erroOverride) {
          return NextResponse.json({ erro: erroOverride.message }, { status: 500 })
        }
      }
    }
  }

  await admin.from("platform_audit_log").insert({
    ator: user.id,
    acao: existente ? "atualizar_assinatura" : "criar_assinatura",
    detalhe: { workspace_id: workspaceId, ...patch } as Json,
  })

  return NextResponse.json({ ok: true, criado: !existente })
}
