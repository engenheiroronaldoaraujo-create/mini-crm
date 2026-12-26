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

  const chamar = async (caminho: string) => {
    const resposta = await fetch(`${VOICE_API_URL}${caminho}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${VOICE_API_TOKEN}`,
      },
      body: JSON.stringify({ workspace_id: contexto.workspaceId }),
      signal: AbortSignal.timeout(20000),
    })
    const corpo = await resposta.json().catch(() => null)
    return { resposta, corpo }
  }

  try {
    let { resposta, corpo } = await chamar("/telephony/test")
    // Versões antigas do servico-voz não têm /telephony/test; /telephony/sync
    // provisiona o endpoint PJSIP e retorna o estado da sincronização.
    if (resposta.status === 404) {
      const fallback = await chamar("/telephony/sync")
      resposta = fallback.resposta
      corpo = fallback.corpo
    }
    if (!resposta.ok) {
      if (resposta.status === 404) {
        return NextResponse.json(
          {
            erro:
              "O servico-voz implantado na VPS não possui /telephony/test nem /telephony/sync (versão antiga). Reimplante o container a partir de servico-voz/src/index.ts.",
          },
          { status: 502 }
        )
      }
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
