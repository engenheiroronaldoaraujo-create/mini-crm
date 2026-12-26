import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { ehDonoPlataforma } from "@/lib/server/platform"
import type { Json } from "@/lib/supabase/database.types"
import {
  calcularStatusOnboarding,
  type DadosProntidao,
} from "@/lib/onboarding"

export const dynamic = "force-dynamic"

async function autorizar() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null
  if (!(await ehDonoPlataforma(user))) return null
  const admin = createAdminClient()
  if (!admin) return null
  return { admin, user }
}

async function calcularStatus(admin: NonNullable<ReturnType<typeof createAdminClient>>, workspaceId: string) {
  const [progresso, whatsapp, agentes, conhecimento, agenda, funis, leads, membros] =
    await Promise.all([
      admin.from("onboarding_progress").select("*").eq("workspace_id", workspaceId).maybeSingle(),
      admin.from("whatsapp_instances").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("ativo", true),
      admin.from("ai_agents").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("ativo", true),
      admin.from("ai_agent_knowledge").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId),
      admin.from("calendar_availability").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId),
      admin.from("pipelines").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId),
      admin.from("leads").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId),
      admin.from("workspace_members").select("user_id, email").eq("workspace_id", workspaceId).eq("active", true),
    ])

  if (progresso.error) throw progresso.error
  const passos = ((progresso.data?.steps ?? {}) as Record<string, unknown>) || {}
  const responsavelId = progresso.data?.responsible_user_id ?? null
  const membro = responsavelId
    ? (membros.data ?? []).find((m) => m.user_id === responsavelId)
    : null

  const dados: DadosProntidao = {
    companySegment: progresso.data?.company_segment ?? null,
    assistido: Boolean(progresso.data?.assisted || responsavelId),
    responsavelNome:
      (typeof passos.responsavel_nome === "string" ? passos.responsavel_nome : null) ||
      membro?.email ||
      null,
    startedAt: progresso.data?.started_at ?? null,
    whatsappAtivo: (whatsapp.count ?? 0) > 0,
    agentePronto: (agentes.count ?? 0) > 0,
    conhecimentos: conhecimento.count ?? 0,
    agendaConfigurada: (agenda.count ?? 0) > 0,
    funis: funis.count ?? 0,
    leads: leads.count ?? 0,
    membrosAtivos: (membros.data ?? []).length,
  }
  return calcularStatusOnboarding(dados)
}

/** Diagnóstico de implantação de um cliente, exclusivo do proprietário da plataforma. */
export async function GET(
  _request: Request,
  { params }: { params: { workspaceId: string } }
) {
  const ctx = await autorizar()
  if (!ctx) return NextResponse.json({ erro: "Sem acesso." }, { status: 403 })
  try {
    const status = await calcularStatus(ctx.admin, params.workspaceId)
    return NextResponse.json(status)
  } catch (erro: any) {
    return NextResponse.json({ erro: erro.message }, { status: 500 })
  }
}

/** Assumir ou encerrar o acompanhamento assistido de um cliente. */
export async function PUT(
  request: Request,
  { params }: { params: { workspaceId: string } }
) {
  const ctx = await autorizar()
  if (!ctx) return NextResponse.json({ erro: "Sem acesso." }, { status: 403 })

  let corpo: { assistido?: boolean; responsavelNome?: string | null }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const { data: atual, error: erroLeitura } = await ctx.admin
    .from("onboarding_progress")
    .select("steps, company_segment, started_at")
    .eq("workspace_id", params.workspaceId)
    .maybeSingle()
  if (erroLeitura) {
    return NextResponse.json({ erro: erroLeitura.message }, { status: 500 })
  }

  const assistido = Boolean(corpo.assistido)
  const passos = ((atual?.steps ?? {}) as Record<string, unknown>) || {}
  const proximosPassos = { ...passos }
  if (assistido) {
    proximosPassos.responsavel_nome =
      corpo.responsavelNome?.trim() || ctx.user.email || "Equipe Fluana"
  } else {
    delete proximosPassos.responsavel_nome
  }

  const { error } = await ctx.admin.from("onboarding_progress").upsert(
    {
      workspace_id: params.workspaceId,
      assisted: assistido,
      responsible_user_id: assistido ? ctx.user.id : null,
      steps: JSON.parse(JSON.stringify(proximosPassos)) as Json,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "workspace_id" }
  )
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 })

  const status = await calcularStatus(ctx.admin, params.workspaceId)
  return NextResponse.json(status)
}
