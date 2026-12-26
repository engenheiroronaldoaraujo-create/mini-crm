import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { ehDonoPlataforma } from "@/lib/server/platform"
import { criptografarSegredo } from "@/lib/server/secrets"
import { obterConfiguracaoAsaas, testarConexaoAsaas } from "@/lib/server/asaas"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

function hint(valor: string): string {
  return valor.slice(-4)
}

async function autorizar() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { erro: "Não autenticado.", status: 401 } as const
  if (!(await ehDonoPlataforma(user))) {
    return { erro: "Acesso restrito ao proprietário.", status: 403 } as const
  }
  const admin = createAdminClient()
  if (!admin) return { erro: "Servidor indisponível.", status: 503 } as const
  return { admin, user } as const
}

async function respostaStatus(origem?: string) {
  const config = await obterConfiguracaoAsaas()
  const base = (
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    (origem ? new URL(origem).origin : "")
  ).replace(/\/$/, "")
  return {
    configurado: Boolean(config.apiKey),
    origemChave: config.origemChave,
    apiKeyHint: config.apiKeyHint,
    webhookConfigurado: Boolean(config.webhookToken),
    origemWebhookToken: config.origemWebhookToken,
    env: config.env,
    baseUrl: config.baseUrl,
    webhookUrl: base ? `${base}/api/billing/asaas/webhook` : "/api/billing/asaas/webhook",
    teste: origem && new URL(origem).searchParams.get("testar") === "1"
      ? await testarConexaoAsaas()
      : null,
  }
}

/** Status da integração Asaas do proprietário (sem expor segredos). */
export async function GET(request: Request) {
  const autorizacao = await autorizar()
  if ("erro" in autorizacao) {
    return NextResponse.json({ erro: autorizacao.erro }, { status: autorizacao.status })
  }
  return NextResponse.json(await respostaStatus(request.url))
}

/** Salva credenciais criptografadas da integração e testa a conexão. */
export async function PUT(request: Request) {
  const autorizacao = await autorizar()
  if ("erro" in autorizacao) {
    return NextResponse.json({ erro: autorizacao.erro }, { status: autorizacao.status })
  }
  const { admin, user } = autorizacao

  let body: {
    env?: string
    baseUrl?: string | null
    apiKey?: string
    removeApiKey?: boolean
    webhookToken?: string
    removeWebhookToken?: boolean
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const env = body.env === "sandbox" ? "sandbox" : "production"
  const baseUrl = typeof body.baseUrl === "string"
    ? body.baseUrl.trim().replace(/\/$/, "") || null
    : null
  const novaChave = typeof body.apiKey === "string" ? body.apiKey.trim() : ""
  const novoToken = typeof body.webhookToken === "string" ? body.webhookToken.trim() : ""

  if (baseUrl && !/^https:\/\/[a-z0-9.-]+(?:\/[\w./-]*)?$/i.test(baseUrl)) {
    return NextResponse.json({ erro: "URL base inválida (use https://)." }, { status: 400 })
  }

  const patch: Record<string, unknown> = {
    id: true,
    asaas_env: env,
    asaas_base_url: baseUrl,
    updated_by: user.id,
    updated_at: new Date().toISOString(),
  }
  if (novaChave) {
    patch.asaas_api_key_ciphertext = criptografarSegredo(novaChave)
    patch.asaas_api_key_hint = hint(novaChave)
  } else if (body.removeApiKey) {
    patch.asaas_api_key_ciphertext = null
    patch.asaas_api_key_hint = null
  }
  if (novoToken) {
    patch.asaas_webhook_token_ciphertext = criptografarSegredo(novoToken)
  } else if (body.removeWebhookToken) {
    patch.asaas_webhook_token_ciphertext = null
  }

  const { error } = await admin
    .from("platform_settings")
    .upsert(patch, { onConflict: "id" })
  if (error) {
    return NextResponse.json({ erro: error.message }, { status: 500 })
  }

  const teste = await testarConexaoAsaas()
  await admin.from("platform_audit_log").insert({
    ator: user.id,
    acao: "configurar_integracao_asaas",
    detalhe: {
      env,
      baseUrl,
      chaveAlterada: Boolean(novaChave || body.removeApiKey),
      tokenAlterado: Boolean(novoToken || body.removeWebhookToken),
      conexaoValida: teste.ok,
    },
  })

  return NextResponse.json({
    ...(await respostaStatus(request.url)),
    teste,
  })
}
