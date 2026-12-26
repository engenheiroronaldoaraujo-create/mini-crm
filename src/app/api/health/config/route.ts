import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"
import { obterConfiguracaoPlataformaIA } from "@/lib/server/platform"
import { obterSegredoWebhookWhatsapp } from "@/lib/server/whatsapp"

export const dynamic = "force-dynamic"

/**
 * Diagnóstico de configuração sem expor segredos. Requer sessão autenticada.
 * A chave de IA pode estar no banco (painel /plataforma) ou em variável de ambiente.
 */
export async function GET() {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }

  const [configIA, segredoWebhook] = await Promise.all([
    obterConfiguracaoPlataformaIA(),
    obterSegredoWebhookWhatsapp(),
  ])

  return NextResponse.json({
    whatsapp: Boolean(
      process.env.EVOLUTION_URL &&
        process.env.EVOLUTION_API_KEY &&
        (process.env.FLUANA_EVOLUTION_INSTANCE || process.env.EVOLUTION_INSTANCE)
    ),
    webhookProtegido: Boolean(segredoWebhook.segredo),
    webhookSecretSource: segredoWebhook.origem,
    agenteIA: Boolean(configIA.apiKey),
    keySource: configIA.origemChave,
    voz: Boolean(process.env.VOICE_API_URL && process.env.VOICE_API_TOKEN),
    modoWhatsapp:
      process.env.WHATSAPP_MODE === "official" ? "official" : "controlled",
  })
}
