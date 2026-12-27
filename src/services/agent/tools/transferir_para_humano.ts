import { gravarAuditoriaAgente } from "../audit"
import type { ToolExecutionParams, ToolExecutionResult } from "../types"
import type { z } from "zod"
import type { transferirHumanoSchema } from "./schemas"

type Argumentos = z.infer<typeof transferirHumanoSchema>

export async function executarTransferirParaHumano(
  params: ToolExecutionParams,
  args: Argumentos
): Promise<ToolExecutionResult> {
  if (!params.leadId) {
    return { ok: false, erro: "Lead obrigatório para transferir." }
  }

  const { data: lead } = await params.supabase
    .from("leads")
    .select("id, name, assigned_to, ai_mode")
    .eq("id", params.leadId)
    .eq("workspace_id", params.workspaceId)
    .maybeSingle()
  if (!lead) {
    return { ok: false, erro: "Lead não encontrado no workspace." }
  }
  if (lead.ai_mode === "human_only") {
    await gravarAuditoriaAgente(params.supabase, {
      workspaceId: params.workspaceId,
      leadId: params.leadId,
      actorType: "ai",
      action: "handoff_to_human",
      reason: `${args.reason || args.motivo} (lead já estava em atendimento humano)`,
      payload: {
        motivo: args.motivo,
        ja_transferido: true,
        event_key: params.eventKey,
      },
    })
    return {
      ok: true,
      resultado: {
        ai_mode: "human_only",
        ja_transferido: true,
      },
    }
  }

  const { error: erroLead } = await params.supabase
    .from("leads")
    .update({ ai_mode: "human_only" })
    .eq("id", params.leadId)
    .eq("workspace_id", params.workspaceId)
  if (erroLead) {
    await gravarAuditoriaAgente(params.supabase, {
      workspaceId: params.workspaceId,
      leadId: params.leadId,
      actorType: "ai",
      action: "tool_failed",
      reason: "Falha ao alterar ai_mode para human_only.",
      payload: { tool: "transferir_para_humano", erro: erroLead.message },
    })
    return { ok: false, erro: erroLead.message }
  }

  // Sincroniza conversas abertas do lead: IA deixa de responder.
  const { data: conversasAbertas } = await params.supabase
    .from("conversations")
    .select("id")
    .eq("workspace_id", params.workspaceId)
    .eq("lead_id", params.leadId)
    .eq("status", "aberta")
  const idsConversas = (conversasAbertas ?? []).map((item) => item.id)
  if (idsConversas.length > 0) {
    await params.supabase
      .from("conversations")
      .update({ status: "pendente" })
      .eq("workspace_id", params.workspaceId)
      .in("id", idsConversas)
    await params.supabase.from("conversation_assignments").insert(
      idsConversas.map((conversaId) => ({
        workspace_id: params.workspaceId,
        conversation_id: conversaId,
        de: "ai",
        para: "humano",
        motivo: args.motivo,
      }))
    )
  }

  // Notificação para o responsável designado ou dono do workspace.
  let destinatario: string | null = lead.assigned_to ?? null
  if (!destinatario) {
    const { data: workspace } = await params.supabase
      .from("workspaces")
      .select("owner_id")
      .eq("id", params.workspaceId)
      .maybeSingle()
    destinatario = workspace?.owner_id ?? null
  }
  await params.supabase.from("notifications").insert({
    workspace_id: params.workspaceId,
    user_id: destinatario,
    lead_id: params.leadId,
    type: "handoff",
    title: `Atendimento humano solicitado — ${lead.name || "Lead"}`,
    body: args.resumo?.trim() || args.motivo,
  })

  await gravarAuditoriaAgente(params.supabase, {
    workspaceId: params.workspaceId,
    leadId: params.leadId,
    actorType: "ai",
    action: "handoff_to_human",
    reason: args.reason || args.motivo,
    payload: {
      motivo: args.motivo,
      resumo: args.resumo ?? null,
      conversas_afetadas: idsConversas,
      notificado_user_id: destinatario,
      event_key: params.eventKey,
    },
  })

  return {
    ok: true,
    resultado: {
      ai_mode: "human_only",
      conversas_afetadas: idsConversas.length,
      notificado: Boolean(destinatario),
    },
  }
}
