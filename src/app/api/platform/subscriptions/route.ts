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

  const { error } = await admin
    .from("workspace_subscriptions")
    .update(patch as Database["public"]["Tables"]["workspace_subscriptions"]["Update"])
    .eq("workspace_id", workspaceId)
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
    acao: "atualizar_assinatura",
    detalhe: { workspace_id: workspaceId, ...patch } as Json,
  })

  return NextResponse.json({ ok: true })
}
