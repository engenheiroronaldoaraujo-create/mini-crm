import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { ehDonoPlataforma } from "@/lib/server/platform"
import type { Json } from "@/lib/supabase/database.types"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function PATCH(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  if (!(await ehDonoPlataforma(user))) {
    return NextResponse.json(
      { erro: "Acesso restrito ao proprietário da plataforma." },
      { status: 403 }
    )
  }
  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json(
      { erro: "Servidor sem credenciais administrativas." },
      { status: 503 }
    )
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const workspaceId = String(body.workspaceId ?? "").trim()
  const monthlyAiCostUsd = Number(body.monthlyAiCostUsd)
  const monthlyVoiceMinutes = Number(body.monthlyVoiceMinutes)
  const monthlyMessages = Number(body.monthlyMessages)
  const recordingRetentionDays = Number(body.recordingRetentionDays)

  if (!/^[0-9a-f-]{36}$/i.test(workspaceId)) {
    return NextResponse.json({ erro: "Workspace inválido." }, { status: 400 })
  }
  if (
    !Number.isFinite(monthlyAiCostUsd) ||
    monthlyAiCostUsd < 0 ||
    monthlyAiCostUsd > 1000000 ||
    !Number.isFinite(monthlyVoiceMinutes) ||
    monthlyVoiceMinutes < 0 ||
    monthlyVoiceMinutes > 1000000 ||
    !Number.isFinite(monthlyMessages) ||
    monthlyMessages < 0 ||
    monthlyMessages > 10000000 ||
    !Number.isFinite(recordingRetentionDays) ||
    recordingRetentionDays < 1 ||
    recordingRetentionDays > 3650
  ) {
    return NextResponse.json({ erro: "Franquias inválidas." }, { status: 400 })
  }

  const { data: workspace } = await admin
    .from("workspaces")
    .select("id, nome")
    .eq("id", workspaceId)
    .maybeSingle()
  if (!workspace) {
    return NextResponse.json({ erro: "Workspace não encontrado." }, { status: 404 })
  }

  const { error } = await admin.from("workspace_settings").upsert(
    {
      workspace_id: workspaceId,
      monthly_ai_cost_usd: monthlyAiCostUsd,
      monthly_voice_minutes: monthlyVoiceMinutes,
      monthly_messages: monthlyMessages,
      recording_retention_days: recordingRetentionDays,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "workspace_id" }
  )
  if (error) {
    console.error("[platform/workspaces] falha ao salvar:", error.message)
    return NextResponse.json(
      { erro: "Não foi possível atualizar as franquias do workspace." },
      { status: 500 }
    )
  }

  await admin.from("platform_audit_log").insert({
    ator: user.id,
    acao: "atualizar_franquias_workspace",
    detalhe: {
      workspace_id: workspaceId,
      workspace: workspace.nome,
      monthly_ai_cost_usd: monthlyAiCostUsd,
      monthly_voice_minutes: monthlyVoiceMinutes,
      monthly_messages: monthlyMessages,
      recording_retention_days: recordingRetentionDays,
    } as Json,
  })

  return NextResponse.json({ ok: true })
}

const CICLOS = ["monthly", "annual"]
const BENEFICIOS = ["none", "A", "B"]
const STATUS_ASSINATURA = ["trial", "piloto", "ativa", "inadimplente", "cancelada", "suspensa"]
const IMPLANT_STATUS = ["pendente", "paga", "isenta", "nao_aplicavel"]

/**
 * Cadastro de nova empresa pelo dono da plataforma: cria o usuário
 * responsável (ou reutiliza o e-mail já cadastrado), o workspace, a
 * assinatura inicial no plano escolhido e as configurações padrão.
 * A senha temporária nunca é registrada em log ou auditoria.
 */
