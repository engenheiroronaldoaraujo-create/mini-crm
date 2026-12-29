import { obterSegredoWebhookWhatsapp } from "@/lib/server/whatsapp"
import { listarChatsNormalizados } from "@/lib/whatsapp/history"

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

function codigoErroRede(erro: unknown): string {
  if (!erro || typeof erro !== "object") return ""
  const registro = erro as { code?: unknown; cause?: unknown }
  const causa = registro.cause as { code?: unknown } | undefined
  return String(causa?.code || registro.code || "")
}

/** Traduz erros de rede do fetch (undici) para mensagens acionáveis. */
function descreverErroRedeEvolution(erro: unknown): string {
  const codigo = codigoErroRede(erro)
  const mensagens: Record<string, string> = {
    ENOTFOUND: "endereço da Evolution não encontrado (DNS). Verifique EVOLUTION_URL.",
    EAI_AGAIN: "falha temporária de DNS ao consultar a Evolution. Tente novamente.",
    ECONNREFUSED: "a Evolution recusou a conexão. Verifique EVOLUTION_URL e porta.",
    ECONNRESET: "a conexão com a Evolution foi encerrada.",
    ETIMEDOUT: "tempo esgotado ao conectar à Evolution API.",
    UND_ERR_CONNECT_TIMEOUT: "tempo esgotado ao conectar à Evolution API.",
    CERT_HAS_EXPIRED: "o certificado HTTPS da Evolution expirou.",
    DEPTH_ZERO_SELF_SIGNED_CERT: "o certificado HTTPS da Evolution é autoassinado.",
    UNABLE_TO_VERIFY_LEAF_SIGNATURE: "o certificado HTTPS da Evolution é inválido.",
    ERR_TLS_CERT_ALTNAME_INVALID: "o certificado HTTPS da Evolution não corresponde ao domínio.",
  }
  if (mensagens[codigo]) return mensagens[codigo]
  if (erro instanceof Error && erro.name === "TimeoutError") {
    return "tempo esgotado ao consultar a Evolution API."
  }
  if (codigo) return `não foi possível conectar à Evolution API (${codigo}).`
  return "não foi possível conectar à Evolution API."
}

async function fetchEvolution(
  caminho: string,
  init: RequestInit = {},
  timeoutMs = 20000,
  tentativas = 2
): Promise<Response> {
  let ultimoErro: unknown = null
  for (let tentativa = 0; tentativa < tentativas; tentativa++) {
    try {
      const headers = new Headers(headersEvolution())
      if (init.headers) {
        new Headers(init.headers).forEach((valor, chave) => headers.set(chave, valor))
      }
      return await fetch(`${baseEvolution()}${caminho}`, {
        ...init,
        headers,
        signal: init.signal ?? AbortSignal.timeout(timeoutMs),
      })
    } catch (erro) {
      ultimoErro = erro
      const codigo = codigoErroRede(erro)
      const tempoEsgotado =
        (erro instanceof Error && erro.name === "TimeoutError") ||
        codigo === "ETIMEDOUT" ||
        codigo === "UND_ERR_CONNECT_TIMEOUT"
      if (tempoEsgotado || tentativa >= tentativas - 1) break
      await new Promise((resolver) => setTimeout(resolver, 350))
    }
  }
  console.error(
    "[evolution] falha de rede:",
    caminho.replace(/\/[^/]+\/[^/]+$/, "/…"),
    ultimoErro instanceof Error ? ultimoErro.message : ultimoErro,
    codigoErroRede(ultimoErro)
  )
  throw new Error(descreverErroRedeEvolution(ultimoErro))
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
      // O CRM puxa o histórico sob demanda via /api/whatsapp/sync; desligar o
      // sync nativo evita que mensagens antigas cheguem como MESSAGES_UPSERT e
      // disparem respostas da IA.
      syncFullHistory: false,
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

function origemPublica(requestOrigin?: string): string {
  return (
    (requestOrigin ? new URL(requestOrigin).origin.replace(/\/$/, "") : "") ||
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "")
  )
}

function urlBase(url: string): string {
  try {
    const u = new URL(url)
    return `${u.origin}${u.pathname.replace(/\/$/, "")}`
  } catch {
    return url.split("?")[0].replace(/\/$/, "")
  }
}

