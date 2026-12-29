import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/supabase/database.types"

export const CHAVES_PROMPT_AUXILIAR = [
  "resumo_conversa",
  "resumo_audio",
  "audio_baixa_confianca",
  "copiloto_operador",
] as const

export type ChavePromptAuxiliar = (typeof CHAVES_PROMPT_AUXILIAR)[number]

export type PromptsAuxiliares = Record<ChavePromptAuxiliar, string>

export async function obterPromptAuxiliar(
  supabase: SupabaseClient<Database>,
  workspaceId: string,
  chave: ChavePromptAuxiliar
): Promise<string> {
  const { data, error } = await supabase
    .from("ai_prompt_templates")
    .select("conteudo")
    .eq("workspace_id", workspaceId)
    .eq("chave", chave)
    .maybeSingle()
  if (error) {
    console.error("[ai-prompts] falha ao carregar prompt:", chave, error.message)
    return ""
  }
  return (data?.conteudo ?? "").trim()
}

export async function listarPromptsAuxiliares(
  supabase: SupabaseClient<Database>,
  workspaceId: string
): Promise<PromptsAuxiliares> {
  const resultado = Object.fromEntries(
    CHAVES_PROMPT_AUXILIAR.map((chave) => [chave, ""])
  ) as PromptsAuxiliares
  const { data, error } = await supabase
    .from("ai_prompt_templates")
    .select("chave, conteudo")
    .eq("workspace_id", workspaceId)
  if (error) {
    console.error("[ai-prompts] falha ao listar prompts:", error.message)
    return resultado
  }
  for (const item of data ?? []) {
    if ((CHAVES_PROMPT_AUXILIAR as readonly string[]).includes(item.chave)) {
      resultado[item.chave as ChavePromptAuxiliar] = item.conteudo ?? ""
    }
  }
  return resultado
}
