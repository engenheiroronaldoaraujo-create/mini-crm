import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/supabase/database.types"
import { contatoEstaSuprimido } from "@/lib/server/optout"

const VOICE_API_URL = (process.env.VOICE_API_URL || "").replace(/\/$/, "")
const VOICE_API_TOKEN = process.env.VOICE_API_TOKEN || ""

export function vozConfigurada(): boolean {
  return Boolean(VOICE_API_URL && VOICE_API_TOKEN)
}

export interface LeadLigacaoVoz {
  id: string
  name: string
  phone: string | null
  company?: string | null
}

export interface ResultadoEnfileirarLigacao {
  ok: boolean
  callId?: string
  erro?: string
}

/**
 * Enfileira uma ligação de voz com IA para um lead do workspace.
 * Valida telefone/opt-out e registra a interação na timeline do lead.
 */
export async function enfileirarLigacaoIA(params: {
  supabase: SupabaseClient<Database>
  workspaceId: string
  lead: LeadLigacaoVoz
  reason?: string | null
}): Promise<ResultadoEnfileirarLigacao> {
  if (!VOICE_API_URL || !VOICE_API_TOKEN) {
    return { ok: false, erro: "Integração de voz não configurada no servidor." }
  }
  const digitos = (params.lead.phone ?? "").replace(/\D/g, "")
  if (!digitos) {
    return { ok: false, erro: "Lead sem telefone" }
  }
  if (
    await contatoEstaSuprimido(
      params.supabase,
      params.workspaceId,
      "voz",
      params.lead.phone
    )
  ) {
    return { ok: false, erro: "Contato com opt-out para ligações" }
  }

  try {
    const resposta = await fetch(`${VOICE_API_URL}/call`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${VOICE_API_TOKEN}`,
      },
      body: JSON.stringify({
        telefone: params.lead.phone,
        lead_id: params.lead.id,
        workspace_id: params.workspaceId,
        nome: params.lead.name,
        empresa: params.lead.company || "",
        motivo: params.reason || undefined,
      }),
      signal: AbortSignal.timeout(20000),
    })
    const retorno = await resposta.json().catch(() => null)
    if (!resposta.ok) {
      return {
        ok: false,
        erro: retorno?.erro || "Falha ao enfileirar ligação",
      }
    }

    const motivo = params.reason?.trim()
    await params.supabase.from("interactions").insert({
      lead_id: params.lead.id,
      type: "note",
      content: motivo
        ? `Ligação com IA enfileirada. Motivo: ${motivo}`
        : "Ligação com IA enfileirada.",
    })

    return {
      ok: true,
      callId:
        typeof retorno?.callId === "string" ? retorno.callId : undefined,
    }
  } catch (erro) {
    return {
      ok: false,
      erro: erro instanceof Error ? erro.message : "Falha desconhecida",
    }
  }
}
