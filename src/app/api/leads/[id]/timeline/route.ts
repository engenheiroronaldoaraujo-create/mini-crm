import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

type ActorType = "ai" | "human" | "system"

interface EventoTimeline {
  id: string
  source: "interaction" | "audit" | "appointment"
  actor_type: ActorType
  action: string
  reason: string | null
  content: string | null
  payload: Record<string, unknown> | null
  created_at: string
}

function atorDeInteracao(conteudo: string | null): ActorType {
  const texto = (conteudo || "").toLowerCase()
  if (
    texto.includes("resumo ia") ||
    texto.includes("ligação ia") ||
    texto.includes("ligação com ia") ||
    texto.includes("transcrição ia")
  ) {
    return "ai"
  }
  return "human"
}

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  const leadId = params.id
  if (!leadId) {
    return NextResponse.json({ erro: "Lead inválido." }, { status: 400 })
  }

  const { data: lead } = await supabase
    .from("leads")
    .select("id")
    .eq("id", leadId)
    .eq("workspace_id", contexto.workspaceId)
    .maybeSingle()
  if (!lead) {
    return NextResponse.json({ erro: "Lead não encontrado." }, { status: 404 })
  }

  const [interacoes, auditorias, agendamentos] = await Promise.all([
    supabase
      .from("interactions")
      .select("id, type, content, created_at")
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("agent_audit_logs")
      .select("id, actor_type, action, reason, payload, created_at")
      .eq("workspace_id", contexto.workspaceId)
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("appointments")
      .select("id, title, start_at, end_at, status, created_at")
      .eq("workspace_id", contexto.workspaceId)
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false })
      .limit(50),
  ])

  const eventos: EventoTimeline[] = []

  for (const item of interacoes.data ?? []) {
    eventos.push({
      id: `interaction:${item.id}`,
      source: "interaction",
      actor_type: atorDeInteracao(item.content),
      action: item.type,
      reason: null,
      content: item.content,
      payload: null,
      created_at: item.created_at,
    })
  }

  for (const item of auditorias.data ?? []) {
    eventos.push({
      id: `audit:${item.id}`,
      source: "audit",
      actor_type: (item.actor_type as ActorType) || "system",
      action: item.action,
      reason: item.reason,
      content: null,
      payload:
        item.payload &&
        typeof item.payload === "object" &&
        !Array.isArray(item.payload)
          ? (item.payload as Record<string, unknown>)
          : null,
      created_at: item.created_at,
    })
  }

  for (const item of agendamentos.data ?? []) {
    eventos.push({
      id: `appointment:${item.id}`,
      source: "appointment",
      actor_type: "system",
      action: item.status === "cancelado" ? "appointment_cancelled" : "appointment_scheduled",
      reason: item.title,
      content: `Início: ${new Date(item.start_at).toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo",
      })}`,
      payload: { status: item.status, start_at: item.start_at, end_at: item.end_at },
      created_at: item.created_at,
    })
  }

  eventos.sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  )

  return NextResponse.json({ eventos })
}
