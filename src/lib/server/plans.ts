import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/supabase/database.types"

export type PlanSlug = "essencial" | "profissional" | "performance"

export interface PlanoCatalogo {
  slug: string
  nome: string
  monthly_price_brl: number
  implantation_amount_brl: number
  users_limit: number
  workspaces_limit: number
  funnels_limit: number
  whatsapp_numbers_limit: number
  active_agents_limit: number
  ai_conversations_month: number
  supports_voice: boolean
  supports_dialer: boolean
  supports_transfer: boolean
  supports_roi: boolean
  supports_full_audit: boolean
  recording_retention_days: number
}

export interface ExtrasContratados {
  pacote_conversas?: number
  whatsapp_adicional?: number
  usuario_adicional?: number
  agente_adicional?: number
  workspace_adicional?: number
  [chave: string]: unknown
}

export interface AssinaturaWorkspace {
  workspace_id: string
  plan_slug: string
  cycle: string
  annual_benefit: string
  status: string
  current_period_start: string
  current_period_end: string
  loyalty_until: string | null
  extras: ExtrasContratados
  implantation_amount_brl: number
  implantation_status: string
  implantation_waived_reason: string | null
}

export interface LimitesEfetivos {
  users: number
  workspaces: number
  funnels: number
  whatsapp_numbers: number
  active_agents: number
  ai_conversations: number
}

export const ROTULOS_METRICA: Record<keyof LimitesEfetivos, string> = {
  users: "usuários",
  workspaces: "workspaces",
  funnels: "funis",
  whatsapp_numbers: "números de WhatsApp",
  active_agents: "agentes ativos",
  ai_conversations: "conversas de IA/mês",
}

/** Aplica extras + overrides sobre o plano. Valor < 0 = ilimitado. */
export function limitesEfetivos(
  plano: Pick<
    PlanoCatalogo,
    | "users_limit"
    | "workspaces_limit"
    | "funnels_limit"
    | "whatsapp_numbers_limit"
    | "active_agents_limit"
    | "ai_conversations_month"
  >,
  extras: ExtrasContratados = {},
  overrides: Partial<Record<keyof LimitesEfetivos, number>> = {}
): LimitesEfetivos {
  const soma = (base: number, extra: unknown) => {
    if (base < 0) return -1
    const quantidade = Number(extra ?? 0)
    return base + (Number.isFinite(quantidade) ? Math.max(0, Math.round(quantidade)) : 0)
  }
  const base: LimitesEfetivos = {
    users: soma(plano.users_limit, extras.usuario_adicional),
    workspaces: soma(plano.workspaces_limit, extras.workspace_adicional),
    funnels: plano.funnels_limit,
    whatsapp_numbers: soma(
      plano.whatsapp_numbers_limit,
      extras.whatsapp_adicional
    ),
    active_agents: soma(plano.active_agents_limit, extras.agente_adicional),
    ai_conversations:
      plano.ai_conversations_month < 0
        ? -1
        : plano.ai_conversations_month +
          Math.max(0, Math.round(Number(extras.pacote_conversas ?? 0) || 0)) * 500,
  }
  for (const chave of Object.keys(base) as Array<keyof LimitesEfetivos>) {
    const override = overrides[chave]
    if (typeof override === "number" && Number.isFinite(override)) {
      base[chave] = override
    }
  }
  return base
}

export async function obterAssinatura(
  cliente: SupabaseClient<Database>,
  workspaceId: string
): Promise<{ assinatura: AssinaturaWorkspace | null; plano: PlanoCatalogo | null }> {
  const { data } = await cliente
    .from("workspace_subscriptions")
    .select("*")
    .eq("workspace_id", workspaceId)
    .maybeSingle()
  if (!data) return { assinatura: null, plano: null }

  const assinatura = data as unknown as AssinaturaWorkspace
  const { data: planoData } = await cliente
    .from("plan_catalog")
    .select("*")
    .eq("slug", assinatura.plan_slug)
    .maybeSingle()
  return { assinatura, plano: (planoData as PlanoCatalogo | null) ?? null }
}

