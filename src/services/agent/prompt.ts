import type { AgentContexto } from "./context"
import type { AgentEvent } from "./types"

/**
 * Compõe o System Prompt com o snapshot de contexto do lead e as regras
 * de uso das ferramentas. O prompt do agente continua sendo a base.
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
    configuracao_empresa: ctx.settings
      ? {
          nome_agente: ctx.settings.agent_name,
          oferta: ctx.settings.offer_description,
          regras_de_preco: ctx.settings.price_rules,
          horarios: ctx.settings.available_hours,
          perguntas_qualificacao: ctx.settings.qualification_questions,
          tratativas_objecao: ctx.settings.objection_handlers,
          promessas_proibidas: ctx.settings.forbidden_promises,
        }
      : null,
  }

  const partes = [
    ctx.agente?.system_prompt?.trim() || "",
    ctx.conhecimento
      ? `Base de conhecimento da empresa:\n${ctx.conhecimento}`
      : "",
    [
      "CONTEXTO ATUAL DO LEAD (snapshot):",
      JSON.stringify(snapshot, null, 2),
    ].join("\n"),
    ctx.slotsTexto,
    [
      "FERRAMENTAS DISPONÍVEIS (function calling):",
      "- Se o snapshot indicar contato_confirmado=false (ex.: contato novo @lid ou telefone ainda não confirmado), sua primeira tarefa é confirmar o NOME COMPLETO e o TELEFONE/WhatsApp com o contato, de forma natural, antes de avançar na qualificação. Só chame confirmar_nome_telefone depois que o contato informar/confirmar nome e telefone. Nunca invente número, DDD ou complete dados sem confirmação.",
      "- Use confirmar_nome_telefone para salvar o nome e o telefone confirmados pelo contato.",
      "- Use qualificar_lead para registrar/atualizar dados de qualificação coletados na conversa (merge parcial).",
      "- Use agendar_reuniao apenas com um horário real listado acima e confirmação explícita do contato.",
      "- Use disparar_ligacao_ia quando fizer sentido uma ligação de voz (sempre informe o motivo em reason).",
      "- Use resumir_e_transcrever ao final de ciclos longos ou após ligação para salvar resumo.",
      "- Use transferir_para_humano quando o contato pedir atendimento humano, houver reclamação grave ou você não conseguir resolver.",
      "Nunca prometa preços, descontos ou prazos fora das regras da empresa. Nunca invente disponibilidade de agenda.",
      "Responda em português, de forma natural e breve (máximo 3 parágrafos curtos), sem markdown pesado.",
    ].join("\n"),
  ]

  return partes.filter(Boolean).join("\n\n")
}
