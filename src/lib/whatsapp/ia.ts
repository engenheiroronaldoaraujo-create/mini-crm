export interface TurnoHistorico {
  direcao: "entrada" | "saida"
  conteudo: string | null
}

export interface RespostaIA {
  texto: string
  tokensTotal: number
  custoUsd: number
}

const MODELO_PADRAO = "google/gemini-2.0-flash"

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
}): Promise<RespostaIA> {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY não configurada no servidor.")
  }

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

  const resposta = await fetch(
    "https://openrouter.ai/api/v1/chat/completions",
    {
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
    }
  )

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