export async function obterLimitesEfetivos(
  cliente: SupabaseClient<Database>,
  workspaceId: string
): Promise<{
  assinatura: AssinaturaWorkspace | null
  plano: PlanoCatalogo | null
  limites: LimitesEfetivos | null
}> {
  const { assinatura, plano } = await obterAssinatura(cliente, workspaceId)
  if (!assinatura || !plano) return { assinatura, plano, limites: null }

  const { data: overrides } = await cliente
    .from("workspace_limit_overrides")
    .select("metric, limit_value")
    .eq("workspace_id", workspaceId)
  const mapa: Partial<Record<keyof LimitesEfetivos, number>> = {}
  for (const item of overrides ?? []) {
    if (item.metric in ROTULOS_METRICA) {
      mapa[item.metric as keyof LimitesEfetivos] = item.limit_value
    }
  }
  return {
    assinatura,
    plano,
    limites: limitesEfetivos(plano, assinatura.extras ?? {}, mapa),
  }
}

export async function contarConversasIA(
  cliente: SupabaseClient<Database>,
  workspaceId: string,
  desdeISO: string
): Promise<number> {
  const { count } = await cliente
    .from("ai_conversation_usage")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .gte("counted_at", desdeISO)
  return count ?? 0
}

export interface ResultadoFranquiaIA {
  permitido: boolean
  usado: number
  limite: number
  motivo?: string
  alerta80?: boolean
}

/**
 * Franquia de conversas de IA do ciclo: janela de 24h por conversa em que a
 * IA nativa respondeu pelo menos uma vez. Sem assinatura, não bloqueia
 * (workspaces legados usam apenas o teto interno em US$).
 */
export async function verificarFranquiaConversasIA(
  cliente: SupabaseClient<Database>,
  workspaceId: string
): Promise<ResultadoFranquiaIA> {
  const { assinatura, limites } = await obterLimitesEfetivos(cliente, workspaceId)
  if (!assinatura || !limites || limites.ai_conversations < 0) {
    return { permitido: true, usado: 0, limite: -1 }
  }
  const desde = assinatura.current_period_start
  const usado = await contarConversasIA(cliente, workspaceId, desde)
  const limite = limites.ai_conversations
  const permitido = usado < limite
  return {
    permitido,
    usado,
    limite,
    alerta80: limite > 0 && usado / limite >= 0.8,
    motivo: permitido
      ? undefined
      : "Franquia de conversas de IA atingida. Contrate um pacote extra ou faça upgrade do plano.",
  }
}

/** Registra a janela de 24h se a IA ainda não contou esta conversa na janela. */
export async function registrarConversaIA(
  cliente: SupabaseClient<Database>,
  params: { workspaceId: string; conversationId: string; contato: string }
): Promise<boolean> {
  const agora = new Date()
  const inicioJanela = new Date(agora.getTime() - 24 * 60 * 60 * 1000).toISOString()
  const { data: existente } = await cliente
    .from("ai_conversation_usage")
    .select("id")
    .eq("workspace_id", params.workspaceId)
    .eq("conversation_id", params.conversationId)
    .gt("window_end", agora.toISOString())
    .gte("window_start", inicioJanela)
    .limit(1)
    .maybeSingle()
  if (existente) return false

  const { error } = await cliente.from("ai_conversation_usage").insert({
    workspace_id: params.workspaceId,
    conversation_id: params.conversationId,
    contact: params.contato,
    window_start: agora.toISOString(),
    window_end: new Date(agora.getTime() + 24 * 60 * 60 * 1000).toISOString(),
  })
  if (error) {
    console.error("[franquia-ia] falha ao registrar conversa:", error.message)
    return false
  }
  return true
}

export function mensagemUpgrade(metrica: keyof LimitesEfetivos, limite: number): string {
  return `Limite do plano atingido: ${ROTULOS_METRICA[metrica]} (máx. ${limite}). Contrate um extra ou faça upgrade em Configurações → Plano.`
}
