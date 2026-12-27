import type {
  LlmMessage,
  LlmToolCall,
  LlmToolDefinition,
} from "./types"

export const TIMEOUT_POR_TURNO_MS = 20000

export class LlmToolsError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = "LlmToolsError"
    this.status = status
  }
}

export interface ChamadaLlmParams {
  apiKey: string
  baseUrl: string
  model: string
  temperature: number | null
  messages: LlmMessage[]
  tools: LlmToolDefinition[]
  timeoutMs?: number
}

export interface RespostaLlm {
  text: string | null
  toolCalls: LlmToolCall[]
  tokensTotal: number
  costUsd: number
}

/** Chama o provedor compatível com OpenAI/OpenRouter com function calling. */
export async function chamarLlmComFerramentas(
  params: ChamadaLlmParams
): Promise<RespostaLlm> {
  const baseUrl = params.baseUrl.replace(/\/$/, "")
  const body: Record<string, unknown> = {
    model: params.model,
    temperature: params.temperature ?? 0.7,
    messages: params.messages,
  }
  if (params.tools.length > 0) {
    body.tools = params.tools
  }

  let resposta: Response
  try {
    resposta = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(params.timeoutMs ?? TIMEOUT_POR_TURNO_MS),
    })
  } catch (erro) {
    const mensagem =
      erro instanceof Error && erro.name === "TimeoutError"
        ? "Tempo esgotado ao consultar o modelo de IA."
        : erro instanceof Error
          ? erro.message
          : "Falha de rede ao consultar o modelo de IA."
    throw new LlmToolsError(mensagem, 0)
  }

  const corpo = await resposta.json().catch(() => null)
  if (!resposta.ok) {
    const mensagem =
      corpo?.error?.message ||
      corpo?.message ||
      "Falha ao gerar resposta com a IA."
    throw new LlmToolsError(String(mensagem), resposta.status)
  }

  const escolha = corpo?.choices?.[0]?.message
  const toolCalls: LlmToolCall[] = Array.isArray(escolha?.tool_calls)
    ? escolha.tool_calls.filter(
        (item: { id?: string; function?: { name?: string } }) =>
          item?.id && item?.function?.name
      )
    : []
  const texto =
    typeof escolha?.content === "string" && escolha.content.trim()
      ? escolha.content.trim()
      : null

  return {
    text: texto,
    toolCalls,
    tokensTotal: Number(corpo?.usage?.total_tokens ?? 0) || 0,
    costUsd: Number(corpo?.usage?.cost ?? 0) || 0,
  }
}

/** Heurística para identificar provedor/modelo sem suporte a function calling. */
export function erroSemSuporteATools(erro: unknown): boolean {
  if (!(erro instanceof LlmToolsError)) return false
  // Só cai no fallback textual quando o erro realmente aponta ausência de
  // suporte a tools/function calling (evita mascarar outros erros do LLM).
  if (erro.status === 404 || erro.status === 405 || erro.status === 501) {
    return true
  }
  if (erro.status === 400 || erro.status === 422) {
    const texto = erro.message.toLowerCase()
    return [
      "tool",
      "function",
      "unsupported",
      "not support",
      "no endpoints",
      "does not support",
      "requires",
    ].some((termo) => texto.includes(termo))
  }
  return false
}
