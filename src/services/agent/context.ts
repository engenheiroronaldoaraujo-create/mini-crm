import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database, Json } from "@/lib/supabase/database.types"
import {
  buscarSlotsDisponiveis,
  formatarSlotsParaPrompt,
} from "@/lib/server/agenda"
import type { AgentEvent } from "./types"

export const FUSO_AGENTE = "America/Sao_Paulo"

export interface LeadSnapshot {
  id: string
  name: string
  company: string | null
  phone: string | null
  status: string
  ai_mode: "active" | "paused" | "human_only"
  qualification_data: Json
  last_ai_summary: string | null
  last_contact_channel: string | null
  ai_summary: string | null
  assigned_to: string | null
  whatsapp_lid: string | null
  contact_confirmed: boolean
}

export interface ConversaSnapshot {
  id: string
  status: string
  responsavel: string
  contato: string
  canal: string
}

export interface AgenteSnapshot {
  id: string
  nome: string
  tipo: string
  system_prompt: string
  temperatura: number | null
  canais: string[]
  horario_inicio: string | null
  horario_fim: string | null
}

export interface TurnoSnapshot {
  direcao: "entrada" | "saida"
  conteudo: string | null
}

export interface AgendamentoSnapshot {
  id: string
  title: string
  start_at: string
  end_at: string
  status: string
}

export interface AgentContexto {
  lead: LeadSnapshot | null
  conversa: ConversaSnapshot | null
  agente: AgenteSnapshot | null
  conhecimento: string
  historico: TurnoSnapshot[]
  agendamentos: AgendamentoSnapshot[]
  slotsTexto: string
  agoraTexto: string
}

function formatarAgoraSaoPaulo(): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO_AGENTE,
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date())
}

/** Monta o snapshot limpo do lead e do workspace, sempre filtrado por tenant. */
export async function carregarContextoAgente(
  supabase: SupabaseClient<Database>,
  event: Pick<
    AgentEvent,
    "leadId" | "tenantId" | "channel" | "conversationId" | "eventType"
  >
): Promise<AgentContexto> {
  const workspaceId = event.tenantId

  let lead: LeadSnapshot | null = null
  if (event.leadId) {
    const { data } = await supabase
      .from("leads")
      .select(
        "id, name, company, phone, status, ai_mode, qualification_data, last_ai_summary, last_contact_channel, ai_summary, assigned_to, whatsapp_lid, contact_confirmed"
      )
      .eq("id", event.leadId)
      .eq("workspace_id", workspaceId)
      .maybeSingle()
    lead = (data as LeadSnapshot | null) ?? null
  }

  let conversa: ConversaSnapshot | null = null
  if (event.conversationId) {
    const { data } = await supabase
      .from("conversations")
      .select("id, status, responsavel, contato, canal")
      .eq("id", event.conversationId)
      .eq("workspace_id", workspaceId)
      .maybeSingle()
    conversa = (data as ConversaSnapshot | null) ?? null
  } else if (event.leadId) {
    let consulta = supabase
      .from("conversations")
      .select("id, status, responsavel, contato, canal")
      .eq("workspace_id", workspaceId)
      .eq("lead_id", event.leadId)
      .order("updated_at", { ascending: false })
      .limit(1)
    if (event.channel === "whatsapp") consulta = consulta.eq("canal", "whatsapp")
    const { data } = await consulta.maybeSingle()
    conversa = (data as ConversaSnapshot | null) ?? null
  }

  const tipoAgente =
    event.channel === "voice" ? "voz" : "sdr_whatsapp"
  const { data: agenteData } = await supabase
    .from("ai_agents")
    .select(
      "id, nome, tipo, system_prompt, temperatura, canais, horario_inicio, horario_fim"
    )
    .eq("workspace_id", workspaceId)
    .eq("tipo", tipoAgente)
    .eq("ativo", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  const agente = (agenteData as AgenteSnapshot | null) ?? null

  let conhecimento = ""
  if (agente) {
    const { data: itens } = await supabase
      .from("ai_agent_knowledge")
      .select("titulo, conteudo")
      .eq("workspace_id", workspaceId)
      .eq("agent_id", agente.id)
      .order("created_at", { ascending: true })
      .limit(20)
    conhecimento = (itens ?? [])
      .map((item) => `${item.titulo}\n${item.conteudo}`)
      .join("\n\n")
      .slice(0, 6000)
  }

  let historico: TurnoSnapshot[] = []
  if (conversa) {
    const { data: mensagens } = await supabase
      .from("conversation_messages")
      .select("direcao, conteudo, transcricao")
      .eq("workspace_id", workspaceId)
      .eq("conversation_id", conversa.id)
      .order("created_at", { ascending: false })
      .limit(20)
    historico = [...(mensagens ?? [])].reverse().map((item) => ({
      direcao: item.direcao as "entrada" | "saida",
      conteudo: item.conteudo || item.transcricao || null,
    }))
  }

  let agendamentos: AgendamentoSnapshot[] = []
  if (lead?.id) {
    const { data } = await supabase
      .from("appointments")
      .select("id, title, start_at, end_at, status")
      .eq("workspace_id", workspaceId)
      .eq("lead_id", lead.id)
      .neq("status", "cancelado")
      .order("start_at", { ascending: true })
      .limit(10)
    agendamentos = (data ?? []) as AgendamentoSnapshot[]
  }

  let slotsTexto = ""
  if (
    event.channel === "whatsapp" &&
    event.eventType === "message_received"
  ) {
    try {
      const slots = await buscarSlotsDisponiveis(workspaceId, {
        // O agendamento do próprio lead não deve sumir da lista de horários
        // disponíveis para ele (evita a IA achar que o horário já escolhido
        // ficou ocupado por outra pessoa).
        ignorarLeadId: lead?.id ?? null,
      })
      slotsTexto = formatarSlotsParaPrompt(slots)
    } catch (erro) {
      console.error("[agent/context] falha ao carregar agenda:", erro)
    }
  }

  return {
    lead,
    conversa,
    agente,
    conhecimento,
    historico,
    agendamentos,
    slotsTexto,
    agoraTexto: formatarAgoraSaoPaulo(),
  }
}
