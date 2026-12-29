import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/supabase/database.types"
import {
  buscarChatsEvolution,
  buscarMensagensEvolution,
  buscarMensagensRecentesEvolution,
  resolverTelefoneLidEvolution,
} from "@/lib/whatsapp/evolution"
import {
  extrairMensagemHistorico,
  listarChatsDeMensagens,
  listarChatsNormalizados,
  listarMensagensDoPayload,
  paginasDoPayload,
  type ChatHistorico,
  type MensagemHistorico,
} from "@/lib/whatsapp/history"

export const LIMITE_CHATS_PADRAO = 50
export const LIMITE_CHATS_MAX = 500
export const LIMITE_MENSAGENS_PADRAO = 2000
export const LIMITE_MENSAGENS_MAX = 10000
export const PAGINA_CHATS_MAX = 10000

const TAMANHO_PAGINA = 100
const TAMANHO_LOTE_INSERT = 100
const CONCORRENCIA_CHATS = 4
const MAX_PAGINAS_POR_CHAT = 200

export interface ResumoSincronizacao {
  chatsEncontrados: number
  chatsProcessados: number
  paginaChats: number
  temMaisChats: boolean
  conversasCriadas: number
  mensagensImportadas: number
  mensagensIgnoradas: number
  chatsIgnorados: number
  truncado: boolean
  erros: string[]
}

interface ConversaEncontrada {
  id: string
  lead_id: string | null
}

interface DependenciasSync {
  supabase: SupabaseClient<Database>
  workspaceId: string
  instancia: string
}

function mensagemErro(erro: unknown, padrao: string): string {
  if (erro instanceof Error && erro.message) return erro.message
  if (
    erro &&
    typeof erro === "object" &&
    "message" in erro &&
    typeof (erro as { message?: unknown }).message === "string"
  ) {
    return (erro as { message: string }).message
  }
  return padrao
}

async function acharConversa(
  deps: DependenciasSync,
  contato: string,
  ehLid: boolean
): Promise<ConversaEncontrada | null> {
  const { supabase, workspaceId, instancia } = deps
  const { data: exata } = await supabase
    .from("conversations")
    .select("id, lead_id")
    .eq("workspace_id", workspaceId)
    .eq("canal", "whatsapp")
    .eq("contato", contato)
    .eq("instancia", instancia)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (exata) return exata

  if (contato.length >= 10 && !ehLid) {
    const { data: porSufixo } = await supabase
      .from("conversations")
      .select("id, lead_id")
      .eq("workspace_id", workspaceId)
      .eq("canal", "whatsapp")
      .eq("instancia", instancia)
      .ilike("contato", `%${contato.slice(-10)}`)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle()
    if (porSufixo) return porSufixo
  }
  return null
}

async function telefoneDeLeadLid(
  deps: DependenciasSync,
  lid: string
): Promise<string | null> {
  const { supabase, workspaceId } = deps
  const { data } = await supabase
    .from("leads")
    .select("phone, contact_phone")
    .eq("workspace_id", workspaceId)
    .eq("whatsapp_lid", lid)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle()
  if (!data) return null
  for (const bruto of [data.phone, data.contact_phone]) {
    const digitos = String(bruto || "").replace(/\D/g, "")
    if (digitos.length >= 10 && digitos.length <= 15 && digitos !== lid) {
      return digitos
    }
  }
  return null
}

/**
 * Remove conversa criada por importação anterior de chat @lid que não tem
 * lead vinculado nem mensagens recebidas ao vivo (importada = false).
 */
async function removerConversaImportadaLid(
  deps: DependenciasSync,
  lid: string
): Promise<void> {
  const { supabase, workspaceId, instancia } = deps
  const { data: conversa } = await supabase
    .from("conversations")
    .select("id, lead_id")
    .eq("workspace_id", workspaceId)
    .eq("canal", "whatsapp")
    .eq("contato", lid)
    .eq("instancia", instancia)
    .maybeSingle()
  if (!conversa || conversa.lead_id) return
  const { count, error } = await supabase
    .from("conversation_messages")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("conversation_id", conversa.id)
    .eq("importada", false)
  if (error || (count ?? 0) > 0) return
  await supabase
    .from("conversations")
    .delete()
    .eq("workspace_id", workspaceId)
    .eq("id", conversa.id)
}

