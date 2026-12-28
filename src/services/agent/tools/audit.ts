import type { Json } from "@/lib/supabase/database.types"
import { gravarAuditoriaAgente } from "../audit"
import type { AgentActorType, ToolExecutionParams } from "../types"

function montarPayload(
  params: ToolExecutionParams,
  payload: unknown
): Json {
  const base =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? { ...(payload as Record<string, unknown>) }
      : {}
  if (params.audit?.operatorUserId) {
    base.operator_user_id = params.audit.operatorUserId
    base.channel = params.audit.channel || "operator"
  }
  return base as Json
}

/** Auditoria padronizada das tools (suporta contexto do chat do operador). */
export async function auditarFerramenta(
  params: ToolExecutionParams,
  dados: {
    action: string
    reason?: string | null
    actorType?: AgentActorType
    payload?: Record<string, unknown>
    confidenceScore?: number | null
  }
): Promise<void> {
  await gravarAuditoriaAgente(params.supabase, {
    workspaceId: params.workspaceId,
    leadId: params.leadId,
    actorType: params.audit?.actorType ?? dados.actorType ?? "ai",
    action: dados.action,
    reason: dados.reason ?? null,
    payload: montarPayload(params, dados.payload),
    confidenceScore: dados.confidenceScore ?? null,
  })
}

/** Compatível com o formato de chamada existente das tools. */
export async function gravarAuditoriaDaFerramenta(
  params: ToolExecutionParams,
  dados: {
    workspaceId?: string
    leadId?: string | null
    actorType?: AgentActorType
    action: string
    reason?: string | null
    payload?: Json
    confidenceScore?: number | null
  }
): Promise<void> {
  await gravarAuditoriaAgente(params.supabase, {
    workspaceId: params.workspaceId,
    leadId: params.leadId,
    actorType: params.audit?.actorType ?? dados.actorType ?? "ai",
    action: dados.action,
    reason: dados.reason ?? null,
    payload: montarPayload(params, dados.payload),
    confidenceScore: dados.confidenceScore ?? null,
  })
}
