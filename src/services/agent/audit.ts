import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database, Json } from "@/lib/supabase/database.types"
import type { AgentActorType } from "./types"

export interface AuditoriaAgenteParams {
  workspaceId: string
  leadId?: string | null
  actorType: AgentActorType
  action: string
  reason?: string | null
  payload?: Json
  confidenceScore?: number | null
}

/**
 * Registra uma ação/decisão na trilha imutável agent_audit_logs.
 * Sempre filtrada por workspace_id; nunca lança erro para não derrubar o fluxo.
 */
export async function gravarAuditoriaAgente(
  supabase: SupabaseClient<Database>,
  params: AuditoriaAgenteParams
): Promise<void> {
  if (!params.workspaceId) return
  try {
    const { error } = await supabase.from("agent_audit_logs").insert({
      workspace_id: params.workspaceId,
      lead_id: params.leadId ?? null,
      actor_type: params.actorType,
      action: params.action,
      reason: params.reason ?? null,
      payload: params.payload ?? {},
      confidence_score: params.confidenceScore ?? null,
    })
    if (error) {
      console.error("[agent/audit] falha ao gravar auditoria:", error.message)
    }
  } catch (erro) {
    console.error("[agent/audit] erro inesperado:", erro)
  }
}
