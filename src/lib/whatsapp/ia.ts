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
  instrucoesExtras?: string | null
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
    params.instrucoesExtras?.trim() || "",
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

export interface TranscricaoAudio {
  texto: string
  confianca: number | null
  minutos: number
  custoUsd: number
}

export interface AudioGerado {
  buffer: Buffer
  mimeType: string
  minutos: number
  custoUsd: number
}

/** Estimativa de minutos falados a partir do texto (~150 palavras/min). */
export function estimarMinutosFala(texto: string): number {
  const palavras = texto.trim().split(/\s+/).filter(Boolean).length
  return Math.max(0.05, palavras / 150)
}

function mimeParaFormato(mimeType: string): string {
  const mapa: Record<string, string> = {
    "audio/ogg": "ogg",
    "audio/opus": "opus",
    "audio/mpeg": "mp3",
    "audio/mp4": "mp4",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/webm": "webm",
    "audio/aac": "aac",
    "audio/amr": "amr",
  }
  return mapa[mimeType.toLowerCase()] || "ogg"
}

function montarWav(pcm: Buffer, sampleRate: number): Buffer {
  const cabecalho = Buffer.alloc(44)
  cabecalho.write("RIFF", 0)
  cabecalho.writeUInt32LE(36 + pcm.length, 4)
  cabecalho.write("WAVE", 8)
  cabecalho.write("fmt ", 12)
  cabecalho.writeUInt32LE(16, 16)
  cabecalho.writeUInt16LE(1, 20)
  cabecalho.writeUInt16LE(1, 22)
  cabecalho.writeUInt32LE(sampleRate, 24)
  cabecalho.writeUInt32LE(sampleRate * 2, 28)
  cabecalho.writeUInt16LE(2, 32)
  cabecalho.writeUInt16LE(16, 34)
  cabecalho.write("data", 36)
  cabecalho.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([cabecalho, pcm])
}

/**
 * Transcreve áudio do WhatsApp para texto (pt-BR, com detecção de idioma).
 * Provedor "gemini" usa a API do Google; os demais usam o endpoint compatível
 * da plataforma (OpenRouter/OpenAI) com modelo de transcrição.
 */
export async function transcreverAudioIA(params: {
  audioBase64: string
  mimeType: string
  duracaoSegundos: number | null
  provider: string
  modelo: string
  apiKey: string | null
  baseUrl: string
  geminiApiKey?: string | null
  custoPorMinutoUsd: number
}): Promise<TranscricaoAudio> {
  const minutos = Math.max(0.05, (params.duracaoSegundos ?? 30) / 60)
  const custoUsd = Number((minutos * params.custoPorMinutoUsd).toFixed(6))
  const prompt =
    'Transcreva este áudio fielmente em português (ou no idioma falado). Retorne SOMENTE JSON: {"texto":"...","confianca":0.0-1.0}. Se não der para entender, texto vazio e confianca baixa.'

  if (params.provider === "gemini") {
    const apiKey = params.geminiApiKey || params.apiKey
    if (!apiKey) throw new Error("Provedor de transcrição não configurado.")
    const modelo = params.modelo?.trim()
    if (!modelo) throw new Error("Modelo de transcrição não configurado em /plataforma.")
    const resposta = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: params.mimeType || "audio/ogg",
                    data: params.audioBase64,
                  },
                },
              ],
            },
          ],
          generationConfig: { temperature: 0, responseMimeType: "application/json" },
        }),
        signal: AbortSignal.timeout(60000),
      }
    )
    const corpo = await resposta.json().catch(() => null)
    if (!resposta.ok) {
      throw new Error(corpo?.error?.message || "Falha ao transcrever o áudio.")
    }
    const bruto =
      corpo?.candidates?.[0]?.content?.parts
        ?.map((parte: { text?: string }) => parte?.text || "")
        .join("") || ""
    const json = extrairJson(bruto) as { texto?: unknown; confianca?: unknown } | null
    const texto = typeof json?.texto === "string" ? json.texto.trim() : bruto.trim()
    const confianca =
      typeof json?.confianca === "number"
        ? Math.min(1, Math.max(0, json.confianca))
        : texto
          ? 0.85
          : 0.2
    if (!texto) throw new Error("Áudio sem fala reconhecível.")
    return { texto, confianca, minutos, custoUsd }
  }

  const apiKey = params.apiKey || process.env.OPENROUTER_API_KEY
  if (!apiKey) throw new Error("Provedor de transcrição não configurado.")
  const modelo = params.modelo?.trim()
  if (!modelo) throw new Error("Modelo de transcrição não configurado em /plataforma.")
  const baseUrl = params.baseUrl.replace(/\/$/, "")
  const resposta = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: modelo,
      temperature: 0,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            {
              type: "input_audio",
              input_audio: {
                data: params.audioBase64,
                format: mimeParaFormato(params.mimeType),
              },
            },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(60000),
  })
  const corpo = await resposta.json().catch(() => null)
  if (!resposta.ok) {
    throw new Error(corpo?.error?.message || "Falha ao transcrever o áudio.")
  }
  const bruto = corpo?.choices?.[0]?.message?.content
  const texto =
    typeof bruto === "string"
      ? ((extrairJson(bruto)?.texto as string | undefined)?.trim() || bruto.trim())
      : ""
  if (!texto) throw new Error("Áudio sem fala reconhecível.")
  return { texto, confianca: 0.85, minutos, custoUsd }
}

