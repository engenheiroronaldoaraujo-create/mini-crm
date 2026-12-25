export interface TurnoHistorico {
  direcao: "entrada" | "saida"
  conteudo: string | null
}

export interface RespostaIA {
  texto: string
  tokensTotal: number
  custoUsd: number
}

export interface ResumoConversaIA {
  resumo: string
  proximaAcao: string | null
  dados: Record<string, unknown>
  tokensTotal: number
  custoUsd: number
}

const MODELO_PADRAO = "google/gemini-2.0-flash"

function extrairJson(texto: string): Record<string, unknown> | null {
  const limpo = texto
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim()
  try {
    const valor = JSON.parse(limpo)
    return valor && typeof valor === "object" && !Array.isArray(valor)
      ? (valor as Record<string, unknown>)
      : null
  } catch {
    const inicio = limpo.indexOf("{")
    const fim = limpo.lastIndexOf("}")
    if (inicio < 0 || fim <= inicio) return null
    try {
      const valor = JSON.parse(limpo.slice(inicio, fim + 1))
      return valor && typeof valor === "object" && !Array.isArray(valor)
        ? (valor as Record<string, unknown>)
        : null
    } catch {
      return null
    }
  }
}

/**
 * Gera a resposta do agente SDR de WhatsApp via OpenRouter
 * (mesmo provedor/modelo configurado no agente em /agentes).
 */
export async function gerarRespostaIA(params: {
  modelo: string | null
  temperatura: number | null
  systemPrompt: string
  conhecimento: string | null
  historico: TurnoHistorico[]
  nomeContato: string | null
  apiKey?: string | null
  baseUrl?: string | null
}): Promise<RespostaIA> {
  const apiKey = params.apiKey || process.env.OPENROUTER_API_KEY
  if (!apiKey) {
    throw new Error("Provedor de IA da plataforma não configurado.")
  }
  const baseUrl = (params.baseUrl || "https://openrouter.ai/api/v1").replace(/\/$/, "")

  const instrucoes = [
    params.systemPrompt.trim(),
    params.conhecimento?.trim()
      ? `Base de conhecimento da empresa:\n${params.conhecimento.trim()}`
      : "",
    params.nomeContato
      ? `O nome do contato é ${params.nomeContato}.`
      : "",
    "Responda apenas a próxima mensagem para o contato, em português, de forma natural e breve (máximo de 3 parágrafos curtos). Não use formatação markdown pesada; listas simples são aceitáveis.",
  ]
    .filter(Boolean)
    .join("\n\n")

  const mensagens = [
    { role: "system", content: instrucoes },
    ...params.historico
      .filter((item) => item.conteudo?.trim())
      .map((item) => ({
        role: item.direcao === "entrada" ? "user" : "assistant",
        content: item.conteudo as string,
      })),
  ]

  const resposta = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: params.modelo?.trim() || MODELO_PADRAO,
      temperature: params.temperatura ?? 0.7,
      messages: mensagens,
    }),
    signal: AbortSignal.timeout(30000),
  })

  const corpo = await resposta.json().catch(() => null)
  if (!resposta.ok) {
    throw new Error(
      corpo?.error?.message || "Falha ao gerar resposta com a IA."
    )
  }

  const texto = corpo?.choices?.[0]?.message?.content
  if (typeof texto !== "string" || texto.trim() === "") {
    throw new Error("A IA retornou uma resposta vazia.")
  }

  return {
    texto: texto.trim(),
    tokensTotal: Number(corpo?.usage?.total_tokens ?? 0) || 0,
    custoUsd: Number(corpo?.usage?.cost ?? 0) || 0,
  }
}

/**
 * Extrai resumo comercial, próxima ação e dados de qualificação do histórico.
 * A saída é validada e nunca deve bloquear o atendimento em caso de falha.
 */
export async function resumirConversaIA(params: {
  modelo: string | null
  historico: TurnoHistorico[]
  nomeContato: string | null
  apiKey?: string | null
  baseUrl?: string | null
}): Promise<ResumoConversaIA> {
  const apiKey = params.apiKey || process.env.OPENROUTER_API_KEY
  if (!apiKey) throw new Error("Provedor de IA da plataforma não configurado.")
  const baseUrl = (params.baseUrl || "https://openrouter.ai/api/v1").replace(/\/$/, "")

  const mensagens = [
    {
      role: "system",
      content: [
        "Você analisa conversas de vendas consultivas em português.",
        "Retorne SOMENTE JSON válido com as chaves: resumo (string curta), proxima_acao (string ou null) e dados (objeto com necessidade, orcamento, urgencia, prazo, objecao quando existirem).",
        "Não invente informação que não esteja na conversa. Não inclua dados sensíveis desnecessários.",
      ].join(" "),
    },
    {
      role: "user",
      content: [
        params.nomeContato ? `Contato: ${params.nomeContato}` : "",
        ...params.historico
          .filter((item) => item.conteudo?.trim())
          .map(
            (item) =>
              `${item.direcao === "entrada" ? "Cliente" : "IA"}: ${item.conteudo}`
          ),
      ]
        .filter(Boolean)
        .join("\n")
        .slice(-12000),
    },
  ]

  const resposta = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: params.modelo?.trim() || MODELO_PADRAO,
      temperature: 0.1,
      messages: mensagens,
    }),
    signal: AbortSignal.timeout(30000),
  })

  const corpo = await resposta.json().catch(() => null)
  if (!resposta.ok) {
    throw new Error(corpo?.error?.message || "Falha ao resumir a conversa.")
  }
  const texto = corpo?.choices?.[0]?.message?.content
  const json = typeof texto === "string" ? extrairJson(texto) : null
  if (!json || typeof json.resumo !== "string" || !json.resumo.trim()) {
    throw new Error("A IA não retornou um resumo válido.")
  }

  return {
    resumo: json.resumo.trim().slice(0, 2000),
    proximaAcao:
      typeof json.proxima_acao === "string" && json.proxima_acao.trim()
        ? json.proxima_acao.trim().slice(0, 500)
        : null,
    dados:
      json.dados && typeof json.dados === "object" && !Array.isArray(json.dados)
        ? (json.dados as Record<string, unknown>)
        : {},
    tokensTotal: Number(corpo?.usage?.total_tokens ?? 0) || 0,
    custoUsd: Number(corpo?.usage?.cost ?? 0) || 0,
  }
}
