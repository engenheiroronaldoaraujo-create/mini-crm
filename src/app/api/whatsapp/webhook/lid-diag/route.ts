import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 60

const TOKEN = "diag-lid-4b7e2f91c3"

function mascarar(valor: unknown): unknown {
  if (typeof valor !== "string") return valor
  if (!valor.includes("@")) {
    const d = valor.replace(/\D/g, "")
    return d.length >= 8 ? `${d.slice(0, 3)}***${d.slice(-2)}` : valor
  }
  const [numero, dominio] = valor.split("@")
  const d = (numero ?? "").split(":")[0]
  return `${d.slice(0, 3)}***${d.slice(-2)}@${dominio}`
}

function dominios(itens: string[]) {
  const mapa: Record<string, number> = {}
  for (const jid of itens) {
    const d = jid.split("@")[1] ?? "sem-dominio"
    mapa[d] = (mapa[d] ?? 0) + 1
  }
  return mapa
}

async function evo(caminho: string, corpo: unknown) {
  const base = (process.env.EVOLUTION_URL || "").replace(/\/$/, "")
  try {
    const r = await fetch(`${base}${caminho}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: process.env.EVOLUTION_API_KEY || "",
      },
      body: JSON.stringify(corpo ?? {}),
      signal: AbortSignal.timeout(20000),
    })
    const texto = await r.text()
    let body: any = null
    try {
      body = texto ? JSON.parse(texto) : null
    } catch {
      body = texto.slice(0, 200)
    }
    return { ok: r.ok, status: r.status, body }
  } catch (erro) {
    return { ok: false, status: 0, erro: erro instanceof Error ? erro.message : String(erro) }
  }
}

export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("token") !== TOKEN) {
    return NextResponse.json({ erro: "not found" }, { status: 404 })
  }
  const admin = createAdminClient()
  if (!admin) return NextResponse.json({ erro: "sem service key" }, { status: 503 })
  const { data: inst } = await admin
    .from("whatsapp_instances")
    .select("instancia, workspace_id")
    .eq("ativo", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!inst) return NextResponse.json({ erro: "sem instancia" })
  const enc = encodeURIComponent(inst.instancia)
  const lid = "108950519320612"
  const lidJid = `${lid}@lid`

  const contatos = await evo(`/chat/findContacts/${enc}`, { where: {} })
  const contatosArr: any[] = Array.isArray(contatos.body)
    ? contatos.body
    : Array.isArray(contatos.body?.records)
      ? contatos.body.records
      : []
  const contatosJids = contatosArr
    .map((c) => String(c?.remoteJid || c?.id || ""))
    .filter(Boolean)
  const fones = contatosArr.filter((c) =>
    String(c?.remoteJid || c?.id || "").endsWith("@s.whatsapp.net")
  )

  const chats = await evo(`/chat/findChats/${enc}`, { where: {} })
  const chatsArr: any[] = Array.isArray(chats.body) ? chats.body : []
  const chatAlvo = chatsArr.find((c) => String(c?.remoteJid) === lidJid)
  const chatsPushNames = chatsArr
    .map((c) => c?.pushName)
    .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
  const contatosPushNames = contatosArr
    .map((c) => c?.pushName)
    .filter((p): p is string => typeof p === "string" && p.trim().length > 0)

  const msgs = await evo(`/chat/findMessages/${enc}`, {
    where: { key: { remoteJid: lidJid, remoteJidAlt: lidJid } },
    page: 1,
    offset: 10,
    limit: 10,
  })
  const msgsArr: any[] = Array.isArray(msgs.body)
    ? msgs.body
    : Array.isArray(msgs.body?.messages?.records)
      ? msgs.body.messages.records
      : Array.isArray(msgs.body?.messages)
        ? msgs.body.messages
        : []
  const rawPrimeira = msgsArr[0] || null
  const jidsNoRaw = Array.from(
    new Set(
      [
        ...JSON.stringify(rawPrimeira || {}).matchAll(/([0-9]{8,16})(?::\d+)?@([a-z.]+)/g),
      ].map((m) => `${m[1]}@${m[2]}`)
    )
  ).map(mascarar)

  const numeros1 = await evo(`/chat/whatsappNumbers/${enc}`, {
    numbers: [lidJid],
  })
  const numeros2 = await evo(`/chat/whatsappNumbers/${enc}`, {
    numbers: [lid],
  })

  const resumoNumeros = (r: Awaited<ReturnType<typeof evo>>) => ({
    ok: r.ok,
    status: r.status,
    erro: (r as any).erro || null,
    body: Array.isArray(r.body)
      ? r.body.slice(0, 3).map((item: any) => ({
          jid: mascarar(item?.jid),
          wuid: mascarar(item?.wuid),
          exists: item?.exists,
          lid: item?.lid === "lid" ? "lid" : item?.lid ? mascarar(item.lid) : item?.lid,
          nome: Boolean(item?.name),
        }))
      : r.body,
  })

  const mapaPushName = new Map<string, string[]>()
  for (const c of fones) {
    const nome = typeof c?.pushName === "string" ? c.pushName.trim().toLowerCase() : ""
    if (!nome) continue
    const jid = String(c?.remoteJid || c?.id || "")
    const digitos = jid.split("@")[0].split(":")[0].replace(/\D/g, "")
    if (!digitos) continue
    const lista = mapaPushName.get(nome) ?? []
    lista.push(digitos)
    mapaPushName.set(nome, lista)
  }
  let unicos = 0
  for (const lista of mapaPushName.values()) if (lista.length === 1) unicos++

  const mensagensDetalhe = msgsArr.map((m) => {
    const nome =
      typeof m?.pushName === "string" ? m.pushName.trim().toLowerCase() : ""
    const matches = nome ? mapaPushName.get(nome) ?? [] : []
    return {
      fromMe: Boolean(m?.key?.fromMe),
      pushName: typeof m?.pushName === "string" ? m.pushName : null,
      pushNameMatchUnico: matches.length === 1,
      matchTelefone: matches.length === 1 ? mascarar(`${matches[0]}@s.whatsapp.net`) : null,
      matchQtd: matches.length,
      contextoChaves: m?.contextInfo && typeof m.contextInfo === "object"
        ? Object.keys(m.contextInfo)
        : null,
    }
  })

  return NextResponse.json({
    instancia: inst.instancia,
    mapaPushName: {
      totalNomes: mapaPushName.size,
      nomesUnicos: unicos,
      mensagensDetalhe,
    },
    contatos: {
      total: contatosArr.length,
      dominios: dominios(contatosJids),
      fonesComJidTelefone: fones.length,
      amostraFones: fones.slice(0, 5).map((c) => ({
        jid: mascarar(c?.remoteJid || c?.id),
        pushName: c?.pushName || null,
      })),
      pushNamesUnicos: new Set(contatosPushNames).size,
    },
    chats: {
      total: chatsArr.length,
      dominios: dominios(chatsArr.map((c) => String(c?.remoteJid || ""))),
      alvo: chatAlvo
        ? {
            remoteJid: mascarar(chatAlvo.remoteJid),
            pushName: chatAlvo.pushName || null,
            lastMessageKeyChaves: Object.keys(chatAlvo.lastMessage?.key || {}),
            lastMessageRemote: mascarar(chatAlvo.lastMessage?.key?.remoteJid),
            lastMessageRemoteAlt: mascarar(chatAlvo.lastMessage?.key?.remoteJidAlt),
          }
        : null,
      pushNamesUnicos: new Set(chatsPushNames).size,
    },
    mensagensAlvo: {
      ok: msgs.ok,
      status: msgs.status,
      total: msgsArr.length,
      chavesRegistro: rawPrimeira ? Object.keys(rawPrimeira) : null,
      key: rawPrimeira?.key
        ? {
            remoteJid: mascarar(rawPrimeira.key.remoteJid),
            remoteJidAlt: mascarar(rawPrimeira.key.remoteJidAlt),
            participant: mascarar(rawPrimeira.key.participant),
            participantAlt: mascarar(rawPrimeira.key.participantAlt),
            fromMe: rawPrimeira.key.fromMe,
            addressingMode: rawPrimeira.key.addressingMode,
            chaves: Object.keys(rawPrimeira.key),
          }
        : null,
      jidsEncontradosNoRegistro: jidsNoRaw,
      pushName: Boolean(rawPrimeira?.pushName),
    },
    whatsappNumbersComJidLid: resumoNumeros(numeros1),
    whatsappNumbersSoDigitos: resumoNumeros(numeros2),
  })
}
