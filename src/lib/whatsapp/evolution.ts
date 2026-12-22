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
