import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import {
  extrairMensagemHistorico,
  listarChatsNormalizados,
  listarMensagensDoPayload,
} from "@/lib/whatsapp/history"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 60

const TOKEN = "diag-9f3c7a2e5b1d4c6f"

function mascararJid(valor: unknown): unknown {
  if (typeof valor !== "string") return valor
  const [numero, dominio] = valor.split("@")
  const digitos = (numero ?? "").split(":")[0]
  return {
    domain: dominio ?? null,
    len: digitos.length,
    prefix: digitos.slice(0, 3),
    suffix: digitos.slice(-2),
    hasDeviceSuffix: valor.includes(":"),
  }
}

function contarDominios(jids: string[]) {
  const contagem: Record<string, number> = {}
  for (const jid of jids) {
    const dominio = jid.split("@")[1] ?? "sem-dominio"
    contagem[dominio] = (contagem[dominio] ?? 0) + 1
  }
  return contagem
}

async function chamarEvolution(caminho: string, corpo: unknown) {
  const base = (process.env.EVOLUTION_URL || "").replace(/\/$/, "")
  if (!base) return { ok: false, status: 0, erro: "EVOLUTION_URL ausente", body: null }
  try {
    const resposta = await fetch(`${base}${caminho}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: process.env.EVOLUTION_API_KEY || "",
      },
      body: JSON.stringify(corpo ?? {}),
      signal: AbortSignal.timeout(20000),
    })
    const texto = await resposta.text()
    let body: unknown = null
    try {
      body = texto ? JSON.parse(texto) : null
    } catch {
      body = texto.slice(0, 300)
    }
    return {
      ok: resposta.ok,
      status: resposta.status,
      erro: resposta.ok
        ? null
        : (body as any)?.response?.message ||
          (body as any)?.message ||
          texto.slice(0, 300),
      body,
    }
  } catch (erro) {
    const causa = (erro as any)?.cause
    return {
      ok: false,
      status: 0,
      erro: erro instanceof Error ? erro.message : String(erro),
      causa: causa?.code || causa?.message || null,
      body: null,
    }
  }
}

function resumoForma(body: unknown): unknown {
  if (Array.isArray(body)) {
    const primeiro = body[0]
    return {
      tipo: "array",
      length: body.length,
      primeiroTipo: typeof primeiro,
      primeiroChaves:
        primeiro && typeof primeiro === "object" ? Object.keys(primeiro) : null,
    }
  }
  if (body && typeof body === "object") {
    return {
      tipo: "object",
      chaves: Object.keys(body),
      messagesTipo: typeof (body as any).messages,
      messagesChaves:
        (body as any).messages && typeof (body as any).messages === "object"
          ? Object.keys((body as any).messages)
          : null,
    }
  }
  return { tipo: typeof body }
}

export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("token") !== TOKEN) {
    return NextResponse.json({ erro: "not found" }, { status: 404 })
  }
  const admin = createAdminClient()
  if (!admin) return NextResponse.json({ erro: "sem service key" }, { status: 503 })

  const diagnostico: Record<string, any> = { evolution: {} }

  let urlEvo = ""
  try {
    const u = new URL(process.env.EVOLUTION_URL || "")
    urlEvo = `${u.protocol}//${u.hostname}:${u.port || "(default)"}`
  } catch {
    urlEvo = "URL inválida"
  }
  diagnostico.evolution = {
    urlResumo: urlEvo,
    temApiKey: Boolean(process.env.EVOLUTION_API_KEY),
  }

  const { data: instancias, error: erroInst } = await admin
    .from("whatsapp_instances")
    .select("id, workspace_id, instancia, ativo, connection_status, history_synced_at")
  diagnostico.instancias = erroInst ? { erro: erroInst.message } : instancias

  // Checa migration de histórico
  const { error: erroImportada } = await admin
    .from("conversation_messages")
    .select("id")
    .eq("importada", true)
    .limit(1)
  diagnostico.colunaImportada =
    erroImportada?.message ?? "ok (ou sem linhas)"

  const { count: totalConversas } = await admin
    .from("conversations")
    .select("id", { count: "exact", head: true })
  const { count: totalMensagens } = await admin
    .from("conversation_messages")
    .select("id", { count: "exact", head: true })
  diagnostico.banco = { totalConversas, totalMensagens }

  const caso = instancias?.[0]
  if (!caso) {
    return NextResponse.json({ ...diagnostico, erro: "sem instância" })
  }
  const enc = encodeURIComponent(caso.instancia)

  const chats = await chamarEvolution(`/chat/findChats/${enc}`, { where: {} })
  const chatsNorm = chats.ok ? listarChatsNormalizados(chats.body) : []
  const contatos = await chamarEvolution(`/chat/findContacts/${enc}`, { where: {} })
  const contatosNorm = contatos.ok ? listarChatsNormalizados(contatos.body) : []
  const recentes = await chamarEvolution(`/chat/findMessages/${enc}`, {
    page: 1,
    offset: 50,
    limit: 50,
  })
  const recentesRegistros = recentes.ok ? listarMensagensDoPayload(recentes.body) : []
  const recentesNorm = recentesRegistros
    .map((registro) => extrairMensagemHistorico(registro))
    .filter((m): m is NonNullable<typeof m> => Boolean(m))

  diagnostico.evolution.chats = {
    ok: chats.ok,
    status: chats.status,
    erro: chats.erro,
    forma: resumoForma(chats.body),
    normalizados: chatsNorm.length,
    dominios: contarDominios(chatsNorm.map((c) => c.remoteJid)),
    amostra: chatsNorm.slice(0, 5).map((c) => ({
      jid: mascararJid(c.remoteJid),
      pushName: Boolean(c.pushName),
    })),
  }
  diagnostico.evolution.contatos = {
    ok: contatos.ok,
    status: contatos.status,
    erro: contatos.erro,
    forma: resumoForma(contatos.body),
    normalizados: contatosNorm.length,
    dominios: contarDominios(contatosNorm.map((c) => c.remoteJid)),
    amostra: contatosNorm.slice(0, 5).map((c) => ({
      jid: mascararJid(c.remoteJid),
      pushName: Boolean(c.pushName),
    })),
  }
  diagnostico.evolution.mensagensRecentes = {
    ok: recentes.ok,
    status: recentes.status,
    erro: recentes.erro,
    forma: resumoForma(recentes.body),
    registros: recentesRegistros.length,
    normalizados: recentesNorm.length,
    dominiosRemote: contarDominios(
      recentesNorm.map((m) => m.remoteJid).filter(Boolean)
    ),
    comTelefone: recentesNorm.filter((m) => !m.ehLid).length,
    comLid: recentesNorm.filter((m) => m.ehLid).length,
    amostraChaves:
      recentesRegistros[0] && typeof recentesRegistros[0] === "object"
        ? Object.keys((recentesRegistros[0] as any).key || {})
        : null,
    amostra: recentesNorm.slice(0, 5).map((m) => ({
      remoteJid: mascararJid(m.remoteJid),
      remoteJidAlt: m.remoteJidAlt ? mascararJid(m.remoteJidAlt) : null,
      contato: mascararJid(`${m.contato}@x`),
      ehLid: m.ehLid,
      tipo: m.tipo,
      propria: m.propria,
      pushName: Boolean(m.pushName),
    })),
  }

  if (chatsNorm[0]) {
    const alvo = chatsNorm[0].remoteJid
    const mensagensChat = await chamarEvolution(`/chat/findMessages/${enc}`, {
      where: { key: { remoteJid: alvo, remoteJidAlt: alvo } },
      page: 1,
      offset: 20,
      limit: 20,
    })
    const regs = mensagensChat.ok
      ? listarMensagensDoPayload(mensagensChat.body)
      : []
    const norm = regs
      .map((registro) => extrairMensagemHistorico(registro, alvo))
      .filter((m): m is NonNullable<typeof m> => Boolean(m))
    diagnostico.evolution.mensagensPrimeiroChat = {
      alvo: mascararJid(alvo),
      ok: mensagensChat.ok,
      status: mensagensChat.status,
      erro: mensagensChat.erro,
      forma: resumoForma(mensagensChat.body),
      registros: regs.length,
      normalizados: norm.length,
      aceitosPeloFiltro: norm.filter(
        (m) => m.remoteJid === alvo || m.remoteJidAlt === alvo
      ).length,
    }
  }

  return NextResponse.json(diagnostico)
}
