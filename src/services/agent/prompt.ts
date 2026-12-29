import type { AgentContexto } from "./context"
import type { AgentEvent } from "./types"

/**
 * Compõe o System Prompt apenas com:
 * - o prompt manual do agente (única fonte de instruções/comportamento);
 * - a base de conhecimento;
 * - dados neutros de contexto (snapshot do lead e horários disponíveis).
 * Nenhuma regra, exemplo ou instrução operacional é adicionada pelo código.
 */
export function construirSystemPrompt(
  ctx: AgentContexto,
  event: Pick<AgentEvent, "channel" | "eventType">
): string {
  const snapshot = {
    data_hora_sao_paulo: ctx.agoraTexto,
    canal: event.channel,
    lead: ctx.lead
      ? {
          nome: ctx.lead.name,
          empresa: ctx.lead.company,
          telefone: ctx.lead.phone,
          whatsapp_lid: ctx.lead.whatsapp_lid,
          contato_confirmado: ctx.lead.contact_confirmed,
          etapa_funil: ctx.lead.status,
          modo_ia: ctx.lead.ai_mode,
          qualificacao: ctx.lead.qualification_data,
          ultimo_resumo: ctx.lead.last_ai_summary || ctx.lead.ai_summary,
          ultimo_canal: ctx.lead.last_contact_channel,
        }
      : null,
    agendamentos_do_lead: ctx.agendamentos,
  }

  const partes = [
    ctx.agente?.system_prompt?.trim() || "",
    ctx.conhecimento
      ? `Base de conhecimento da empresa:\n${ctx.conhecimento}`
      : "",
    [
      "DADOS DE CONTEXTO (snapshot):",
      JSON.stringify(snapshot, null, 2),
    ].join("\n"),
    ctx.slotsTexto,
  ]

  return partes.filter(Boolean).join("\n\n")
}
