const EVOLUTION_URL = process.env.EVOLUTION_URL
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY

export function evolutionConfigurada(): boolean {
  return Boolean(EVOLUTION_URL && EVOLUTION_API_KEY)
}

/**
 * Envia texto pela Evolution API e devolve o message_id gerado.
 * Lança Error com a mensagem amigável já extraída da resposta.
 */
export async function enviarTextoWhatsApp(
  instancia: string,
  numero: string,
  texto: string
): Promise<string> {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) {
    throw new Error("Integração WhatsApp não configurada no servidor.")
  }

  let resposta: Response
  try {
    resposta = await fetch(
      `${EVOLUTION_URL.replace(/\/$/, "")}/message/sendText/${encodeURIComponent(instancia)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: EVOLUTION_API_KEY,
        },
        body: JSON.stringify({ number: numero, text: texto }),
        signal: AbortSignal.timeout(20000),
      }
    )
  } catch (erro) {
    throw new Error(
      erro instanceof Error && erro.name === "TimeoutError"
        ? "WhatsApp demorou demais para responder."
        : "Não foi possível conectar ao WhatsApp."
    )
  }

  const retorno = await resposta.json().catch(() => null)
  if (!resposta.ok) {
    throw new Error(
      retorno?.response?.message ||
        retorno?.message ||
        "Falha ao enviar pelo WhatsApp."
    )
  }

  return retorno?.key?.id || retorno?.messageId || crypto.randomUUID()
}

export interface MidiaBaixada {
  base64: string
  mimeType: string
}

/**
 * Baixa a mídia de uma mensagem da Evolution como base64.
 * Tenta getBase64FromMediaMessage e cai para o download direto por messageId.
 */
export async function baixarMidiaEvolution(
  instancia: string,
  messageKey: { remoteJid: string; id: string; fromMe: boolean } | null,
  messageId: string
): Promise<MidiaBaixada> {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) {
    throw new Error("Integração WhatsApp não configurada no servidor.")
  }
  const base = EVOLUTION_URL.replace(/\/$/, "")
  const headers = {
    "Content-Type": "application/json",
    apikey: EVOLUTION_API_KEY,
  }

  if (messageKey) {
    const resposta = await fetch(
      `${base}/message/getBase64FromMediaMessage/${encodeURIComponent(instancia)}`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ message: { key: messageKey } }),
        signal: AbortSignal.timeout(30000),
      }
    ).catch(() => null)
    if (resposta?.ok) {
      const corpo = await resposta.json().catch(() => null)
      const base64 = corpo?.base64 || corpo?.data?.base64
      if (typeof base64 === "string" && base64.length > 0) {
        return {
          base64,
          mimeType: corpo?.mimetype || corpo?.mimeType || "audio/ogg",
        }
      }
    }
  }

  const direta = await fetch(
    `${base}/media/download/${encodeURIComponent(instancia)}/${encodeURIComponent(messageId)}`,
    { headers: { apikey: EVOLUTION_API_KEY }, signal: AbortSignal.timeout(30000) }
  )
  if (!direta.ok) {
    throw new Error("Falha ao baixar o áudio do WhatsApp.")
  }
  const buffer = Buffer.from(await direta.arrayBuffer())
  return {
    base64: buffer.toString("base64"),
    mimeType: direta.headers.get("content-type") || "audio/ogg",
  }
}

/**
 * Envia mensagem de voz (áudio gravado) pela Evolution.
 * O payload `audio` em base64 é o formato aceito como nota de voz.
 */
export async function enviarAudioWhatsApp(
  instancia: string,
  numero: string,
  audioBase64: string
): Promise<string> {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) {
    throw new Error("Integração WhatsApp não configurada no servidor.")
  }
  let resposta: Response
  try {
    resposta = await fetch(
      `${EVOLUTION_URL.replace(/\/$/, "")}/message/sendWhatsAppAudio/${encodeURIComponent(instancia)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: EVOLUTION_API_KEY,
        },
        body: JSON.stringify({ number: numero, audio: audioBase64, delay: 1200 }),
        signal: AbortSignal.timeout(30000),
      }
    )
  } catch {
    throw new Error("Não foi possível conectar ao WhatsApp.")
  }
  const retorno = await resposta.json().catch(() => null)
  if (!resposta.ok) {
    throw new Error(
      retorno?.response?.message || retorno?.message || "Falha ao enviar o áudio."
    )
  }
  return retorno?.key?.id || retorno?.messageId || crypto.randomUUID()
}
