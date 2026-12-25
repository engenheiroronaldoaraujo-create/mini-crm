import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import {
  ehDonoPlataforma,
  obterConfiguracaoPlataformaIA,
} from "@/lib/server/platform"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/**
 * Status público (autenticado) da IA nativa. Nunca retorna chave ou segredo.
 */
export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }

  const [config, platformOwner] = await Promise.all([
    obterConfiguracaoPlataformaIA(),
    ehDonoPlataforma(user),
  ])

  return NextResponse.json({
    native: true,
    configured: Boolean(config.apiKey),
    keySource: config.origemChave,
    provider: config.provider,
    models: {
      default: config.modeloPadrao,
      fast: config.modeloRapido,
      reasoning: config.modeloRaciocinio,
    },
    automationEnabled: config.automacaoAtiva,
    platformOwner,
  })
}
