// Normalização pura das respostas de histórico da Evolution API
// (/chat/findChats, /chat/findContacts e /chat/findMessages).

import { extrairTextoETipo } from "./webhook"

type Registro = Record<string, unknown>

export type TipoMensagemHistorico =
  | "texto"
  | "audio"
  | "imagem"
  | "arquivo"
  | "sistema"

export interface MensagemHistorico {
  messageId: string
  remoteJid: string
  remoteJidAlt: string | null
  contato: string
  ehLid: boolean
  ehGrupo: boolean
  propria: boolean
  pushName: string | null
  telefoneAlternativo: string | null
  texto: string | null
  tipo: TipoMensagemHistorico
  timestamp: string
  deliveryStatus: "pending" | "sent" | "delivered" | "read" | "failed"
  durationSeconds: number | null
}

export interface ChatHistorico {
  remoteJid: string
  pushName: string | null
  ultimaAtividade: number
}

function comoRegistro(valor: unknown): Registro | null {
  return typeof valor === "object" && valor !== null
    ? (valor as Registro)
    : null
}

function comoTexto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() !== "" ? valor : null
}

function primeiraLista(valor: unknown, profundidade = 0): unknown[] {
  if (profundidade > 4) return []
  if (Array.isArray(valor)) return valor
  const registro = comoRegistro(valor)
  if (!registro) return []

  const chaves = [
    "chats",
    "messages",
    "records",
    "contacts",
    "data",
    "response",
    "items",
  ]
  for (const chave of chaves) {
    if (!(chave in registro)) continue
    const encontrada = primeiraLista(registro[chave], profundidade + 1)
    if (encontrada.length > 0) return encontrada
  }
  return []
}

export function listarMensagensDoPayload(payload: unknown): unknown[] {
  return primeiraLista(payload)
}

export function paginasDoPayload(payload: unknown): number | null {
  const raiz = comoRegistro(payload)
  if (!raiz) return null
  const interno = comoRegistro(raiz.messages) ?? comoRegistro(raiz.data)
  const bruto =
    raiz.pages ??
    raiz.totalPages ??
    raiz.total_pages ??
    interno?.pages ??
    interno?.totalPages ??
    null
  const numero = typeof bruto === "number" ? bruto : Number(bruto)
  return Number.isFinite(numero) && numero > 0 ? numero : null
}

export function listarChatsDoPayload(payload: unknown): unknown[] {
  return primeiraLista(payload)
}

function jidValido(valor: unknown): string | null {
  const texto = comoTexto(valor)
  if (!texto || !texto.includes("@")) return null
  const [numero, dominioBruto] = texto.split("@")
  const dominio = dominioBruto?.toLowerCase() ?? ""
  if (
    dominio === "s.whatsapp.net" ||
    dominio === "lid" ||
    dominio === "c.us" ||
    dominio === "g.us" ||
    dominio === "broadcast" ||
    dominio === "newsletter"
  ) {
    // Remove sufixo de dispositivo (ex.: 5511...:2@s.whatsapp.net).
    return `${numero.split(":")[0]}@${dominio}`
  }
  return null
}

export function jidIgnorado(jid: string): boolean {
  const normalizado = jid.toLowerCase()
  return (
    normalizado.endsWith("@g.us") ||
    normalizado.endsWith("@broadcast") ||
    normalizado.endsWith("@newsletter") ||
    normalizado === "status@broadcast"
  )
}

function timestampNumerico(valor: unknown): number | null {
  if (typeof valor === "number" && Number.isFinite(valor)) return valor
  if (typeof valor === "string" && valor.trim()) {
    const numero = Number(valor)
    if (Number.isFinite(numero)) return numero
    const data = new Date(valor)
    return Number.isNaN(data.getTime()) ? null : data.getTime()
  }
  const registro = comoRegistro(valor)
  if (registro) {
    const low = Number(registro.low)
    const high = Number(registro.high)
    if (Number.isFinite(low) && Number.isFinite(high)) {
      return (high >>> 0) * 2 ** 32 + (low >>> 0)
    }
    if (typeof registro.seconds === "number") return registro.seconds
  }
  return null
}

function isoDoTimestamp(valor: unknown, padrao?: string): string {
  const numero = timestampNumerico(valor)
  if (numero !== null) {
    const ms = numero < 1e12 ? numero * 1000 : numero
    const data = new Date(ms)
    if (!Number.isNaN(data.getTime())) return data.toISOString()
  }
  if (padrao) {
    const data = new Date(padrao)
    if (!Number.isNaN(data.getTime())) return data.toISOString()
  }
  return new Date().toISOString()
}

