import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const VOICE_API_URL = (process.env.VOICE_API_URL || "").replace(/\/$/, "")
const VOICE_API_TOKEN = process.env.VOICE_API_TOKEN || ""

export async function POST() {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  if (!contexto.podeGerenciar) {
    return NextResponse.json({ erro: "Somente owner/admin pode testar o SIP." }, { status: 403 })
  }
  if (!VOICE_API_URL || !VOICE_API_TOKEN) {
    return NextResponse.json({ erro: "Serviço de voz não configurado." }, { status: 503 })
  }

  const { data: config } = await supabase
    .from("workspace_telephony_configs")
    .select("id")
    .eq("workspace_id", contexto.workspaceId)
    .maybeSingle()
  if (!config) {
    return NextResponse.json({ erro: "Configure o tronco SIP antes do teste." }, { status: 400 })
  }

  try {
    const resposta = await fetch(`${VOICE_API_URL}/telephony/test`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${VOICE_API_TOKEN}`,
      },
      body: JSON.stringify({ workspace_id: contexto.workspaceId }),
      signal: AbortSignal.timeout(30000),
    })
    const corpo = await resposta.json().catch(() => null)
    if (!resposta.ok) {
      return NextResponse.json(
        { erro: corpo?.erro || "Falha ao testar o tronco SIP." },
        { status: resposta.status === 401 ? 401 : 502 }
      )
    }
    return NextResponse.json({ ok: true, ...corpo })
  } catch {
    return NextResponse.json(
      { erro: "Não foi possível contatar o serviço de voz." },
      { status: 502 }
    )
  }
}
