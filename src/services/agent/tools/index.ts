import type { ZodType } from "zod"
import { gravarAuditoriaDaFerramenta } from "./audit"
import type {
  LlmToolDefinition,
  ToolExecutionParams,
  ToolExecutionResult,
} from "../types"
import { executarAgendarReuniao } from "./agendar_reuniao"
import { executarConfirmarNomeTelefone } from "./confirmar_nome_telefone"
import { executarDispararLigacaoIA } from "./disparar_ligacao_ia"
import { executarQualificarLead } from "./qualificar_lead"
import { executarResumirETranscrever } from "./resumir_e_transcrever"
import {
  agendarReuniaoSchema,
  confirmarNomeTelefoneSchema,
  DEFINICOES_FERRAMENTAS,
  dispararLigacaoSchema,
  qualificarLeadSchema,
  resumirTranscreverSchema,
  transferirHumanoSchema,
} from "./schemas"
import { executarTransferirParaHumano } from "./transferir_para_humano"

export { DEFINICOES_FERRAMENTAS }

const FERRAMENTAS: Record<
  string,
  {
    schema: ZodType<unknown>
    executar: (
      params: ToolExecutionParams,
      args: never
    ) => Promise<ToolExecutionResult>
  }
> = {
  qualificar_lead: {
    schema: qualificarLeadSchema,
    executar: (params, args) =>
      executarQualificarLead(params, args as Parameters<typeof executarQualificarLead>[1]),
  },
  confirmar_nome_telefone: {
    schema: confirmarNomeTelefoneSchema,
    executar: (params, args) =>
      executarConfirmarNomeTelefone(
        params,
        args as Parameters<typeof executarConfirmarNomeTelefone>[1]
      ),
  },
  agendar_reuniao: {
    schema: agendarReuniaoSchema,
    executar: (params, args) =>
      executarAgendarReuniao(params, args as Parameters<typeof executarAgendarReuniao>[1]),
  },
  disparar_ligacao_ia: {
    schema: dispararLigacaoSchema,
    executar: (params, args) =>
      executarDispararLigacaoIA(params, args as Parameters<typeof executarDispararLigacaoIA>[1]),
  },
  resumir_e_transcrever: {
    schema: resumirTranscreverSchema,
    executar: (params, args) =>
      executarResumirETranscrever(
        params,
        args as Parameters<typeof executarResumirETranscrever>[1]
      ),
  },
  transferir_para_humano: {
    schema: transferirHumanoSchema,
    executar: (params, args) =>
      executarTransferirParaHumano(
        params,
        args as Parameters<typeof executarTransferirParaHumano>[1]
      ),
  },
}

export async function executarFerramenta(
  params: ToolExecutionParams
): Promise<ToolExecutionResult> {
  const ferramenta = FERRAMENTAS[params.nome]
  if (!ferramenta) {
    const erro = `Ferramenta desconhecida: ${params.nome}`
    await gravarAuditoriaDaFerramenta(params, {
      workspaceId: params.workspaceId,
      leadId: params.leadId,
      actorType: "ai",
      action: "tool_failed",
      reason: erro,
      payload: { tool: params.nome, event_key: params.eventKey },
    })
    console.warn(
      "[agent_tool]",
      JSON.stringify({
        tool: params.nome,
        ok: false,
        erro,
        lead_id: params.leadId,
        event_key: params.eventKey,
      })
    )
    return { ok: false, erro }
  }

  const parsed = ferramenta.schema.safeParse(params.argumentos)
  if (!parsed.success) {
    const detalhes = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "args"}: ${issue.message}`)
      .join("; ")
      .slice(0, 500)
    await gravarAuditoriaDaFerramenta(params, {
      workspaceId: params.workspaceId,
      leadId: params.leadId,
      actorType: "ai",
      action: "tool_failed",
      reason: "Argumentos inválidos na ferramenta.",
      payload: {
        tool: params.nome,
        erro: detalhes,
        event_key: params.eventKey,
      },
    })
    console.warn(
      "[agent_tool]",
      JSON.stringify({
        tool: params.nome,
        ok: false,
        erro: detalhes,
        lead_id: params.leadId,
        event_key: params.eventKey,
      })
    )
    return { ok: false, erro: `Argumentos inválidos: ${detalhes}` }
  }

  try {
    const resultado = await ferramenta.executar(params, parsed.data as never)
    console.info(
      "[agent_tool]",
      JSON.stringify({
        tool: params.nome,
        ok: resultado.ok,
        erro: resultado.erro ?? null,
        lead_id: params.leadId,
        event_key: params.eventKey,
      })
    )
    return resultado
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : "Erro inesperado na ferramenta."
    await gravarAuditoriaDaFerramenta(params, {
      workspaceId: params.workspaceId,
      leadId: params.leadId,
      actorType: "ai",
      action: "tool_failed",
      reason: mensagem,
      payload: { tool: params.nome, event_key: params.eventKey },
    })
    console.error(
      "[agent_tool]",
      JSON.stringify({
        tool: params.nome,
        ok: false,
        erro: mensagem,
        lead_id: params.leadId,
        event_key: params.eventKey,
      })
    )
    return { ok: false, erro: mensagem }
  }
}
