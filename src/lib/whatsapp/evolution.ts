const EVOLUTION_URL = process.env.EVOLUTION_URL
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY

export function evolutionConfigurada(): boolean {
  return Boolean(EVOLUTION_URL && EVOLUTION_API_KEY)
}

function baseEvolution(): string {
  return (EVOLUTION_URL || "").replace(/\/$/, "")
}

function headersEvolution(): Record<string, string> {
  return {
    "Content-Type": "application/json",
    apikey: EVOLUTION_API_KEY || "",
  }
}

/** Nome único e determinístico por workspace, sem exigir que o cliente invente um. */
export function gerarNomeInstancia(workspaceId: string): string {
  const sufixo = Math.random().toString(16).slice(2, 8)
  return `fluana-${workspaceId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toLowerCase()}-${sufixo}`
}

export interface QrCodeEvolution {
  qrcode: string | null
  connected: boolean
  paircode?: string | null
}

/** Cria instância dedicated na Evolution preparada para QR Code. */
export async function criarInstanciaEvolution(instancia: string): Promise<void> {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) {
    throw new Error("Evolution API não configurada no servidor.")
  }
  const resposta = await fetch(`${baseEvolution()}/instance/create`, {
    method: "POST",
    headers: headersEvolution(),
    body: JSON.stringify({
      instanceName: instancia,
      token: EVOLUTION_API_KEY,
      qrcode: true,
      integration: "WHATSAPP-BAILEYS",
    }),
    signal: AbortSignal.timeout(25000),
  })
  const corpo = await resposta.json().catch(() => null)
  if (!resposta.ok) {
    throw new Error(
      corpo?.response?.message ||
        corpo?.message ||
        `Falha ao criar instância na Evolution (${resposta.status}).`
    )
  }
}

/** Registra o webhook do CRM automaticamente na instância criada. */
export async function registrarWebhookEvolution(instancia: string): Promise<string> {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) {
    throw new Error("Evolution API não configurada no servidor.")
  }
  const segredo = process.env.WHATSAPP_WEBHOOK_SECRET?.trim()
  if (!segredo) {
    throw new Error("WHATSAPP_WEBHOOK_SECRET não configurado no servidor.")
  }
  const origem =
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "")
  if (!origem) {
    throw new Error("NEXT_PUBLIC_APP_URL não configurado para registrar o webhook.")
  }
  const url = `${origem}/api/whatsapp/webhook?secret=${encodeURIComponent(segredo)}`
  const payloadBase = {
    webhook: {
      enabled: true,
      url,
      events: ["MESSAGES_UPSERT", "MESSAGES_UPDATE", "CONNECTION_UPDATE"],
      webhookByEvents: false,
      webhookBase64: true,
    },
  }

  // Versões da Evolution aceitam headers como objeto ou como array de {name, value}.
  const variantes = [
    { ...payloadBase, webhook: { ...payloadBase.webhook, headers: { "x-webhook-secret": segredo } } },
    {
      ...payloadBase,
      webhook: {
        ...payloadBase.webhook,
        headers: [{ name: "x-webhook-secret", value: segredo }],
      },
    },
    payloadBase, // fallback: segredo já via query string
  ]

  let ultimoErro = "Falha ao registrar webhook na Evolution."
  for (const payload of variantes) {
    const resposta = await fetch(
      `${baseEvolution()}/webhook/set/${encodeURIComponent(instancia)}`,
      {
        method: "POST",
        headers: headersEvolution(),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20000),
      }
    ).catch(() => null)
    if (resposta?.ok) return url
    const corpo = await resposta?.json().catch(() => null)
    ultimoErro = corpo?.response?.message || corpo?.message || ultimoErro
    if (resposta && resposta.status !== 400 && resposta.status !== 422) break
  }
  throw new Error(ultimoErro)
}

export async function buscarQrCodeEvolution(
  instancia: string
): Promise<QrCodeEvolution> {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) {
    throw new Error("Evolution API não configurada no servidor.")
  }
  const resposta = await fetch(
    `${baseEvolution()}/instance/qrcode/${encodeURIComponent(instancia)}`,
    {
      headers: headersEvolution(),
      signal: AbortSignal.timeout(20000),
    }
  )
  const corpo = await resposta.json().catch(() => null)
  if (!resposta.ok) {
    const mensagem =
      corpo?.response?.message || corpo?.message || "Não foi possível gerar o QR Code."
    if (/connected|conectad|already/i.test(mensagem)) {
      return { qrcode: null, connected: true }
    }
    throw new Error(mensagem)
  }
  const bruto =
    typeof corpo === "string"
      ? corpo
      : corpo?.qrcode || corpo?.base64 || corpo?.code || corpo?.response?.qrcode
  if (typeof bruto !== "string" || !bruto.trim()) {
    if (corpo?.connected === true || corpo?.state === "open") {
      return { qrcode: null, connected: true }
    }
    throw new Error("A Evolution não retornou o QR Code. Tente gerar novamente.")
  }
  const qrcode = bruto.startsWith("data:image")
    ? bruto
    : `data:image/png;base64,${bruto.replace(/^data:image\/[a-z]+;base64,/i, "")}`
  return { qrcode, connected: false, paircode: corpo?.pairingCode ?? null }
}

export async function estadoConexaoEvolution(
  instancia: string
): Promise<"open" | "close" | "connecting"> {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) {
    throw new Error("Evolution API não configurada no servidor.")
  }
  const resposta = await fetch(
    `${baseEvolution()}/instance/connectionState/${encodeURIComponent(instancia)}`,
    {
      headers: headersEvolution(),
      signal: AbortSignal.timeout(15000),
    }
  )
  const corpo = await resposta.json().catch(() => null)
  if (!resposta.ok) {
    throw new Error(
      corpo?.response?.message || corpo?.message || "Instância não encontrada na Evolution."
    )
  }
  const estado = String(corpo?.state || corpo?.instance?.state || "").toLowerCase()
  if (estado === "open" || estado === "connected") return "open"
  if (estado === "connecting" || estado === "qrcode") {
    return "connecting"
  }
  return "close"
}

/** Retorna o número conectado (JID) quando disponível na Evolution. */
export async function telefoneInstanciaEvolution(
  instancia: string
): Promise<string | null> {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) return null
  const resposta = await fetch(
    `${baseEvolution()}/instance/fetchInstances?instanceName=${encodeURIComponent(instancia)}`,
    {
      headers: headersEvolution(),
      signal: AbortSignal.timeout(15000),
    }
  )
  if (!resposta.ok) return null
  const corpo = await resposta.json().catch(() => null)
  const item = Array.isArray(corpo) ? corpo[0] : corpo
  const jid = String(item?.ownerJid || item?.owner || item?.number || "")
  const digits = jid.replace(/\D/g, "")
  return digits.length >= 10 ? digits.slice(0, 15) : null
}

export async function deletarInstanciaEvolution(instancia: string): Promise<void> {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) return
  await fetch(
    `${baseEvolution()}/instance/delete/${encodeURIComponent(instancia)}`,
    {
      method: "DELETE",
      headers: headersEvolution(),
      signal: AbortSignal.timeout(20000),
    }
  ).catch(() => undefined)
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