/** Lê o webhook registrado na instância (Evolution v2: GET /webhook/find). */
export async function obterWebhookEvolution(
  instancia: string
): Promise<{ enabled: boolean; url: string; events: string[] } | null> {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) return null
  const resposta = await fetch(
    `${baseEvolution()}/webhook/find/${encodeURIComponent(instancia)}`,
    {
      headers: headersEvolution(),
      signal: AbortSignal.timeout(8000),
    }
  ).catch(() => null)
  if (!resposta?.ok) return null
  const corpo = await resposta.json().catch(() => null)
  const registro = corpo?.webhook ?? corpo
  if (!registro || typeof registro !== "object") return null
  return {
    enabled: Boolean(registro.enabled),
    url: String(registro.url || ""),
    events: Array.isArray(registro.events) ? registro.events : [],
  }
}

/** Confirma se o webhook está ativo e aponta para este app (ignora query string). */
export async function webhookEstaAtivo(
  instancia: string,
  requestOrigin?: string
): Promise<boolean> {
  const atual = await obterWebhookEvolution(instancia)
  if (!atual?.enabled) return false
  const origem = origemPublica(requestOrigin)
  if (!origem) return false
  return urlBase(atual.url) === urlBase(`${origem}/api/whatsapp/webhook`)
}

/**
 * Registra o webhook do CRM na instância. Tenta variações de payload aceitas
 * pelas versões da Evolution v2 e confirma a persistência via /webhook/find.
 */
export async function registrarWebhookEvolution(
  instancia: string,
  requestOrigin?: string
): Promise<string> {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) {
    throw new Error("Evolution API não configurada no servidor.")
  }
  const { segredo } = await obterSegredoWebhookWhatsapp()
  if (!segredo) {
    throw new Error(
      "Segredo do webhook não configurado. Defina em /plataforma → Integrações → Webhook WhatsApp (ou WHATSAPP_WEBHOOK_SECRET no ambiente)."
    )
  }
  const origem = origemPublica(requestOrigin)
  if (!origem) {
    throw new Error("Não foi possível determinar a URL pública para o webhook.")
  }
  const url = `${origem}/api/whatsapp/webhook?secret=${encodeURIComponent(segredo)}`
  const baseWebhook = {
    enabled: true,
    url,
    byEvents: false,
    base64: true,
    events: ["MESSAGES_UPSERT", "MESSAGES_UPDATE", "CONNECTION_UPDATE"],
  }

  // v2.3.x exige headers objeto; versões antigas aceitam array; o segredo
  // também vai na query string para funcionar mesmo sem header customizado.
  const variantes = [
    { ...baseWebhook, headers: { "x-webhook-secret": segredo } },
    baseWebhook,
    { ...baseWebhook, headers: [{ name: "x-webhook-secret", value: segredo }] },
  ]

  let ultimoErro = "Falha ao registrar webhook na Evolution."
  for (const webhook of variantes) {
    const resposta = await fetch(
      `${baseEvolution()}/webhook/set/${encodeURIComponent(instancia)}`,
      {
        method: "POST",
        headers: headersEvolution(),
        body: JSON.stringify({ webhook }),
        signal: AbortSignal.timeout(12000),
      }
    ).catch(() => null)
    const corpo = await resposta?.json().catch(() => null)
    if (!resposta?.ok) {
      ultimoErro =
        corpo?.response?.message ||
        corpo?.message ||
        `Evolution recusou o webhook (${resposta?.status ?? "sem resposta"}).`
      continue
    }
    const registrado = await obterWebhookEvolution(instancia)
    if (!registrado) {
      // Versão sem /webhook/find: aceita o 201/200 da escrita.
      return url
    }
    if (
      registrado.enabled &&
      urlBase(registrado.url) === urlBase(url)
    ) {
      return url
    }
    ultimoErro = `Evolution não confirmou o webhook (enabled=${registrado.enabled}, url=${registrado.url || "vazia"}).`
    break // POST foi aceito; tentar outros headers não resolveria a confirmação.
  }
  throw new Error(ultimoErro)
}