export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  if (!(await ehDonoPlataforma(user))) {
    return NextResponse.json(
      { erro: "Acesso restrito ao proprietário da plataforma." },
      { status: 403 }
    )
  }
  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json(
      { erro: "Servidor sem credenciais administrativas." },
      { status: 503 }
    )
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const nomeEmpresa = String(body.nomeEmpresa ?? "").trim().slice(0, 120)
  const email = String(body.emailResponsavel ?? "").trim().toLowerCase().slice(0, 200)
  const senha = typeof body.senhaTemporaria === "string" ? body.senhaTemporaria : ""
  const planSlug = String(body.planSlug ?? "essencial").trim()
  const cycle = CICLOS.includes(String(body.cycle)) ? String(body.cycle) : "monthly"
  const annualBenefit =
    cycle === "annual" && BENEFICIOS.includes(String(body.annualBenefit))
      ? String(body.annualBenefit)
      : "none"
  const status = STATUS_ASSINATURA.includes(String(body.status))
    ? String(body.status)
    : "trial"

  if (nomeEmpresa.length < 2) {
    return NextResponse.json({ erro: "Informe o nome da empresa." }, { status: 400 })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ erro: "E-mail do responsável inválido." }, { status: 400 })
  }
  if (senha.length < 8 || senha.length > 200) {
    return NextResponse.json(
      { erro: "A senha temporária precisa ter pelo menos 8 caracteres." },
      { status: 400 }
    )
  }

  const { data: plano } = await admin
    .from("plan_catalog")
    .select("slug, implantation_amount_brl")
    .eq("slug", planSlug)
    .maybeSingle()
  if (!plano) {
    return NextResponse.json({ erro: "Plano selecionado não existe no catálogo." }, { status: 400 })
  }

  let userId: string | null = null
  let criouUsuario = false
  let workspaceId: string | null = null
  let reutilizouEmpresa = false

  try {
    const { data: criado, error: erroUsuario } = await admin.auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true,
      user_metadata: { origem: "cadastro_dono_plataforma" },
    })
    if (criado?.user) {
      userId = criado.user.id
      criouUsuario = true
    } else {
      const { data: lista } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
      const existente = lista?.users?.find(
        (item) => item.email?.toLowerCase() === email
      )
      if (!existente) {
        throw new Error(erroUsuario?.message || "Falha ao criar o usuário responsável.")
      }
      userId = existente.id
    }

    const { data: empresaExistente } = await admin
      .from("workspaces")
      .select("id, nome")
      .eq("owner_id", userId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle()

    if (empresaExistente) {
      // E-mail já tinha empresa: reaproveita a mesma, sem duplicar.
      reutilizouEmpresa = true
      workspaceId = empresaExistente.id
      const nomePadrao =
        empresaExistente.nome === "Meu workspace" ||
        empresaExistente.nome === email.split("@")[0]
      if (nomePadrao) {
        await admin
          .from("workspaces")
          .update({ nome: nomeEmpresa })
          .eq("id", workspaceId)
      }
    } else {
      const { data: workspace, error: erroWorkspace } = await admin
        .from("workspaces")
        .insert({ nome: nomeEmpresa, owner_id: userId })
        .select("id")
        .single()
      if (erroWorkspace) throw new Error(erroWorkspace.message)
      workspaceId = workspace.id
    }

    const agora = new Date()
    const fimCiclo = new Date(agora)
    if (cycle === "annual") fimCiclo.setFullYear(fimCiclo.getFullYear() + 1)
    else fimCiclo.setMonth(fimCiclo.getMonth() + 1)
    const fidelidade = new Date(agora)
    fidelidade.setFullYear(fidelidade.getFullYear() + 1)
    const valorImplantacao = Number(plano.implantation_amount_brl ?? 0)
    const implantStatus = IMPLANT_STATUS.includes(String(body.implantationStatus))
      ? String(body.implantationStatus)
      : valorImplantacao > 0
        ? "pendente"
        : "nao_aplicavel"

    // Assinatura antes do membro: o trigger de limite de usuários consulta o plano.
    const dadosAssinatura = {
      workspace_id: workspaceId,
      plan_slug: planSlug,
      cycle,
      annual_benefit: annualBenefit,
      status,
      current_period_start: agora.toISOString(),
      current_period_end: fimCiclo.toISOString(),
      loyalty_until: cycle === "annual" ? fidelidade.toISOString().slice(0, 10) : null,
      extras: {},
      implantation_amount_brl: valorImplantacao,
      implantation_status: implantStatus,
      implantation_waived_reason:
        implantStatus === "isenta" &&
        typeof body.implantationWaivedReason === "string"
          ? body.implantationWaivedReason.slice(0, 500) || null
          : null,
    }
    const { error: erroAssinatura } = await admin
      .from("workspace_subscriptions")
      .upsert(dadosAssinatura, { onConflict: "workspace_id" })
    if (erroAssinatura) throw new Error(erroAssinatura.message)

    const { error: erroMembro } = await admin.from("workspace_members").insert({
      workspace_id: workspaceId,
      user_id: userId,
      role: "owner",
      email,
      active: true,
    })
    if (erroMembro && !reutilizouEmpresa) throw new Error(erroMembro.message)

    const { data: configExistente } = await admin
      .from("workspace_settings")
      .select("workspace_id")
      .eq("workspace_id", workspaceId)
      .maybeSingle()
    const { error: erroConfig } = configExistente
      ? { error: null }
      : await admin.from("workspace_settings").upsert(
      {
        workspace_id: workspaceId,
        monthly_ai_cost_usd: 25,
        monthly_voice_minutes: 60,
        monthly_messages: 500,
        timezone: "America/Sao_Paulo",
        recording_retention_days: 30,
        disclosure_text: "",
        updated_at: agora.toISOString(),
      },
      { onConflict: "workspace_id" }
    )
    if (erroConfig) throw new Error(erroConfig.message)
  } catch (erro) {
    if (workspaceId && !reutilizouEmpresa) {
      await admin.from("workspaces").delete().eq("id", workspaceId)
    }
    if (criouUsuario && userId) {
      await admin.auth.admin.deleteUser(userId).catch(() => undefined)
    }
    console.error(
      "[platform/workspaces] falha ao cadastrar empresa:",
      erro instanceof Error ? erro.message : "erro desconhecido"
    )
    return NextResponse.json(
      {
        erro:
          erro instanceof Error && erro.message.includes("already")
            ? "Este e-mail já está vinculado a outra conta."
            : "Não foi possível cadastrar a empresa. Tente novamente.",
      },
      { status: 500 }
    )
  }

  await admin.from("platform_audit_log").insert({
    ator: user.id,
    acao: "criar_empresa",
    detalhe: {
      workspace_id: workspaceId,
      empresa: nomeEmpresa,
      user_id: userId,
      email,
      usuario_criado: criouUsuario,
      empresa_reaproveitada: reutilizouEmpresa,
      plan_slug: planSlug,
      cycle,
      annual_benefit: annualBenefit,
      status,
    } as Json,
  })

  return NextResponse.json({
    ok: true,
    workspaceId,
    userId,
    usuarioCriado: criouUsuario,
    empresaReaproveitada: reutilizouEmpresa,
  })
}