export function jidDoChat(chat: unknown): string | null {
  const registro = comoRegistro(chat)
  if (!registro) return null
  const chave = comoRegistro(registro.key)
  const ultima = comoRegistro(registro.lastMessage)
  const ultimaChave = comoRegistro(ultima?.key)
  const contato = comoRegistro(registro.contact)
  const candidatos = [
    registro.remoteJid,
    registro.id,
    registro.jid,
    chave?.remoteJid,
    ultimaChave?.remoteJid,
    contato?.id,
    registro.remoteJidAlt,
  ]
  for (const candidato of candidatos) {
    const jid = jidValido(candidato)
    if (jid) return jid
  }
  return null
}

export function listarChatsNormalizados(payload: unknown): ChatHistorico[] {
  const vistos = new Set<string>()
  const chats: ChatHistorico[] = []
  for (const bruto of listarChatsDoPayload(payload)) {
    const registro = comoRegistro(bruto)
    if (!registro) continue
    const remoteJid = jidDoChat(bruto)
    if (!remoteJid || jidIgnorado(remoteJid) || vistos.has(remoteJid)) continue
    vistos.add(remoteJid)
    const ultima = comoRegistro(registro.lastMessage)
    const ultimaAtividade =
      timestampNumerico(registro.updatedAt ?? registro.updated_at) ??
      timestampNumerico(ultima?.messageTimestamp) ??
      timestampNumerico(registro.messageTimestamp) ??
      0
    chats.push({
      remoteJid,
      pushName:
        comoTexto(registro.pushName) ??
        comoTexto(registro.name) ??
        comoTexto(registro.subject) ??
        comoTexto(ultima?.pushName) ??
        null,
      ultimaAtividade,
    })
  }
  return chats.sort((a, b) => b.ultimaAtividade - a.ultimaAtividade)
}

/**
 * Deriva chats a partir de uma lista de mensagens recentes, útil quando a
 * listagem de chats da instância está incompleta (cache/histórico recém-chegado).
 */
export function listarChatsDeMensagens(payload: unknown): ChatHistorico[] {
  const vistos = new Set<string>()
  const chats: ChatHistorico[] = []
  const adicionar = (jid: string | null, pushName: string | null) => {
    if (!jid || jidIgnorado(jid) || vistos.has(jid)) return
    vistos.add(jid)
    chats.push({ remoteJid: jid, pushName, ultimaAtividade: 0 })
  }
  for (const bruto of listarMensagensDoPayload(payload)) {
    const msg = extrairMensagemHistorico(bruto)
    if (!msg || msg.ehGrupo) continue
    adicionar(msg.remoteJid, msg.pushName)
    adicionar(msg.remoteJidAlt, msg.pushName)
    if (!msg.ehLid) adicionar(`${msg.contato}@s.whatsapp.net`, msg.pushName)
  }
  return chats
}

function desembrulharMensagem(mensagem: Registro): Registro {
  let atual = mensagem
  for (let i = 0; i < 4; i++) {
    const interno =
      comoRegistro(comoRegistro(atual.ephemeralMessage)?.message) ??
      comoRegistro(comoRegistro(atual.viewOnceMessage)?.message) ??
      comoRegistro(comoRegistro(atual.viewOnceMessageV2)?.message) ??
      comoRegistro(comoRegistro(atual.documentWithCaptionMessage)?.message)
    if (!interno) break
    atual = interno
  }
  return atual
}

function normalizarStatus(
  valor: unknown
): "pending" | "sent" | "delivered" | "read" | "failed" | null {
  if (typeof valor === "number") {
    if (valor === 0) return "failed"
    if (valor === 1) return "pending"
    if (valor === 2) return "sent"
    if (valor === 3) return "delivered"
    if (valor === 4 || valor === 5) return "read"
    return null
  }
  if (typeof valor !== "string") return null
  const texto = valor.toUpperCase()
  if (["PENDING", "PENDING_ACK"].includes(texto)) return "pending"
  if (["SERVER_ACK", "SENT"].includes(texto)) return "sent"
  if (["DELIVERY_ACK", "DELIVERED"].includes(texto)) return "delivered"
  if (["READ", "PLAYED", "VIEWED"].includes(texto)) return "read"
  if (["ERROR", "FAILED", "FAILURE"].includes(texto)) return "failed"
  return null
}