function extrairQrDoCorpo(corpo: any): string | null {
  const candidatos = [
    typeof corpo === "string" ? corpo : null,
    corpo?.qrcode,
    corpo?.base64,
    corpo?.code,
    corpo?.response?.qrcode,
    corpo?.qrcode?.base64,
    corpo?.data?.qrcode,
    corpo?.data?.base64,
  ]
  const bruto = candidatos.find(
    (item): item is string => typeof item === "string" && item.trim().length > 20
  )
  if (!bruto) return null
  return bruto.startsWith("data:image")
    ? bruto
    : `data:image/png;base64,${bruto.replace(/^data:image\/[a-z]+;base64,/i, "")}`
}

/**
 * Obtém o QR Code para pareamento.
 * Evolution v2 usa GET /instance/connect/{instancia}; versões v1 usam
 * GET /instance/qrcode/{instancia}. Tenta v2 primeiro e cai para v1.
 */
export async function buscarQrCodeEvolution(
  instancia: string
): Promise<QrCodeEvolution> {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) {
    throw new Error("Evolution API não configurada no servidor.")
  }
  const caminhos = [
    `/instance/connect/${encodeURIComponent(instancia)}`,
    `/instance/qrcode/${encodeURIComponent(instancia)}`,
  ]
  let ultimoErro = "Não foi possível gerar o QR Code."
  let ultimoCorpo: any = null

  for (const caminho of caminhos) {
    // O QR pode levar alguns instantes para ficar disponível após criar a instância.
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      const resposta = await fetch(`${baseEvolution()}${caminho}`, {
        headers: headersEvolution(),
        signal: AbortSignal.timeout(20000),
      }).catch(() => null)
      const corpo = await resposta?.json().catch(() => null)
      ultimoCorpo = corpo
      if (!resposta) {
        ultimoErro = "Não foi possível conectar à Evolution API."
        break
      }
      if (!resposta.ok) {
        ultimoErro =
          corpo?.response?.message ||
          corpo?.message ||
          `Endpoint ${caminho} retornou ${resposta.status}.`
        if (/connected|conectad|already/i.test(ultimoErro)) {
          return { qrcode: null, connected: true }
        }
        break // tenta o próximo caminho
      }
      if (corpo?.connected === true || corpo?.state === "open") {
        return { qrcode: null, connected: true }
      }
      const qrcode = extrairQrDoCorpo(corpo)
      if (qrcode) {
        return {
          qrcode,
          connected: false,
          paircode: corpo?.pairingCode ?? corpo?.pairing_code ?? null,
        }
      }
      ultimoErro = "QR Code ainda sendo gerado pela Evolution."
      if (tentativa < 2) {
        await new Promise((resolver) => setTimeout(resolver, 600))
      }
    }
  }
  if (ultimoCorpo?.count === 0) {
    throw new Error(
      "A Evolution ainda não gerou o QR Code. Aguarde alguns segundos e clique em 'Gerar novo QR'."
    )
  }
  throw new Error(ultimoErro)
}

export async function estadoConexaoEvolution(
  instancia: string
): Promise<"open" | "close" | "connecting"> {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) {
    throw new Error("Evolution API não configurada no servidor.")
  }
  const resposta = await fetchEvolution(
    `/instance/connectionState/${encodeURIComponent(instancia)}`,
    {},
    15000,
    2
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

async function postarEvolution(
  caminho: string,
  corpo: unknown,
  timeoutMs = 30000
): Promise<{ ok: boolean; status: number; corpo: unknown; erro: string | null }> {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) {
    throw new Error("Evolution API não configurada no servidor.")
  }
  try {
    const resposta = await fetchEvolution(
      caminho,
      {
        method: "POST",
        body: JSON.stringify(corpo ?? {}),
      },
      timeoutMs,
      2
    )
    const corpoResposta = await resposta.json().catch(() => null)
    if (resposta.ok) {
      return { ok: true, status: resposta.status, corpo: corpoResposta, erro: null }
    }
    const erro =
      (corpoResposta as any)?.response?.message ||
      (corpoResposta as any)?.message ||
      `Evolution retornou ${resposta.status}.`
    return {
      ok: false,
      status: resposta.status,
      corpo: corpoResposta,
      erro: typeof erro === "string" ? erro : `Evolution retornou ${resposta.status}.`,
    }
  } catch (erro) {
    return {
      ok: false,
      status: 0,
      corpo: null,
      erro:
        erro instanceof Error
          ? erro.message
          : "Não foi possível conectar à Evolution API.",
    }
  }
}

