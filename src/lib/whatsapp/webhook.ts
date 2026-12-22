// Parser puro do payload do webhook da Evolution (evento MESSAGES_UPSERT).
// Sem imports de framework/banco para poder ser testado isoladamente.

export interface AnuncioReferral {
  titulo: string | null
  descricao: string | null
  id: string | null
}

export interface MensagemRecebida {
  messageId: string
  /** Dígitos do remetente (telefone ou id @lid) */
  contato: string
  ehLid: boolean
  ehGrupo: boolean
  propria: boolean
  pushName: string | null
  texto: string | null
  tipo: "texto" | "audio" | "imagem" | "arquivo" | "sistema"
  /** Preenchido quando a mensagem veio de clique em anúncio (externalAdReply) */
  anuncio: AnuncioReferral | null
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
  }
}

function extrairTextoETipo(mensagem: Registro): {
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

  return {
    messageId,
    contato,
    ehLid: dominio === "lid",
    ehGrupo: ehGrupoJid(remoteJid),
    propria: chave.fromMe === true,
    pushName: comoTexto(dados.pushName),
    texto,
    tipo,
    anuncio: extrairAnuncio(mensagem),
  }
}

function ehGrupoJid(remoteJid: string): boolean {
  return remoteJid.endsWith("@g.us")
}

/** Instância declarada no payload (quando presente). */
export function extrairInstancia(payload: unknown): string | null {
  const raiz = comoRegistro(payload)
  return raiz ? comoTexto(raiz.instance) : null
}
