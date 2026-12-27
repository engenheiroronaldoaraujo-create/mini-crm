import { createAdminClient } from "@/lib/supabase/admin"
import { gerarRespostaIA } from "@/lib/whatsapp/ia"
import { gravarAuditoriaAgente } from "./audit"
import { carregarContextoAgente } from "./context"
import {
  chamarLlmComFerramentas,
  erroSemSuporteATools,
} from "./llm"
import { construirSystemPrompt } from "./prompt"
import { DEFINICOES_FERRAMENTAS, executarFerramenta } from "./tools"
import type {
  AgentEvent,
  LlmMessage,
  OrchestratorInput,
  OrchestratorResult,
} from "./types"

const MAX_TURNOS_LLM = 4

function resultadoVazio(): OrchestratorResult {
  return {
    skipped: false,
    replyText: null,
    tokensTotal: 0,
    costUsd: 0,
    toolsExecuted: [],
  }
}

function resultadoPulado(motivo: string, duplicate = false): OrchestratorResult {
  return {
    skipped: true,
    skipReason: motivo,
    duplicate,
    replyText: null,
    tokensTotal: 0,
    costUsd: 0,
    toolsExecuted: [],
  }
}

/**
 * Orquestrador central, independente do canal.
 * Fluxo: idempotência -> snapshot de contexto -> gate de controle (ai_mode e
 * conversa) -> LLM com function calling -> execução das tools -> auditoria ->
 * devolve o texto de resposta para o adapter do canal.
 */
