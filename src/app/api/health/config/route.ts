import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"

export const dynamic = "force-dynamic"

/**
 * Diagnóstico de configuração sem expor segredos. Requer sessão autenticada.
 */
export async function GET() {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }

  return NextResponse.json({
    whatsapp: Boolean(
      process.env.EVOLUTION_URL &&
        process.env.EVOLUTION_API_KEY &&
        (process.env.FLUANA_EVOLUTION_INSTANCE || process.env.EVOLUTION_INSTANCE)
    ),
    webhookProtegido: Boolean(process.env.WHATSAPP_WEBHOOK_SECRET),
    agenteIA: Boolean(process.env.OPENROUTER_API_KEY),
    voz: Boolean(process.env.VOICE_API_URL && process.env.VOICE_API_TOKEN),
    modoWhatsapp:
      process.env.WHATSAPP_MODE === "official" ? "official" : "controlled",
  })
}
