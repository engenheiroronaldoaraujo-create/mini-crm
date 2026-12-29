// Parser puro do payload do webhook da Evolution (evento MESSAGES_UPSERT).
// Sem imports de framework/banco para poder ser testado isoladamente.

export interface AnuncioReferral {
  titulo: string | null
  descricao: string | null
  id: string | null
  url: string | null
  clickId: string | null
}

export interface MensagemRecebida {
  messageId: string
  /** Dígitos do remetente (telefone ou id @lid) */
  contato: string
  ehLid: boolean
  ehGrupo: boolean
  propria: boolean
  pushName: string | null
  /** Telefone alternativo (PN) quando o remetente chega como @lid. */
  telefoneAlternativo: string | null
  texto: string | null
  tipo: "texto" | "audio" | "imagem" | "arquivo" | "sistema"
  /** Preenchido quando a mensagem veio de clique em anúncio (externalAdReply) */
  anuncio: AnuncioReferral | null
  mediaUrl: string | null
  mimeType: string | null
  durationSeconds: number | null
  messageKey: { remoteJid: string; id: string; fromMe: boolean } | null
}

type Registro = Record<string, unknown>

function comoRegistro(valor: unknown): Registro | null {
  return typeof valor === "object" && valor !== null
    ? (valor as Registro)
    : null
}

function comoTexto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() !== "" ? valor : null
}

/** Busca recursiva (profundidade limitada) por uma chave no payload da mensagem. */
function buscarChave(valor: unknown, chave: string, profundidade = 0): unknown {
  if (profundidade > 6 || typeof valor !== "object" || valor === null) {
    return undefined
  }
  const registro = comoRegistro(valor)
  if (!registro) return undefined
  if (chave in registro) return registro[chave]
  for (const item of Object.values(registro)) {
    const encontrado = buscarChave(item, chave, profundidade + 1)
    if (encontrado !== undefined) return encontrado
  }
  return undefined
}

function extrairAnuncio(mensagem: Registro): AnuncioReferral | null {
  const bruto = comoRegistro(buscarChave(mensagem, "externalAdReply"))
  if (!bruto) return null
  return {
    titulo: comoTexto(bruto.title) ?? comoTexto(bruto.headline),
    descricao: comoTexto(bruto.body),
    id: comoTexto(bruto.sourceId) ?? comoTexto(bruto.id),
    url: comoTexto(bruto.sourceUrl) ?? comoTexto(bruto.url),
    clickId: comoTexto(bruto.ctwaClid) ?? comoTexto(bruto.clickId),
  }
}

export function extrairTextoETipo(mensagem: Registro): {
  texto: string | null
  tipo: MensagemRecebida["tipo"]
} {
  const conversa = comoTexto(mensagem.conversation)
  if (conversa) return { texto: conversa, tipo: "texto" }

  const estendida = comoRegistro(mensagem.extendedTextMessage)
  const textoEstendido = estendida ? comoTexto(estendida.text) : null
  if (textoEstendido) return { texto: textoEstendido, tipo: "texto" }

  if (mensagem.audioMessage) return { texto: null, tipo: "audio" }

  const imagem = comoRegistro(mensagem.imageMessage)
  if (imagem) return { texto: comoTexto(imagem.caption), tipo: "imagem" }

  if (mensagem.documentMessage || mensagem.videoMessage) {
    const doc = comoRegistro(mensagem.documentMessage)
    const video = comoRegistro(mensagem.videoMessage)
    return {
      texto: comoTexto(doc?.caption) ?? comoTexto(video?.caption),
      tipo: "arquivo",
    }
  }

  const botoes = comoRegistro(mensagem.buttonsResponseMessage)
  const textoBotoes = botoes ? comoTexto(botoes.selectedDisplayText) : null
  if (textoBotoes) return { texto: textoBotoes, tipo: "texto" }

  const lista = comoRegistro(mensagem.listResponseMessage)
  const selecao = lista ? comoRegistro(lista.singleSelectReply) : null
  const textoLista = selecao ? comoTexto(selecao.selectedRowId) : null
  if (textoLista) return { texto: textoLista, tipo: "texto" }

  return { texto: null, tipo: "sistema" }
}

/**
 * Normaliza um payload de webhook da Evolution.
 * Retorna null quando o payload não é um evento de mensagem utilizável.
 */