async function acharLead(
  deps: DependenciasSync,
  contato: string,
  ehLid: boolean,
  telefoneAlternativo: string | null
): Promise<string | null> {
  const { supabase, workspaceId } = deps
  const telefoneBusca = ehLid ? telefoneAlternativo : contato
  if (telefoneBusca) {
    const ultimosDigitos = telefoneBusca.replace(/\D/g, "").slice(-10)
    if (ultimosDigitos.length >= 10) {
      const { data } = await supabase
        .from("leads")
        .select("id")
        .eq("workspace_id", workspaceId)
        .eq("phone_last10", ultimosDigitos)
        .order("created_at", { ascending: true })
        .limit(1)
      if (data?.[0]?.id) return data[0].id
    }
  }
  if (ehLid) {
    const { data } = await supabase
      .from("leads")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("whatsapp_lid", contato)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle()
    if (data?.id) return data.id
  }
  return null
}

async function coletarMensagensDoChat(
  instancia: string,
  remoteJid: string,
  limiteMensagens: number
): Promise<{ mensagens: MensagemHistorico[]; truncado: boolean }> {
  const mensagens: MensagemHistorico[] = []
  const vistos = new Set<string>()
  let pagina = 1
  let totalPaginas: number | null = null
  let truncado = false

  while (pagina <= MAX_PAGINAS_POR_CHAT) {
    const payload = await buscarMensagensEvolution(
      instancia,
      remoteJid,
      pagina,
      TAMANHO_PAGINA
    )
    const registros = listarMensagensDoPayload(payload)
    if (!registros.length) break
    if (totalPaginas === null) totalPaginas = paginasDoPayload(payload)

    let novos = 0
    for (const registro of registros) {
      const msg = extrairMensagemHistorico(registro, remoteJid)
      if (!msg) continue
      // A Evolution pode ignorar o filtro `where` em algumas versões:
      // nunca importa mensagens de outra conversa neste chat. Aceita a
      // mensagem quando o chat aparece como JID principal ou alternativo
      // (ex.: chat @lid com mensagem gravada em @s.whatsapp.net + remoteJidAlt).
      if (msg.remoteJid !== remoteJid && msg.remoteJidAlt !== remoteJid) continue
      if (vistos.has(msg.messageId)) continue
      if (mensagens.length >= limiteMensagens) {
        truncado = true
        break
      }
      vistos.add(msg.messageId)
      mensagens.push(msg)
      novos++
    }

    if (truncado) break
    if (novos === 0) break
    if (totalPaginas !== null && pagina >= totalPaginas) break
    if (totalPaginas === null && registros.length < TAMANHO_PAGINA) break
    pagina++
  }

  if (pagina > MAX_PAGINAS_POR_CHAT) truncado = true
  return { mensagens, truncado }
}

async function criarLeadLid(
  deps: DependenciasSync,
  lid: string,
  pushName: string | null
): Promise<string | null> {
  const { supabase, workspaceId } = deps
  const { data: workspace } = await supabase
    .from("workspaces")
    .select("owner_id")
    .eq("id", workspaceId)
    .maybeSingle()
  if (!workspace?.owner_id) return null
  const { data: criado, error } = await supabase
    .from("leads")
    .insert({
      user_id: workspace.owner_id,
      workspace_id: workspaceId,
      name: pushName?.trim() || "Contato WhatsApp",
      email: `${lid}@whatsapp.local`,
      phone: "",
      company: "",
      role: "",
      whatsapp_lid: lid,
      contact_confirmed: false,
      source: "WhatsApp",
      status: "new",
      observacao: `Contato WhatsApp @lid importado do histórico (${lid}). Telefone pendente de confirmação.`,
    })
    .select("id")
    .single()
  if (error || !criado) return null
  return criado.id
}

async function garantirConversa(
  deps: DependenciasSync,
  contato: string,
  ehLid: boolean,
  telefoneAlternativo: string | null,
  mensagens: MensagemHistorico[],
  pushName: string | null
): Promise<{ conversa: ConversaEncontrada; criada: boolean }> {
  const { supabase, workspaceId, instancia } = deps
  const existente = await acharConversa(deps, contato, ehLid)
  let leadId = await acharLead(deps, contato, ehLid, telefoneAlternativo)
  if (ehLid && !leadId) {
    leadId = await criarLeadLid(deps, contato, pushName)
  }

  if (existente) {
    if (leadId && !existente.lead_id) {
      await supabase
        .from("conversations")
        .update({ lead_id: leadId })
        .eq("id", existente.id)
        .eq("workspace_id", workspaceId)
      return { conversa: { ...existente, lead_id: leadId }, criada: false }
    }
    return { conversa: existente, criada: false }
  }

  const maisAntiga = mensagens.reduce((menor, msg) => {
    return new Date(msg.timestamp).getTime() < new Date(menor).getTime()
      ? msg.timestamp
      : menor
  }, mensagens[0].timestamp)
  const maisRecente = mensagens.reduce((maior, msg) => {
    return new Date(msg.timestamp).getTime() > new Date(maior).getTime()
      ? msg.timestamp
      : maior
  }, mensagens[0].timestamp)

  const { data: criada, error } = await supabase
    .from("conversations")
    .insert({
      workspace_id: workspaceId,
      lead_id: leadId,
      canal: "whatsapp",
      contato,
      instancia,
      status: "aberta",
      responsavel: "ai",
      created_at: maisAntiga,
      updated_at: maisRecente,
    })
    .select("id, lead_id")
    .single()

  if (!error && criada) return { conversa: criada, criada: true }

  // Corrida com o webhook ou criação simultânea: procura novamente.
  const novamente = await acharConversa(deps, contato, ehLid)
  if (novamente) return { conversa: novamente, criada: false }
  throw new Error(mensagemErro(error, "Falha ao criar a conversa."))
}

