import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"
import {
  calcularStatusOnboarding,
  type DadosProntidao,
} from "@/lib/onboarding"

export const dynamic = "force-dynamic"

/** Progresso real de implantação do workspace, sem segredos e sem marcas manuais. */
export async function GET() {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }

  const ws = contexto.workspaceId
  const [progresso, whatsapp, agentes, conhecimento, agenda, funis, leads, membros] =
    await Promise.all([
      supabase
        .from("onboarding_progress")
        .select("*")
        .eq("workspace_id", ws)
        .maybeSingle(),
      supabase
        .from("whatsapp_instances")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", ws)
        .eq("ativo", true),
      supabase
        .from("ai_agents")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", ws)
        .eq("ativo", true),
      supabase
        .from("ai_agent_knowledge")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", ws),
      supabase
        .from("calendar_availability")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", ws),
      supabase
        .from("pipelines")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", ws),
      supabase
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", ws),
      supabase
        .from("workspace_members")
        .select("user_id, email")
        .eq("workspace_id", ws)
        .eq("active", true),
    ])

  const erro =
    progresso.error ||
    whatsapp.error ||
    agentes.error ||
    conhecimento.error ||
    agenda.error ||
    funis.error ||
    leads.error ||
    membros.error
  if (erro) {
    return NextResponse.json({ erro: erro.message }, { status: 500 })
  }

  const passos = ((progresso.data?.steps ?? {}) as Record<string, unknown>) || {}
  const responsavelId = progresso.data?.responsible_user_id ?? null
  const membroResponsavel = responsavelId
    ? (membros.data ?? []).find((m) => m.user_id === responsavelId)
    : null

  const dados: DadosProntidao = {
    companySegment: progresso.data?.company_segment ?? null,
    assistido: Boolean(progresso.data?.assisted || responsavelId),
    responsavelNome:
      (typeof passos.responsavel_nome === "string"
        ? passos.responsavel_nome
        : null) ||
      membroResponsavel?.email ||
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

  const status = calcularStatusOnboarding(dados)

  // Mantém a coluna `status` alinhada para o alerta de onboarding travado em /plataforma.
  if (contexto.podeEditar) {
    if (!progresso.data) {
      await supabase.from("onboarding_progress").upsert(
        {
          workspace_id: ws,
          status: status.status,
          completed_at:
            status.status === "concluido" ? new Date().toISOString() : null,
        },
        { onConflict: "workspace_id" }
      )
    } else if (progresso.data.status !== status.status) {
      await supabase
        .from("onboarding_progress")
        .update({
          status: status.status,
          completed_at:
            status.status === "concluido" ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq("workspace_id", ws)
    }
  }

  return NextResponse.json(status)
}

/** Salva o segmento da empresa (único campo manual do onboarding). */
export async function PUT(request: Request) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  if (!contexto.podeEditar) {
    return NextResponse.json({ erro: "Sem permissão para editar." }, { status: 403 })
  }

  let corpo: { companySegment?: string | null }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const segmento = typeof corpo.companySegment === "string"
    ? corpo.companySegment.trim().slice(0, 500) || null
    : null

  const { error } = await supabase.from("onboarding_progress").upsert(
    {
      workspace_id: contexto.workspaceId,
      company_segment: segmento,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "workspace_id" }
  )
  if (error) {
    return NextResponse.json({ erro: error.message }, { status: 500 })
  }

  return NextResponse.json({ ok: true, companySegment: segmento })
}
