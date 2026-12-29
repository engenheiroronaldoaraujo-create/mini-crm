import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/supabase/database.types"

export interface ConfiguracaoWorkspace {
  monthly_ai_cost_usd: number
  monthly_voice_minutes: number
  monthly_messages: number
  timezone: string
  recording_retention_days: number
  disclosure_text: string
}

export const CONFIGURACAO_PADRAO: ConfiguracaoWorkspace = {
  monthly_ai_cost_usd: 25,
  monthly_voice_minutes: 60,
  monthly_messages: 500,
  timezone: "America/Sao_Paulo",
  recording_retention_days: 30,
  disclosure_text:
    "Você está falando com um assistente virtual. Esta conversa pode ser registrada para atendimento e qualidade.",
}

export interface ResultadoLimite {
  permitido: boolean
  motivo?: string
}

export async function obterConfiguracaoWorkspace(
  supabase: SupabaseClient<Database>,
  workspaceId: string
): Promise<ConfiguracaoWorkspace> {
  const { data } = await supabase
    .from("workspace_settings")
    .select(
      "monthly_ai_cost_usd, monthly_voice_minutes, monthly_messages, timezone, recording_retention_days, disclosure_text"
    )
    .eq("workspace_id", workspaceId)
    .maybeSingle()
  return data ? (data as ConfiguracaoWorkspace) : CONFIGURACAO_PADRAO
}

export function inicioDoMesISO(agora = new Date()): string {
  return new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1)).toISOString()
}

export async function verificarLimiteMensagens(
  supabase: SupabaseClient<Database>,
  workspaceId: string
): Promise<ResultadoLimite> {
  const config = await obterConfiguracaoWorkspace(supabase, workspaceId)
  if (config.monthly_messages <= 0) return { permitido: true }

  const { count, error } = await supabase
    .from("conversation_messages")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("direcao", "saida")
    // Histórico importado não consome a franquia mensal de envios.
    .eq("importada", false)
    .gte("created_at", inicioDoMesISO())
  if (error) {
    console.error("[quota] falha ao contar mensagens:", error.message)
    return { permitido: false, motivo: "Não foi possível validar a franquia de mensagens." }
  }
  if ((count ?? 0) >= config.monthly_messages) {
    return { permitido: false, motivo: "Franquia mensal de mensagens atingida." }
  }
  return { permitido: true }
}

export async function verificarLimiteIA(
  supabase: SupabaseClient<Database>,
  workspaceId: string
): Promise<ResultadoLimite> {
  const config = await obterConfiguracaoWorkspace(supabase, workspaceId)
  if (config.monthly_ai_cost_usd <= 0) return { permitido: true }

  const { data, error } = await supabase
    .from("usage_records")
    .select("custo_usd")
    .eq("workspace_id", workspaceId)
    .in("recurso", ["whatsapp_resposta_ia", "resumo_conversa_ia", "transcricao_audio", "sintese_audio"])
    .gte("created_at", inicioDoMesISO())
  if (error) {
    console.error("[quota] falha ao somar custo de IA:", error.message)
    return { permitido: false, motivo: "Não foi possível validar a franquia de IA." }
  }
  const consumido = (data ?? []).reduce((soma, item) => soma + Number(item.custo_usd || 0), 0)
  if (consumido >= config.monthly_ai_cost_usd) {
    return { permitido: false, motivo: "Franquia mensal de IA atingida." }
  }
  return { permitido: true }
}

export async function verificarLimiteVoz(
  supabase: SupabaseClient<Database>,
  workspaceId: string
): Promise<ResultadoLimite> {
  const config = await obterConfiguracaoWorkspace(supabase, workspaceId)
  if (config.monthly_voice_minutes <= 0) return { permitido: true }

  const { data, error } = await supabase
    .from("usage_records")
    .select("quantidade, unidade")
    .eq("workspace_id", workspaceId)
    .eq("recurso", "voz_live")
    .gte("created_at", inicioDoMesISO())
  if (error) {
    console.error("[quota] falha ao somar minutos de voz:", error.message)
    return { permitido: false, motivo: "Não foi possível validar a franquia de voz." }
  }
  const segundos = (data ?? []).reduce((soma, item) => {
    const quantidade = Number(item.quantidade || 0)
    return soma + (item.unidade === "segundos" ? quantidade : quantidade * 60)
  }, 0)
  if (segundos / 60 >= config.monthly_voice_minutes) {
    return { permitido: false, motivo: "Franquia mensal de voz atingida." }
  }
  return { permitido: true }
}

export function dentroDoHorario(
  horarioInicio: string | null | undefined,
  horarioFim: string | null | undefined,
  timezone: string,
  agora = new Date()
): boolean {
  if (!horarioInicio || !horarioFim) return true
  const formatador = new Intl.DateTimeFormat("pt-BR", {
    timeZone: timezone || CONFIGURACAO_PADRAO.timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
  const partes = formatador.formatToParts(agora)
  const hora = Number(partes.find((item) => item.type === "hour")?.value ?? "0")
  const minuto = Number(partes.find((item) => item.type === "minute")?.value ?? "0")
  const atual = hora * 60 + minuto
  const inicio = paraMinutos(horarioInicio)
  const fim = paraMinutos(horarioFim)
  if (inicio === fim) return true
  if (inicio < fim) return atual >= inicio && atual < fim
  return atual >= inicio || atual < fim
}

function paraMinutos(valor: string): number {
  const [hora, minuto] = valor.split(":").map(Number)
  return (hora || 0) * 60 + (minuto || 0)
}