function digitosLidDeJid(jid: string | null | undefined): string | null {
  if (!jid || !jid.toLowerCase().endsWith("@lid")) return null
  const digitos = jid.split("@")[0].split(":")[0].replace(/\D/g, "")
  return digitos || null
}

async function sincronizarChat(
  deps: DependenciasSync,
  remoteJid: string,
  limiteMensagens: number,
  pushNameChat: string | null
): Promise<{
  criada: boolean
  importadas: number
  ignoradas: number
  truncado: boolean
  ignorado: boolean
}> {
  const { supabase, workspaceId, instancia } = deps
  const { mensagens, truncado } = await coletarMensagensDoChat(
    instancia,
    remoteJid,
    limiteMensagens
  )
  if (!mensagens.length) {
    const lid = digitosLidDeJid(remoteJid)
    if (lid) await removerConversaImportadaLid(deps, lid)
    return {
      criada: false,
      importadas: 0,
      ignoradas: 0,
      truncado,
      ignorado: false,
    }
  }

  const primeira = mensagens[0]
  const lids = new Set<string>()
  const lidDoChat = digitosLidDeJid(remoteJid)
  if (lidDoChat) lids.add(lidDoChat)
  for (const msg of mensagens) {
    if (msg.ehLid) lids.add(msg.contato)
    const lidAlt = digitosLidDeJid(msg.remoteJidAlt)
    if (lidAlt) lids.add(lidAlt)
  }

  // Se alguma mensagem já está gravada com o JID de telefone real, a conversa
  // é do telefone; mensagens antigas do mesmo chat guardadas só com @lid são
  // agrupadas nela.
  const mensagemComTelefone = mensagens.find(
    (msg) => !msg.ehLid && msg.contato.length >= 10 && msg.contato.length <= 15
  )
  let contato = mensagemComTelefone?.contato ?? primeira.contato
  let ehLid = !mensagemComTelefone && primeira.ehLid
  let telefoneAlternativo =
    mensagemComTelefone?.contato ??
    mensagens.find((msg) => msg.telefoneAlternativo)?.telefoneAlternativo ??
    null

  if (ehLid && !telefoneAlternativo) {
    const lidJid = lidDoChat
      ? remoteJid
      : lids.size
        ? `${[...lids][0]}@lid`
        : null
    telefoneAlternativo =
      (lidJid ? await resolverTelefoneLidEvolution(instancia, lidJid) : null) ??
      (await telefoneDeLeadLid(deps, contato))
  }
  if (ehLid && telefoneAlternativo) {
    contato = telefoneAlternativo
    ehLid = false
  }

  if (!ehLid) {
    // Se o número real foi resolvido, remove conversas antigas criadas com o
    // LID como contato para não duplicar.
    for (const lid of lids) {
      await removerConversaImportadaLid(deps, lid)
    }
  }

  const nomeValido = (valor: string | null | undefined): string | null => {
    if (!valor) return null
    const texto = valor.trim()
    if (!texto || /^voc[eê]$/i.test(texto) || /^\d{8,}$/.test(texto) || texto.includes("@")) {
      return null
    }
    return texto
  }
  const pushName =
    nomeValido(pushNameChat) ??
    nomeValido(
      mensagens.find((msg) => !msg.propria && msg.pushName)?.pushName
    ) ??
    nomeValido(mensagens.find((msg) => msg.pushName)?.pushName)
  const { conversa, criada } = await garantirConversa(
    deps,
    contato,
    ehLid,
    telefoneAlternativo,
    mensagens,
    pushName
  )

  let importadas = 0
  let ignoradas = 0
  for (let i = 0; i < mensagens.length; i += TAMANHO_LOTE_INSERT) {
    const lote = mensagens.slice(i, i + TAMANHO_LOTE_INSERT).map((msg) => ({
      workspace_id: workspaceId,
      conversation_id: conversa.id,
      message_id: msg.messageId,
      direcao: msg.propria ? ("saida" as const) : ("entrada" as const),
      tipo: msg.tipo,
      conteudo: msg.texto,
      midia_url: null,
      audio_duration_s: msg.durationSeconds,
      transcription_status: "nao_aplicavel" as const,
      transcription_confidence: null,
      delivery_status: msg.deliveryStatus,
      delivery_error: null,
      importada: true,
      created_at: msg.timestamp,
      updated_at: msg.timestamp,
    }))

    const { data, error } = await supabase
      .from("conversation_messages")
      .upsert(lote, {
        onConflict: "workspace_id,message_id",
        ignoreDuplicates: true,
      })
      .select("id")
    if (error) {
      throw new Error(`Falha ao importar mensagens: ${error.message}`)
    }
    const inseridas = data?.length ?? 0
    importadas += inseridas
    ignoradas += lote.length - inseridas
  }

  return { criada, importadas, ignoradas, truncado, ignorado: false }
}

