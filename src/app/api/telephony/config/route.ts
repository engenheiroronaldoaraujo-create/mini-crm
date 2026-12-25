import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"
import { criptografarSegredo } from "@/lib/server/secrets"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const TRANSPORTES = ["udp", "tcp", "tls"] as const
const DTMF_MODOS = ["rfc2833", "inband", "sipinfo", "auto"] as const

function texto(valor: unknown, max = 300): string {
  return typeof valor === "string" ? valor.trim().slice(0, max) : ""
}
function inteiro(valor: unknown, padrao: number, min: number, max: number): number {
  const numero = Number(valor)
  if (!Number.isFinite(numero)) return padrao
  return Math.min(max, Math.max(min, Math.round(numero)))
}

export async function GET() {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })

  const { data, error } = await supabase
    .from("workspace_telephony_configs")
    .select("*")
    .eq("workspace_id", contexto.workspaceId)
    .maybeSingle()
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ config: null })

  const { password_ciphertext: _segredo, ...publico } = data
  void _segredo
  return NextResponse.json({
    config: { ...publico, hasPassword: true },
  })
}

export async function PUT(request: Request) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  if (!contexto.podeGerenciar) {
    return NextResponse.json(
      { erro: "Somente proprietário ou administrador pode configurar o SIP." },
      { status: 403 }
    )
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const sipHost = texto(body.sipHost, 253)
  const sipUsername = texto(body.sipUsername, 200)
  const transportRaw = texto(body.transport, 10).toLowerCase()
  const dtmfRaw = texto(body.dtmfMode, 20).toLowerCase()
  const transport = TRANSPORTES.includes(transportRaw as (typeof TRANSPORTES)[number])
    ? transportRaw
    : "udp"
  const dtmfMode = DTMF_MODOS.includes(dtmfRaw as (typeof DTMF_MODOS)[number])
    ? dtmfRaw
    : "auto"

  if (!sipHost || !/^[a-z0-9.-]+$/i.test(sipHost)) {
    return NextResponse.json({ erro: "Informe um host SIP válido." }, { status: 400 })
  }
  if (!sipUsername) {
    return NextResponse.json({ erro: "Informe o usuário SIP." }, { status: 400 })
  }

  const endpointName = `ws-${contexto.workspaceId.replace(/-/g, "").slice(0, 12)}`
  const senha = typeof body.password === "string" ? body.password : ""
  const removerSenha = Boolean(body.removePassword)

  const { data: existente } = await supabase
    .from("workspace_telephony_configs")
    .select("password_ciphertext")
    .eq("workspace_id", contexto.workspaceId)
    .maybeSingle()

  let ciphertext = existente?.password_ciphertext ?? ""
  let hint: string | null | undefined = existente ? undefined : null
  if (senha) {
    if (senha.length > 500) {
      return NextResponse.json({ erro: "Senha SIP inválida." }, { status: 400 })
    }
    try {
      ciphertext = criptografarSegredo(senha)
      hint = senha.slice(-4)
    } catch (erro) {
      return NextResponse.json(
        {
          erro:
            erro instanceof Error
              ? erro.message
              : "Não foi possível criptografar a senha SIP.",
        },
        { status: 500 }
      )
    }
  } else if (removerSenha) {
    ciphertext = ""
    hint = null
  }
  if (!ciphertext) {
    return NextResponse.json(
      { erro: "Informe a senha do tronco SIP." },
      { status: 400 }
    )
  }

  const codecs = Array.isArray(body.codecs)
    ? body.codecs
        .map((item) => texto(item, 20).toUpperCase())
        .filter((item) => ["PCMU", "PCMA", "G722", "OPUS", "G729"].includes(item))
        .slice(0, 6)
    : ["PCMU", "PCMA", "G722"]
  if (!codecs.length) codecs.push("PCMU", "PCMA")

  const base = {
    workspace_id: contexto.workspaceId,
    provider_label: texto(body.providerLabel, 120) || "Genérico (SIP padrão)",
    sip_host: sipHost.toLowerCase(),
    sip_port: inteiro(body.sipPort, 5060, 1, 65535),
    transport,
    sip_username: sipUsername,
    auth_username: texto(body.authUsername, 200) || null,
    password_ciphertext: ciphertext,
    password_hint: hint ?? null,
    caller_id: texto(body.callerId, 40) || null,
    did_number: texto(body.didNumber, 40) || null,
    endpoint_name: endpointName,
    codecs,
    dtmf_mode: dtmfMode,
    dial_strip_country: Boolean(body.dialStripCountry),
    dial_prefix: texto(body.dialPrefix, 30) || null,
    concurrent_channels: inteiro(body.concurrentChannels, 1, 1, 20),
    active: body.active === undefined ? true : Boolean(body.active),
    registration_status: "syncing",
    last_error: null,
    last_checked_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }

  const { data, error } = await supabase
    .from("workspace_telephony_configs")
    .upsert(base, { onConflict: "workspace_id" })
    .select("*")
    .single()
  if (error || !data) {
    return NextResponse.json(
      { erro: error?.message || "Falha ao salvar configuração SIP." },
      { status: 500 }
    )
  }

  const { password_ciphertext: _segredo, ...publico } = data
  void _segredo
  return NextResponse.json({ ok: true, config: { ...publico, hasPassword: true } })
}
