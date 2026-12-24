import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/supabase/database.types"

export function somenteDigitos(valor: string | null | undefined): string {
  return (valor ?? "").replace(/\D/g, "")
}

/**
 * Compara números brasileiros mesmo com DDI diferente.
 * Os 10 últimos dígitos preservam DDD + número e evitam colisão entre DDDs.
 */
export function telefoneChave(valor: string | null | undefined): string {
  const digitos = somenteDigitos(valor)
  return digitos.length >= 10 ? digitos.slice(-10) : digitos
}

export async function contatoEstaSuprimido(
  supabase: SupabaseClient<Database>,
  workspaceId: string,
  _canal: string,
  contato: string | null | undefined
): Promise<boolean> {
  const chave = telefoneChave(contato)
  if (!chave) return false

  // Um pedido de opt-out é tratado como supressão global no workspace,
  // independentemente do canal em que foi solicitado (WhatsApp ou voz).
  const { data, error } = await supabase
    .from("opt_outs")
    .select("contato")
    .eq("workspace_id", workspaceId)
  if (error) {
    // Na dúvida, não dispare contato comercial.
    console.error("[optout] falha ao consultar supressão:", error.message)
    return true
  }

  return (data ?? []).some((item) => telefoneChave(item.contato) === chave)
}

export const CONTATOS_OPT_OUT_AMOSTRA = [
  "sair",
  "parar",
  "descadastrar",
  "remover",
  "não quero receber",
  "nao quero receber",
]