export function extrairMensagem(payload: unknown): MensagemRecebida | null {
  const raiz = comoRegistro(payload)
  if (!raiz) return null

  const dados = comoRegistro(raiz.data) ?? raiz
  const chave = comoRegistro(dados.key)
  const mensagem = comoRegistro(dados.message)
  if (!chave || !mensagem) return null

  const remoteJid = comoTexto(chave.remoteJid)
  const messageId = comoTexto(chave.id)
  if (!remoteJid || !messageId) return null

  const [numero, dominio] = remoteJid.split("@")
  const contato = (numero ?? "").replace(/\D/g, "")
  if (!contato) return null

  const { texto, tipo } = extrairTextoETipo(mensagem)

  const audio = comoRegistro(mensagem.audioMessage)
  const imagem = comoRegistro(mensagem.imageMessage)
  const documento = comoRegistro(mensagem.documentMessage)
  const midia = audio ?? imagem ?? documento
  const segundosBrutos = audio?.seconds
  const durationSeconds =
    typeof segundosBrutos === "number" && segundosBrutos > 0
      ? Math.round(segundosBrutos)
      : null

  return {
    messageId,
    contato,
    ehLid: dominio === "lid",
    ehGrupo: ehGrupoJid(remoteJid),
    propria: chave.fromMe === true,
    pushName: comoTexto(dados.pushName),
    telefoneAlternativo: extrairTelefoneAlternativo(dados, chave),
    texto,
    tipo,
    anuncio: extrairAnuncio(mensagem),
    mediaUrl: midia
      ? comoTexto(midia.url) ?? comoTexto(midia.directPath)
      : null,
    mimeType: midia ? comoTexto(midia.mimetype) ?? comoTexto(midia.mimeType) : null,
    durationSeconds,
    messageKey: { remoteJid, id: messageId, fromMe: chave.fromMe === true },
  }
}

function extrairTelefoneAlternativo(
  dados: Registro,
  chave: Registro
): string | null {
  const candidatos = [
    chave.remoteJidAlt,
    chave.senderPn,
    chave.participantPn,
    dados.remoteJidAlt,
    dados.senderPn,
    dados.participantPn,
  ]
  for (const bruto of candidatos) {
    if (typeof bruto !== "string" || bruto.includes("@lid")) continue
    const numero = bruto.split("@")[0]?.split(":")[0]?.replace(/\D/g, "") ?? ""
    if (numero.length >= 10 && numero.length <= 15) return numero
  }
  return null
}

function ehGrupoJid(remoteJid: string): boolean {
  return remoteJid.endsWith("@g.us")
}

/** Instância declarada no payload (quando presente). */
export function extrairInstancia(payload: unknown): string | null {
  const raiz = comoRegistro(payload)
  return raiz ? comoTexto(raiz.instance) : null
}

export type StatusEntrega =
  | "pending"
  | "sent"
  | "delivered"
  | "read"
  | "failed"

export interface AtualizacaoStatus {
  messageId: string
  status: StatusEntrega
  erro: string | null
}

function normalizarStatus(bruto: unknown): StatusEntrega | null {
  if (typeof bruto === "number") {
    if (bruto === 0) return "failed"
    if (bruto === 1) return "pending"
    if (bruto === 2) return "sent"
    if (bruto === 3) return "delivered"
    if (bruto === 4 || bruto === 5) return "read"
    return null
  }
  const valor = typeof bruto === "string" ? bruto.toUpperCase() : ""
  if (["PENDING", "PENDING_ACK"].includes(valor)) return "pending"
  if (["SERVER_ACK", "SENT"].includes(valor)) return "sent"
  if (["DELIVERY_ACK", "DELIVERED"].includes(valor)) return "delivered"
  if (["READ", "PLAYED", "VIEWED"].includes(valor)) return "read"
  if (["ERROR", "FAILED", "FAILURE"].includes(valor)) return "failed"
  return null
}

/**
 * Normaliza eventos de atualização de entrega da Evolution
 * (MESSAGES_UPDATE / messages.update), sem confundir com mensagens novas.
 */
export function extrairStatusMensagem(payload: unknown): AtualizacaoStatus | null {
  const raiz = comoRegistro(payload)
  if (!raiz) return null
  const evento = (comoTexto(raiz.event) ?? "").toLowerCase()
  if (!evento.includes("message") || !evento.includes("update")) return null

  const dados = comoRegistro(raiz.data) ?? raiz
  const chave = comoRegistro(dados.key)
  const messageId =
    comoTexto(chave?.id) ?? comoTexto(dados.keyId) ?? comoTexto(dados.messageId)
  if (!messageId) return null

  const status = normalizarStatus(dados.status)
  if (!status) return null
  const erroBruto = dados.error ?? dados.errorMessage ?? dados.message
  return {
    messageId,
    status,
    erro: status === "failed" ? comoTexto(erroBruto) : null,
  }
}
