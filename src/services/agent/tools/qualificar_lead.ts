import type { Database, Json } from "@/lib/supabase/database.types"

type LeadUpdate = Database["public"]["Tables"]["leads"]["Update"]
import { gravarAuditoriaAgente } from "../audit"
import type { ToolExecutionParams, ToolExecutionResult } from "../types"
import type { z } from "zod"
import type { qualificarLeadSchema } from "./schemas"

type Argumentos = z.infer<typeof qualificarLeadSchema>

const CAMPOS_QUALIFICACAO = [
  "dor",
  "orcamento",
  "prazo",
  "decisor",
  "temperatura",
  "observacoes",
] as const

export async function executarQualificarLead(
  params: ToolExecutionParams,
  args: Argumentos
): Promise<ToolExecutionResult> {
  if (!params.leadId) {
    return { ok: false, erro: "Lead obrigatório para qualificar." }
  }

  const { data: lead, error: erroLead } = await params.supabase
    .from("leads")
    .select("id, name, qualification_data, ai_data")
    .eq("id", params.leadId)
    .eq("workspace_id", params.workspaceId)
    .maybeSingle()
  if (erroLead || !lead) {
    return { ok: false, erro: "Lead não encontrado no workspace." }
  }

  const qualificacaoAnterior =
    lead.qualification_data &&
    typeof lead.qualification_data === "object" &&
    !Array.isArray(lead.qualification_data)
      ? (lead.qualification_data as Record<string, unknown>)
      : {}
  const aiDataAnterior =
    lead.ai_data && typeof lead.ai_data === "object" && !Array.isArray(lead.ai_data)
      ? (lead.ai_data as Record<string, unknown>)
      : {}

  const novacos: Record<string, unknown> = {}
  for (const campo of CAMPOS_QUALIFICACAO) {
    const valor = args[campo]
    if (valor !== undefined && valor !== null && String(valor).trim() !== "") {
      novacos[campo] = valor
    }
  }

  const qualificacaoAtualizada = {
    ...qualificacaoAnterior,
    ...novacos,
  } as Json

  const patch: LeadUpdate = {
    qualification_data: qualificacaoAtualizada,
    ai_data: { ...aiDataAnterior, ...novacos } as Json,
  }
  if (args.etapa) patch.status = args.etapa
  if (args.qualification_score !== undefined && args.qualification_score !== null) {
    patch.qualification_score = args.qualification_score
  }

  const { error: erroUpdate } = await params.supabase
    .from("leads")
    .update(patch)
    .eq("id", params.leadId)
    .eq("workspace_id", params.workspaceId)
  if (erroUpdate) {
    await gravarAuditoriaAgente(params.supabase, {
      workspaceId: params.workspaceId,
      leadId: params.leadId,
      actorType: "ai",
      action: "tool_failed",
      reason: "Falha ao atualizar qualificação.",
      payload: { tool: "qualificar_lead", erro: erroUpdate.message },
    })
    return { ok: false, erro: erroUpdate.message }
  }

  const camposAtualizados = Object.keys(novacos)
  if (args.etapa) camposAtualizados.push("etapa")
  await gravarAuditoriaAgente(params.supabase, {
    workspaceId: params.workspaceId,
    leadId: params.leadId,
    actorType: "ai",
    action: "lead_qualified",
    reason:
      args.reason ||
      `Qualificação atualizada pela IA (${camposAtualizados.join(", ") || "sem novos campos"}).`,
    payload: {
      campos_atualizados: camposAtualizados,
      etapa: args.etapa ?? null,
      qualification_data: qualificacaoAtualizada,
      event_key: params.eventKey,
    },
  })

  return {
    ok: true,
    resultado: {
      lead_id: params.leadId,
      campos_atualizados: camposAtualizados,
      qualification_data: qualificacaoAtualizada,
    },
  }
}