/**
 * Lista chats da instância para sincronização de histórico.
 * Usa /chat/findChats e cai para /chat/findContacts quando a versão da
 * Evolution não devolve chats (ou o endpoint falha).
 */
export async function buscarChatsEvolution(
  instancia: string
): Promise<{ payload: unknown; fonte: "chats" | "contatos" }> {
  const enc = encodeURIComponent(instancia)
  const chats = await postarEvolution(`/chat/findChats/${enc}`, { where: {} })
  if (chats.ok && listarChatsNormalizados(chats.corpo).length > 0) {
    return { payload: chats.corpo, fonte: "chats" }
  }
  const contatos = await postarEvolution(`/chat/findContacts/${enc}`, { where: {} })
  if (contatos.ok && listarChatsNormalizados(contatos.corpo).length > 0) {
    return { payload: contatos.corpo, fonte: "contatos" }
  }
  if (contatos.ok) {
    return { payload: contatos.corpo, fonte: "contatos" }
  }
  if (chats.ok) {
    return { payload: chats.corpo, fonte: "chats" }
  }
  throw new Error(
    chats.erro || contatos.erro || "Não foi possível listar os chats da instância."
  )
}

/**
 * Tenta descobrir o telefone real (PN) de um contato que chegou como @lid.
 * Em versões da Evolution que mantêm o cache LID↔PN, /chat/whatsappNumbers
 * devolve o JID @s.whatsapp.net correspondente; caso contrário, retorna null.
 */
export async function resolverTelefoneLidEvolution(
  instancia: string,
  jidLid: string
): Promise<string | null> {
  const enc = encodeURIComponent(instancia)
  const resultado = await postarEvolution(`/chat/whatsappNumbers/${enc}`, {
    numbers: [jidLid],
  })
  if (!resultado.ok) return null
  const lista = Array.isArray(resultado.corpo)
    ? resultado.corpo
    : [resultado.corpo]
  for (const item of lista) {
    if (!item || typeof item !== "object") continue
    const registro = item as Record<string, unknown>
    if (registro.exists === false) continue
    const jid =
      typeof registro.jid === "string"
        ? registro.jid
        : typeof registro.wuid === "string"
          ? registro.wuid
          : ""
    if (!jid.toLowerCase().endsWith("@s.whatsapp.net")) continue
    const digitos = jid.split("@")[0].split(":")[0].replace(/\D/g, "")
    if (digitos.length >= 10 && digitos.length <= 15) return digitos
  }
  return null
}

/**
 * Busca mensagens recentes da instância (sem filtro de chat) para descobrir
 * conversas que ainda não aparecem na listagem de chats.
 */
export async function buscarMensagensRecentesEvolution(
  instancia: string,
  limite = 200
): Promise<unknown | null> {
  const enc = encodeURIComponent(instancia)
  const resultado = await postarEvolution(`/chat/findMessages/${enc}`, {
    page: 1,
    offset: limite,
    limit: limite,
  })
  return resultado.ok ? resultado.corpo : null
}

/** Busca uma página de mensagens de um chat na Evolution. */
export async function buscarMensagensEvolution(
  instancia: string,
  remoteJid: string,
  pagina: number,
  tamanhoPagina: number
): Promise<unknown> {
  const enc = encodeURIComponent(instancia)
  const resultado = await postarEvolution(`/chat/findMessages/${enc}`, {
    // Versões recentes da Evolution aceitam remoteJidAlt no OR do filtro;
    // isso encontra mensagens guardadas com o JID de telefone e o LID no
    // campo alternativo (ou vice-versa). Versões antigas ignoram o campo.
    where: { key: { remoteJid, remoteJidAlt: remoteJid } },
    page: pagina,
    offset: tamanhoPagina,
    limit: tamanhoPagina,
  })
  if (!resultado.ok) {
    throw new Error(resultado.erro || "Falha ao buscar mensagens na Evolution.")
  }
  return resultado.corpo
}