function digitosTelefone(valor: string): string | null {
  const numero = valor.split("@")[0]?.split(":")[0]?.replace(/\D/g, "") ?? ""
  if (numero.length < 10 || numero.length > 15) return null
  if (valor.includes("@lid")) return null
  return numero
}

function extrairTelefoneDosCampos(
  registro: Registro,
  chave: Registro
): string | null {
  const candidatos = [
    chave.remoteJidAlt,
    chave.remoteJid,
    registro.remoteJidAlt,
    registro.remoteJid,
    chave.participantAlt,
    chave.participantPn,
    chave.participant,
    chave.senderPn,
    registro.participantAlt,
    registro.participantPn,
    registro.participant,
    registro.senderPn,
  ]
  // 1) Prioriza JIDs tradicionais de usuário (@s.whatsapp.net / @c.us).
  for (const bruto of candidatos) {
    if (typeof bruto !== "string") continue
    const jid = jidValido(bruto)
    if (!jid) continue
    if (jid.endsWith("@s.whatsapp.net") || jid.endsWith("@c.us")) {
      const digitos = digitosTelefone(jid)
      if (digitos) return digitos
    }
  }
  // 2) Campos PN podem vir só com dígitos em alguns payloads.
  for (const bruto of candidatos) {
    if (typeof bruto !== "string" || bruto.includes("@")) continue
    const digitos = digitosTelefone(bruto)
    if (digitos) return digitos
  }
  return null
}

export function extrairMensagemHistorico(
  registroBruto: unknown,
  jidPadrao?: string
): MensagemHistorico | null {
  const raiz = comoRegistro(registroBruto)
  if (!raiz) return null
  const interno = comoRegistro(raiz.data)
  const base = interno && (interno.key || interno.message) ? interno : raiz
  const chave = comoRegistro(base.key)
  const mensagemBruta = comoRegistro(base.message)
  if (!chave || !mensagemBruta) return null

  const messageId = comoTexto(chave.id) ?? comoTexto(base.id)
  const remoteJid =
    jidValido(chave.remoteJid) ??
    jidValido(base.remoteJid) ??
    jidValido(jidPadrao)
  if (!messageId || !remoteJid) return null

  const [numero, dominio] = remoteJid.split("@")
  const contatoBruto = (numero ?? "").split(":")[0].replace(/\D/g, "")
  if (!contatoBruto) return null
  const telefoneNormalizado = extrairTelefoneDosCampos(base, chave)
  const contato = telefoneNormalizado ?? contatoBruto
  const ehLid = !telefoneNormalizado && dominio?.toLowerCase() === "lid"

  const mensagem = desembrulharMensagem(mensagemBruta)
  const { texto, tipo } = extrairTextoETipo(mensagem)
  if (tipo === "sistema") return null

  const audio = comoRegistro(mensagem.audioMessage)
  const segundosBrutos = audio?.seconds
  const durationSeconds =
    typeof segundosBrutos === "number" && segundosBrutos > 0
      ? Math.round(segundosBrutos)
      : null
  const propria = chave.fromMe === true
  const messageUpdates = Array.isArray(base.MessageUpdate)
    ? base.MessageUpdate
    : Array.isArray(raiz.MessageUpdate)
      ? raiz.MessageUpdate
      : []
  const statusBruto =
    base.status ??
    raiz.status ??
    comoRegistro(messageUpdates[0])?.status ??
    null
  const statusNormalizado = normalizarStatus(statusBruto)

  const remoteJidAlt =
    jidValido(chave.remoteJidAlt) ?? jidValido(base.remoteJidAlt) ?? null

  return {
    messageId,
    remoteJid,
    remoteJidAlt,
    contato,
    ehLid,
    ehGrupo: remoteJid.toLowerCase().endsWith("@g.us"),
    propria,
    pushName: comoTexto(base.pushName) ?? comoTexto(raiz.pushName),
    telefoneAlternativo: telefoneNormalizado,
    texto,
    tipo,
    timestamp: isoDoTimestamp(
      base.messageTimestamp ?? raiz.messageTimestamp,
      comoTexto(base.createdAt) ?? undefined
    ),
    deliveryStatus: propria
      ? statusNormalizado ?? "delivered"
      : "delivered",
    durationSeconds,
  }
}
