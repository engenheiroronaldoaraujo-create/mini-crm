import type { SupabaseClient, User } from "@supabase/supabase-js"
import { createAdminClient } from "@/lib/supabase/admin"

export function emailsDonoPlataforma(): string[] {
  return (process.env.PLATFORM_OWNER_EMAILS || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
}

export async function ehDonoPlataforma(
  user: Pick<User, "id" | "email"> | null | undefined
): Promise<boolean> {
  if (!user) return false
  const email = (user.email || "").toLowerCase()
  if (email && emailsDonoPlataforma().includes(email)) return true

  const admin = createAdminClient()
  if (!admin) return false
  const { data, error } = await admin
    .from("platform_admins")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle()
  if (error) {
    if (error.code !== "42P01") {
      console.error("[platform] falha ao validar administrador:", error.message)
    }
    return false
  }
  return Boolean(data)
}

export interface VozCatalogo {
  id: string
  rotulo: string
  provider_voice: string
  idioma?: string
}

export interface ConfiguracaoPlataformaIA {
  provider: string
  baseUrl: string
  modeloPadrao: string
  modeloRapido: string
  modeloRaciocinio: string
  apiKey: string | null
  origemChave: "database" | "env" | "none"
  limiteGlobalUsd: number
  automacaoAtiva: boolean
  transcricaoProvider: string
  transcricaoModelo: string
  transcricaoCustoMinUsd: number
  ttsProvider: string
  ttsModelo: string
  ttsCustoMinUsd: number
  vozes: VozCatalogo[]
}

/** Vozes padrão compatíveis com OpenAI / endpoints /audio/speech. */
export const VOZES_PADRAO: VozCatalogo[] = [
  { id: "feminina-calma", rotulo: "Feminina calma", provider_voice: "nova", idioma: "pt-BR" },
  { id: "feminina-clara", rotulo: "Feminina clara", provider_voice: "shimmer", idioma: "pt-BR" },
  { id: "masculina-natural", rotulo: "Masculina natural", provider_voice: "onyx", idioma: "pt-BR" },
  { id: "neutra", rotulo: "Neutra", provider_voice: "alloy", idioma: "pt-BR" },
]

const MODELO_FALLBACK = "google/gemini-2.0-flash"
const BASE_URL_FALLBACK = "https://openrouter.ai/api/v1"

export async function obterConfiguracaoPlataformaIA(
  adminClient?: SupabaseClient
): Promise<ConfiguracaoPlataformaIA> {
  const admin = adminClient ?? createAdminClient()
  let row: {
    ai_provider: string
    ai_base_url: string
    ai_model_default: string
    ai_model_fast: string
    ai_model_reasoning: string
    ai_api_key_ciphertext: string | null
    ai_global_monthly_limit_usd: number
    ai_automation_enabled: boolean
    transcription_provider: string
    transcription_model: string
    transcription_cost_per_min_usd: number
    tts_provider: string
    tts_model: string
    tts_cost_per_min_usd: number
    voice_catalog: unknown
  } | null = null

  if (admin) {
    const { data, error } = await admin
      .from("platform_settings")
      .select(
        "ai_provider, ai_base_url, ai_model_default, ai_model_fast, ai_model_reasoning, ai_api_key_ciphertext, ai_global_monthly_limit_usd, ai_automation_enabled, transcription_provider, transcription_model, transcription_cost_per_min_usd, tts_provider, tts_model, tts_cost_per_min_usd, voice_catalog"
      )
      .eq("id", true)
      .maybeSingle()
    if (error && error.code !== "42P01") {
      console.error("[platform] falha ao ler configuração de IA:", error.message)
    }
    row = data ?? null
  }

  let apiKey: string | null = null
  let origemChave: ConfiguracaoPlataformaIA["origemChave"] = "none"
  if (row?.ai_api_key_ciphertext) {
    const { descriptografarSegredo } = await import("@/lib/server/secrets")
    const decrypted = descriptografarSegredo(row.ai_api_key_ciphertext)
    if (decrypted) {
      apiKey = decrypted
      origemChave = "database"
    }
  }
  if (!apiKey && process.env.OPENROUTER_API_KEY) {
    apiKey = process.env.OPENROUTER_API_KEY
    origemChave = "env"
  }

  return {
    provider: row?.ai_provider?.trim() || "openrouter",
    baseUrl: (row?.ai_base_url?.trim() || BASE_URL_FALLBACK).replace(/\/$/, ""),
    modeloPadrao: row?.ai_model_default?.trim() || MODELO_FALLBACK,
    modeloRapido: row?.ai_model_fast?.trim() || row?.ai_model_default?.trim() || MODELO_FALLBACK,
    modeloRaciocinio:
      row?.ai_model_reasoning?.trim() ||
      row?.ai_model_default?.trim() ||
      MODELO_FALLBACK,
    apiKey,
    origemChave,
    limiteGlobalUsd: Number(row?.ai_global_monthly_limit_usd || 0),
    automacaoAtiva: Boolean(row?.ai_automation_enabled),
    // Sem IDs de modelo fixos: catálogos mudam com frequência. Se vazio, o
    // recurso de áudio reporta configuração pendente em vez de chamar modelo morto.
    transcricaoProvider: row?.transcription_provider?.trim() || "openrouter",
    transcricaoModelo: row?.transcription_model?.trim() || "",
    transcricaoCustoMinUsd: Number(row?.transcription_cost_per_min_usd ?? 0.006),
    ttsProvider: row?.tts_provider?.trim() || "openrouter",
    ttsModelo: row?.tts_model?.trim() || "",
    ttsCustoMinUsd: Number(row?.tts_cost_per_min_usd ?? 0.015),
    vozes: (() => {
      const catalogo = row?.voice_catalog
      if (!Array.isArray(catalogo) || !catalogo.length) return VOZES_PADRAO
      const validas = catalogo.filter(
        (item): item is VozCatalogo =>
          !!item &&
          typeof item === "object" &&
          typeof (item as VozCatalogo).id === "string" &&
          typeof (item as VozCatalogo).provider_voice === "string"
      )
      return validas.length ? validas : VOZES_PADRAO
    })(),
  }
}

export async function verificarLimiteGlobalIA(
  admin: SupabaseClient,
  limiteUsd: number
): Promise<{ permitido: boolean; motivo?: string }> {
  if (!Number.isFinite(limiteUsd) || limiteUsd <= 0) {
    return { permitido: true }
  }
  const agora = new Date()
  const inicioMes = new Date(
    Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1)
  ).toISOString()
  const { data, error } = await admin
    .from("usage_records")
    .select("custo_usd")
    .in("recurso", ["whatsapp_resposta_ia", "resumo_conversa_ia", "transcricao_audio", "sintese_audio"])
    .gte("created_at", inicioMes)
  if (error) {
    console.error("[platform] falha ao somar consumo global:", error.message)
    return { permitido: false, motivo: "Não foi possível validar o teto global de IA." }
  }
  const consumido = (data ?? []).reduce(
    (soma, item) => soma + Number(item.custo_usd || 0),
    0
  )
  if (consumido >= limiteUsd) {
    return { permitido: false, motivo: "Teto mensal global de IA atingido." }
  }
  return { permitido: true }
}