/**
 * Importa conversas e mensagens já existentes na instância da Evolution.
 * Idempotente: mensagens já gravadas (mesmo message_id) são ignoradas.
 * Tudo é marcado com `importada = true`, então não dispara IA, follow-up,
 * handoff/opt-out nem eventos de lead.
 */
export async function sincronizarHistoricoWhatsApp(params: {
  supabase: SupabaseClient<Database>
  workspaceId: string
  instancia: string
  limiteChats?: number
  limiteMensagensPorChat?: number
  paginaChats?: number
}): Promise<ResumoSincronizacao> {
  const limiteChats = Math.min(
    LIMITE_CHATS_MAX,
    Math.max(1, Math.floor(params.limiteChats ?? LIMITE_CHATS_PADRAO))
  )
  const limiteMensagens = Math.min(
    LIMITE_MENSAGENS_MAX,
    Math.max(1, Math.floor(params.limiteMensagensPorChat ?? LIMITE_MENSAGENS_PADRAO))
  )
  const paginaChats = Math.min(
    PAGINA_CHATS_MAX,
    Math.max(0, Math.floor(params.paginaChats ?? 0))
  )
  const deps: DependenciasSync = {
    supabase: params.supabase,
    workspaceId: params.workspaceId,
    instancia: params.instancia,
  }

  const { payload } = await buscarChatsEvolution(params.instancia)
  let todosChats = listarChatsNormalizados(payload)

  // Complementa a lista com chats derivados das mensagens recentes: algumas
  // instâncias só indexam a conversa depois da primeira mensagem/histórico.
  const recentes = await buscarMensagensRecentesEvolution(params.instancia, 200)
  if (recentes) {
    const vistos = new Set(todosChats.map((chat) => chat.remoteJid))
    const derivados: ChatHistorico[] = []
    for (const chat of listarChatsDeMensagens(recentes)) {
      if (vistos.has(chat.remoteJid)) continue
      vistos.add(chat.remoteJid)
      derivados.push(chat)
    }
    todosChats = [...todosChats, ...derivados]
  }

  const inicio = paginaChats * limiteChats
  const chats = todosChats.slice(inicio, inicio + limiteChats)
  const temMaisChats = inicio + chats.length < todosChats.length

  const resumo: ResumoSincronizacao = {
    chatsEncontrados: todosChats.length,
    chatsProcessados: 0,
    paginaChats,
    temMaisChats,
    conversasCriadas: 0,
    mensagensImportadas: 0,
    mensagensIgnoradas: 0,
    chatsIgnorados: 0,
    truncado: false,
    erros: [],
  }

  let indice = 0
  async function trabalhador() {
    while (true) {
      const atual = indice++
      if (atual >= chats.length) return
      const chat = chats[atual]
      try {
        const resultado = await sincronizarChat(
          deps,
          chat.remoteJid,
          limiteMensagens,
          chat.pushName
        )
        resumo.chatsProcessados++
        if (resultado.ignorado) resumo.chatsIgnorados++
        if (resultado.criada) resumo.conversasCriadas++
        resumo.mensagensImportadas += resultado.importadas
        resumo.mensagensIgnoradas += resultado.ignoradas
        if (resultado.truncado) resumo.truncado = true
      } catch (erro) {
        resumo.erros.push(
          `${chat.remoteJid}: ${mensagemErro(erro, "falha ao sincronizar chat").slice(0, 300)}`
        )
      }
    }
  }

  const totalTrabalhadores = Math.min(CONCORRENCIA_CHATS, chats.length)
  await Promise.all(
    Array.from({ length: totalTrabalhadores }, () => trabalhador())
  )

  return resumo
}