/**
 * Sintetiza texto em áudio com a voz configurada do agente.
 * Provedor "gemini" usa o TTS do Google; os demais usam /audio/speech
 * compatível (OpenAI/OpenRouter), formato opus.
 */
export async function gerarAudioIA(params: {
  texto: string
  vozProvedor: string
  velocidade: number
  provider: string
  modelo: string
  apiKey: string | null
  baseUrl: string
  geminiApiKey?: string | null
  custoPorMinutoUsd: number
}): Promise<AudioGerado> {
  const textoLimpo = params.texto.trim().slice(0, 1500)
  if (!textoLimpo) throw new Error("Texto vazio para síntese de voz.")
  const minutos = estimarMinutosFala(textoLimpo)
  const custoUsd = Number((minutos * params.custoPorMinutoUsd).toFixed(6))

  if (params.provider === "gemini") {
    const apiKey = params.geminiApiKey || params.apiKey
    if (!apiKey) throw new Error("Provedor de voz não configurado.")
    const modelo = params.modelo?.trim()
    if (!modelo) throw new Error("Modelo de síntese de voz não configurado em /plataforma.")
    const resposta = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: textoLimpo }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: params.vozProvedor },
              },
            },
          },
        }),
        signal: AbortSignal.timeout(60000),
      }
    )
    const corpo = await resposta.json().catch(() => null)
    if (!resposta.ok) {
      throw new Error(corpo?.error?.message || "Falha ao gerar o áudio.")
    }
    const parte = corpo?.candidates?.[0]?.content?.parts?.find(
      (item: { inlineData?: { data?: string; mimeType?: string } }) =>
        item?.inlineData?.data
    )
    const dados = parte?.inlineData?.data as string | undefined
    if (!dados) throw new Error("O provedor de voz não retornou áudio.")
    const mimeOrigem = parte.inlineData.mimeType || ""
    const pcm = Buffer.from(dados, "base64")
    const taxa = Number(/rate=(\d+)/.exec(mimeOrigem)?.[1] || 24000)
    const buffer = mimeOrigem.includes("L16") ? montarWav(pcm, taxa) : pcm
    return {
      buffer,
      mimeType: mimeOrigem.includes("L16") ? "audio/wav" : mimeOrigem || "audio/wav",
      minutos,
      custoUsd,
    }
  }

  const apiKey = params.apiKey || process.env.OPENROUTER_API_KEY
  if (!apiKey) throw new Error("Provedor de voz não configurado.")
  const modelo = params.modelo?.trim()
  if (!modelo) throw new Error("Modelo de síntese de voz não configurado em /plataforma.")
  const baseUrl = params.baseUrl.replace(/\/$/, "")
  const resposta = await fetch(`${baseUrl}/audio/speech`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: modelo,
      input: textoLimpo,
      voice: params.vozProvedor || "nova",
      response_format: "opus",
      speed: params.velocidade || 1,
    }),
    signal: AbortSignal.timeout(60000),
  })
  if (!resposta.ok) {
    const corpo = await resposta.json().catch(() => null)
    throw new Error(corpo?.error?.message || "Falha ao gerar o áudio.")
  }
  const buffer = Buffer.from(await resposta.arrayBuffer())
  if (!buffer.length) throw new Error("O provedor de voz retornou áudio vazio.")
  return { buffer, mimeType: "audio/ogg", minutos, custoUsd }
}
