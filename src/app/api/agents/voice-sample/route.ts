import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { obterContextoUsuario } from "@/lib/server/workspace"
import { obterConfiguracaoPlataformaIA } from "@/lib/server/platform"
import { gerarAudioIA } from "@/lib/whatsapp/ia"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/** Amostra curta da voz do catálogo para o botão "ouvir" na configuração do agente. */
export async function POST(request: Request) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json({ erro: "Servidor sem credenciais." }, { status: 503 })
  }

  let body: { voiceId?: string; speed?: number }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const configIA = await obterConfiguracaoPlataformaIA(admin)
  const voz =
    configIA.vozes.find((item) => item.id === body.voiceId) || configIA.vozes[0]
  if (!voz) {
    return NextResponse.json({ erro: "Nenhuma voz no catálogo da plataforma." }, { status: 400 })
  }
  if (!configIA.ttsModelo?.trim()) {
    return NextResponse.json(
      {
        erro:
          "Modelo de síntese de voz não configurado. Defina um modelo válido em /plataforma → Integrações para ouvir amostras (o padrão do agente é responder em texto).",
      },
      { status: 400 }
    )
  }
  const velocidade = Math.min(2, Math.max(0.5, Number(body.speed || 1)))

  try {
    const audio = await gerarAudioIA({
      texto:
        "Olá! Eu sou o assistente de atendimento. Como posso ajudar você hoje?",
      vozProvedor: voz.provider_voice,
      velocidade,
      provider: configIA.ttsProvider,
      modelo: configIA.ttsModelo,
      apiKey: configIA.apiKey,
      baseUrl: configIA.baseUrl,
      geminiApiKey: process.env.GEMINI_API_KEY,
      custoPorMinutoUsd: configIA.ttsCustoMinUsd,
    })
    await admin.from("usage_records").insert({
      workspace_id: contexto.workspaceId,
      provedor: configIA.ttsProvider,
      recurso: "sintese_audio",
      quantidade: audio.minutos,
      unidade: "minutos",
      custo_usd: audio.custoUsd,
      referencia_id: null,
    })
    return new NextResponse(new Uint8Array(audio.buffer), {
      headers: {
        "Content-Type": audio.mimeType || "audio/ogg",
        "Cache-Control": "no-store",
      },
    })
  } catch (erro) {
    return NextResponse.json(
      {
        erro:
          erro instanceof Error
            ? erro.message
            : "Não foi possível gerar a amostra de voz.",
      },
      { status: 502 }
    )
  }
}
