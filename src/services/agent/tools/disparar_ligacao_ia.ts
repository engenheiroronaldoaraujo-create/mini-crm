import { obterAssinatura } from "@/lib/server/plans"
import { verificarLimiteVoz } from "@/lib/server/quota"
import { enfileirarLigacaoIA, vozConfigurada } from "@/lib/server/voice"
import { gravarAuditoriaAgente } from "../audit"
import type { ToolExecutionParams, ToolExecutionResult } from "../types"
import type { z } from "zod"
import type { dispararLigacaoSchema } from "./schemas"

type Argumentos = z.infer<typeof dispararLigacaoSchema>

async function falhar(
  params: ToolExecutionParams,
  motivo: string
): Promise<ToolExecutionResult> {
  await gravarAuditoriaAgente(params.supabase, {
    workspaceId: params.workspaceId,
    leadId: params.leadId,
    actorType: "ai",
    action: "tool_failed",
    reason: motivo,
    payload: { tool: "disparar_ligacao_ia", event_key: params.eventKey },
  })
  return { ok: false, erro: motivo }
}

export async function executarDispararLigacaoIA(
  params: ToolExecutionParams,
  args: Argumentos
): Promise<ToolExecutionResult> {
  if (!params.leadId) return falhar(params, "Lead obrigatório para ligação.")
  if (!vozConfigurada()) {
    return falhar(params, "Integração de voz não configurada no servidor.")
  }

  // Idempotência por evento: não dispara duas ligações para o mesmo evento.
  if (params.eventKey) {
    const { data: jaDisparada } = await params.supabase
      .from("agent_audit_logs")
      .select("id, payload")
      .eq("workspace_id", params.workspaceId)
      .eq("lead_id", params.leadId)
      .eq("action", "call_triggered")
      .contains("payload", { event_key: params.eventKey })
      .limit(1)
      .maybeSingle()
    if (jaDisparada) {
      const payload = jaDisparada.payload as { call_id?: string } | null
      await gravarAuditoriaAgente(params.supabase, {
        workspaceId: params.workspaceId,
        leadId: params.leadId,
        actorType: "ai",
        action: "call_triggered",
        reason:
          args.reason +
          " (já disparada para este evento; chamada idempotente)",
        payload: {
          call_id: payload?.call_id ?? null,
          ja_disparada: true,
          event_key: params.eventKey,
        },
      })
      return {
        ok: true,
        resultado: {
          call_id: payload?.call_id ?? null,
          ja_disparada: true,
        },
      }
    }
  }

  const { data: lead } = await params.supabase
    .from("leads")
    .select("id, name, phone, company, ai_mode")
    .eq("id", params.leadId)
    .eq("workspace_id", params.workspaceId)
    .maybeSingle()
  if (!lead) return falhar(params, "Lead não encontrado no workspace.")
  if (lead.ai_mode && lead.ai_mode !== "active") {
    return falhar(params, "IA não está ativa para este lead.")
  }

  const { plano } = await obterAssinatura(params.supabase, params.workspaceId)
  if (plano && !plano.supports_voice) {
    return falhar(
      params,
      "O módulo de voz não está disponível no plano atual."
    )
  }

  const limiteVoz = await verificarLimiteVoz(params.supabase, params.workspaceId)
  if (!limiteVoz.permitido) {
    return falhar(params, limiteVoz.motivo || "Limite de voz atingido.")
  }

  const enfileirada = await enfileirarLigacaoIA({
    supabase: params.supabase,
    workspaceId: params.workspaceId,
    lead: {
      id: lead.id,
      name: lead.name,
      phone: lead.phone,
      company: lead.company || "",
    },
    reason: args.reason,
  })
  if (!enfileirada.ok) {
    return falhar(params, enfileirada.erro || "Falha ao enfileirar ligação.")
  }

  await gravarAuditoriaAgente(params.supabase, {
    workspaceId: params.workspaceId,
    leadId: params.leadId,
    actorType: "ai",
    action: "call_triggered",
    reason: args.reason,
    payload: {
      call_id: enfileirada.callId ?? null,
      observacoes: args.observacoes ?? null,
      event_key: params.eventKey,
    },
  })

  return {
    ok: true,
    resultado: {
      call_id: enfileirada.callId ?? null,
      enfileirada: true,
    },
  }
}