export async function orquestrarAgente(
  input: OrchestratorInput
): Promise<OrchestratorResult> {
  const supabase = createAdminClient()
  if (!supabase) {
    console.warn(
      "[ai_mode_gate_reason]",
      JSON.stringify({ reason: "sem_credenciais_servico" })
    )
    return resultadoPulado("sem_credenciais_servico")
  }

  const workspaceId = input.tenantId
  if (!workspaceId) {
    console.warn(
      "[ai_mode_gate_reason]",
      JSON.stringify({ reason: "workspace_ausente" })
    )
    return resultadoPulado("workspace_ausente")
  }

  const pular = (
    motivo: string,
    extra: Record<string, unknown> = {},
    duplicate = false
  ): OrchestratorResult => {
    console.info(
      "[ai_mode_gate_reason]",
      JSON.stringify({
        reason: motivo,
        workspace_id: workspaceId,
        lead_id: input.leadId,
        channel: input.channel,
        event_type: input.eventType,
        ...extra,
      })
    )
    return resultadoPulado(motivo, duplicate)
  }

  // 1) Idempotência por evento (retries de webhook/serviço de voz).
  const eventKey = input.eventKey?.trim() || null
  console.info(
    "[orchestrator_hit]",
    JSON.stringify({
      workspace_id: workspaceId,
      lead_id: input.leadId,
      channel: input.channel,
      event_type: input.eventType,
      event_key: eventKey,
      conversation_id: input.conversationId ?? null,
    })
  )
  if (eventKey) {
    const { error } = await supabase.from("agent_event_dedup").insert({
      workspace_id: workspaceId,
      event_key: eventKey,
      event_type: input.eventType,
      lead_id: input.leadId ?? null,
    })
    if (error) {
      if (error.code === "23505") {
        return pular("evento_duplicado", { event_key: eventKey }, true)
      }
      console.error("[agent/orchestrator] dedup:", error.message)
    }
  }

  const limparDedup = async () => {
    if (!eventKey) return
    await supabase
      .from("agent_event_dedup")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("event_key", eventKey)
      .then(
        () => undefined,
        () => undefined
      )
  }

  const ctx = await carregarContextoAgente(supabase, {
    leadId: input.leadId,
    tenantId: workspaceId,
    channel: input.channel,
    conversationId: input.conversationId ?? null,
    eventType: input.eventType,
  })

  if (input.leadId && !ctx.lead) {
    await limparDedup()
    return pular("lead_nao_encontrado", { lead_id: input.leadId })
  }

  const resultado = resultadoVazio()

  // 2) Eventos de ligação finalizada: salva resumo/transcrição e canal.
  // Não geram resposta automática; funcionam mesmo com IA pausada/humana.
  if (input.eventType === "call_completed") {
    const payload = input.payload ?? {}
    const argumentos = {
      resumo: payload.summary ?? payload.resumo ?? input.messageContent ?? null,
      transcricao:
        payload.transcript ??
        payload.transcricao ??
        input.audioTranscript ??
        null,
      call_id: payload.callId ?? payload.call_id ?? null,
      resultado: payload.outcome ?? payload.resultado ?? null,
      canal: "voice_call",
    }
    const exec = await executarFerramenta({
      supabase,
      workspaceId,
      leadId: input.leadId,
      conversationId: ctx.conversa?.id ?? null,
      eventKey,
      nome: "resumir_e_transcrever",
      argumentos,
    })
    resultado.toolsExecuted.push({
      name: "resumir_e_transcrever",
      ok: exec.ok,
      erro: exec.erro,
    })
    if (input.leadId) {
      await supabase
        .from("leads")
        .update({ last_contact_channel: "voice_call" })
        .eq("id", input.leadId)
        .eq("workspace_id", workspaceId)
    }
    await gravarAuditoriaAgente(supabase, {
      workspaceId,
      leadId: input.leadId,
      actorType: "system",
      action: "call_completed",
      reason:
        typeof argumentos.resultado === "string"
          ? argumentos.resultado
          : "ligação finalizada",
      payload: {
        call_id:
          typeof argumentos.call_id === "string" ? argumentos.call_id : null,
        resumo_salvo: exec.ok,
      },
    })
    return resultado
  }

  // 3) Gate de controle: IA só responde se o lead estiver ativo e a conversa
  // com a IA aberta. Pausada/humano registra o evento e aborta a resposta.
  const aiMode = ctx.lead?.ai_mode ?? "active"
  if (aiMode !== "active") {
    await gravarAuditoriaAgente(supabase, {
      workspaceId,
      leadId: input.leadId,
      actorType: "system",
      action: "ai_response_skipped",
      reason: `ai_mode=${aiMode}`,
      payload: { event_type: input.eventType, channel: input.channel },
    })
    return pular(`ai_mode_${aiMode}`, {
      ai_mode: aiMode,
      conversation_status: ctx.conversa?.status ?? null,
      conversation_responsavel: ctx.conversa?.responsavel ?? null,
    })
  }

  if (input.channel === "whatsapp") {
    if (
      !ctx.conversa ||
      ctx.conversa.responsavel !== "ai" ||
      ctx.conversa.status !== "aberta"
    ) {
      await gravarAuditoriaAgente(supabase, {
        workspaceId,
        leadId: input.leadId,
        actorType: "system",
        action: "ai_response_skipped",
        reason: "conversa_nao_esta_com_ia",
        payload: {
          conversation_id: ctx.conversa?.id ?? input.conversationId ?? null,
          status: ctx.conversa?.status ?? null,
          responsavel: ctx.conversa?.responsavel ?? null,
        },
      })
      return pular("conversa_nao_esta_com_ia", {
        ai_mode: aiMode,
        conversation_status: ctx.conversa?.status ?? null,
        conversation_responsavel: ctx.conversa?.responsavel ?? null,
      })
    }
    if (!ctx.agente || !ctx.agente.canais?.includes("whatsapp")) {
      return pular("agente_whatsapp_indisponivel", {
        has_agent: Boolean(ctx.agente),
      })
    }
  }

  const llm = input.llm
  if (!llm || !llm.apiKey) {
    await limparDedup()
    return pular("llm_nao_configurado", { has_llm: Boolean(llm) })
  }

  // 4) Mensagens para o LLM: system prompt com snapshot + histórico recente.
  const systemPrompt = construirSystemPrompt(ctx, input)
  const mensagens: LlmMessage[] = [{ role: "system", content: systemPrompt }]
  for (const turno of ctx.historico) {
    const conteudo = turno.conteudo?.trim()
    if (!conteudo) continue
    mensagens.push({
      role: turno.direcao === "entrada" ? "user" : "assistant",
      content: conteudo,
    })
  }
  const ultimaEntrada = [...ctx.historico]
    .reverse()
    .find((turno) => turno.direcao === "entrada")
    ?.conteudo?.trim()
  const entradaAtual = (
    input.messageContent ||
    input.audioTranscript ||
    ""
  ).trim()
  if (entradaAtual && entradaAtual !== ultimaEntrada) {
    mensagens.push({ role: "user", content: entradaAtual })
  }
  if (mensagens.length <= 1) {
    await limparDedup()
    return pular("sem_mensagem", { history_size: ctx.historico.length })
  }

  let tokensTotal = 0
  let custoUsd = 0
  let usouFerramentas = false

  const chamarFallbackTexto = async (motivo: string): Promise<void> => {
    console.warn(
      "[orchestrator_fallback_direct]",
      JSON.stringify({
        reason: motivo,
        model: llm.model,
        workspace_id: workspaceId,
        lead_id: input.leadId,
        event_type: input.eventType,
        event_key: eventKey,
      })
    )
    await gravarAuditoriaAgente(supabase, {
      workspaceId,
      leadId: input.leadId,
      actorType: "system",
      action: "llm_fallback_direct",
      reason: motivo,
      payload: {
        model: llm.model,
        fallback: "gerarRespostaIA",
        event_type: input.eventType,
        channel: input.channel,
        event_key: eventKey,
      },
    })
    const fallback = await gerarRespostaIA({
      modelo: llm.model,
      temperatura: llm.temperature,
      systemPrompt,
      conhecimento: null,
      historico: ctx.historico,
      nomeContato: input.contactName ?? null,
      apiKey: llm.apiKey,
      baseUrl: llm.baseUrl,
    })
    tokensTotal += fallback.tokensTotal
    custoUsd += fallback.custoUsd
    resultado.replyText = fallback.texto
  }

  try {
    for (let turno = 0; turno < MAX_TURNOS_LLM; turno++) {
      let resposta
      try {
        resposta = await chamarLlmComFerramentas({
          apiKey: llm.apiKey,
          baseUrl: llm.baseUrl,
          model: llm.model,
          temperature: llm.temperature,
          messages: mensagens,
          tools: DEFINICOES_FERRAMENTAS,
        })
      } catch (erro) {
        if (!usouFerramentas && erroSemSuporteATools(erro)) {
          await chamarFallbackTexto(
            erro instanceof Error ? erro.message : "Erro desconhecido no LLM"
          )
          resultado.tokensTotal = tokensTotal
          resultado.costUsd = custoUsd
          return resultado
        }
        console.error(
          "[orchestrator_llm_error]",
          JSON.stringify({
            model: llm.model,
            turno,
            error: erro instanceof Error ? erro.message : String(erro),
            workspace_id: workspaceId,
            lead_id: input.leadId,
          })
        )
        throw erro
      }

      tokensTotal += resposta.tokensTotal
      custoUsd += resposta.costUsd
      console.info(
        "[tool_calls_count]",
        JSON.stringify({
          turno,
          count: resposta.toolCalls.length,
          names: resposta.toolCalls.map((call) => call.function.name),
          has_text: Boolean(resposta.text),
          tokens_total: resposta.tokensTotal,
          model: llm.model,
          lead_id: input.leadId,
          event_key: eventKey,
        })
      )

      if (resposta.toolCalls.length === 0) {
        resultado.replyText = resposta.text
        break
      }

      usouFerramentas = true
      mensagens.push({
        role: "assistant",
        content: resposta.text,
        tool_calls: resposta.toolCalls,
      })

      for (const call of resposta.toolCalls) {
        let argumentos: Record<string, unknown> = {}
        try {
          const bruto = JSON.parse(call.function.arguments || "{}")
          if (bruto && typeof bruto === "object" && !Array.isArray(bruto)) {
            argumentos = bruto as Record<string, unknown>
          }
        } catch {
          argumentos = {}
        }
        const exec = await executarFerramenta({
          supabase,
          workspaceId,
          leadId: input.leadId,
          conversationId: ctx.conversa?.id ?? null,
          eventKey,
          nome: call.function.name,
          argumentos,
        })
        console.info(
          "[orchestrator_tool]",
          JSON.stringify({
            tool: call.function.name,
            ok: exec.ok,
            erro: exec.erro ?? null,
            lead_id: input.leadId,
            event_key: eventKey,
          })
        )
        resultado.toolsExecuted.push({
          name: call.function.name,
          ok: exec.ok,
          erro: exec.erro,
        })
        mensagens.push({
          role: "tool",
          tool_call_id: call.id,
          name: call.function.name,
          content: JSON.stringify({
            ok: exec.ok,
            resultado: exec.resultado ?? null,
            erro: exec.erro ?? null,
          }).slice(0, 4000),
        })
      }
    }

    if (!resultado.replyText && usouFerramentas) {
      try {
        const final = await chamarLlmComFerramentas({
          apiKey: llm.apiKey,
          baseUrl: llm.baseUrl,
          model: llm.model,
          temperature: llm.temperature,
          messages: mensagens,
          tools: [],
        })
        tokensTotal += final.tokensTotal
        custoUsd += final.costUsd
        resultado.replyText = final.text
      } catch (erro) {
        console.error("[agent/orchestrator] síntese final:", erro)
      }
    }
  } catch (erro) {
    await limparDedup()
    throw erro
  }

  // 5) Revalida controle antes de devolver a resposta (evita sobrescrever
  // mudança de ai_mode/responsável feita enquanto o LLM gerava).
  if (resultado.replyText && input.channel === "whatsapp") {
    const [leadAtual, conversaAtual] = await Promise.all([
      input.leadId
        ? supabase
            .from("leads")
            .select("ai_mode")
            .eq("id", input.leadId)
            .eq("workspace_id", workspaceId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      (ctx.conversa?.id ?? input.conversationId)
        ? supabase
            .from("conversations")
            .select("status, responsavel")
            .eq(
              "id",
              (ctx.conversa?.id ?? input.conversationId) as string
            )
            .eq("workspace_id", workspaceId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ])
    const modoAtual = leadAtual?.data?.ai_mode ?? "active"
    const conversaOk = conversaAtual?.data
      ? conversaAtual.data.responsavel === "ai" &&
        conversaAtual.data.status === "aberta"
      : true
    if (modoAtual !== "active" || !conversaOk) {
      await gravarAuditoriaAgente(supabase, {
        workspaceId,
        leadId: input.leadId,
        actorType: "system",
        action: "ai_response_discarded",
        reason: "controle alterado durante a geração",
        payload: {
          ai_mode: modoAtual,
          status: conversaAtual?.data?.status ?? null,
          responsavel: conversaAtual?.data?.responsavel ?? null,
        },
      })
      resultado.replyText = null
    }
  }

  resultado.tokensTotal = tokensTotal
  resultado.costUsd = custoUsd
  return resultado
}

export function descreverEvento(event: AgentEvent): string {
  return `${event.eventType}:${event.channel}:${event.leadId ?? "sem-lead"}`
}
