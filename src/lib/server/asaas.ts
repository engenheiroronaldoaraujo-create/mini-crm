/**
 * Cliente mínimo da API do Asaas para cobrança recorrente das assinaturas.
 *
 * Configuração do proprietário (somente no servidor):
 * - Preferência: platform_settings (via /plataforma → Integrações), com
 *   credenciais criptografadas.
 * - Fallback: variáveis de ambiente ASAAS_API_KEY, ASAAS_ENV, ASAAS_BASE_URL
 *   e ASAAS_WEBHOOK_TOKEN (para deploys existentes).
 */

import { createAdminClient } from "@/lib/supabase/admin"
import { descriptografarSegredo } from "@/lib/server/secrets"

export interface ConfiguracaoAsaas {
  apiKey: string | null
  webhookToken: string | null
  env: "sandbox" | "production"
  baseUrl: string
  origemChave: "database" | "env" | "none"
  origemWebhookToken: "database" | "env" | "none"
  apiKeyHint: string | null
}

export async function obterConfiguracaoAsaas(): Promise<ConfiguracaoAsaas> {
  const admin = createAdminClient()
  const { data: row } = admin
    ? await admin
        .from("platform_settings")
        .select(
          "asaas_env, asaas_base_url, asaas_api_key_ciphertext, asaas_api_key_hint, asaas_webhook_token_ciphertext"
        )
        .eq("id", true)
        .maybeSingle()
    : { data: null }

  const dbKey = descriptografarSegredo(row?.asaas_api_key_ciphertext)
  const envKey = process.env.ASAAS_API_KEY?.trim() || null
  const apiKey = dbKey || envKey
  const origemChave: ConfiguracaoAsaas["origemChave"] = dbKey
    ? "database"
    : envKey
      ? "env"
      : "none"

  const dbToken = descriptografarSegredo(row?.asaas_webhook_token_ciphertext)
  const envToken = process.env.ASAAS_WEBHOOK_TOKEN?.trim() || null
  const webhookToken = dbToken || envToken
  const origemWebhookToken: ConfiguracaoAsaas["origemWebhookToken"] = dbToken
    ? "database"
    : envToken
      ? "env"
      : "none"

  const env =
    (row?.asaas_env as "sandbox" | "production" | null) ||
    (process.env.ASAAS_ENV?.trim().toLowerCase() === "sandbox"
      ? "sandbox"
      : "production")

  const baseUrl = (
    row?.asaas_base_url?.trim() ||
    process.env.ASAAS_BASE_URL?.trim() ||
    (env === "sandbox"
      ? "https://sandbox.asaas.com/api/v3"
      : "https://www.asaas.com/api/v3")
  ).replace(/\/$/, "")

  return {
    apiKey,
    webhookToken,
    env,
    baseUrl,
    origemChave,
    origemWebhookToken,
    apiKeyHint: row?.asaas_api_key_hint || null,
  }
}

export async function asaasConfigurado(): Promise<boolean> {
  return Boolean((await obterConfiguracaoAsaas()).apiKey)
}

async function chamarAsaas<T>(
  caminho: string,
  init: { method: string; body?: Record<string, unknown> }
): Promise<T> {
  const config = await obterConfiguracaoAsaas()
  if (!config.apiKey) {
    throw new Error(
      "Asaas não configurado. Defina a chave em /plataforma → Integrações."
    )
  }
  const resposta = await fetch(`${config.baseUrl}${caminho}`, {
    method: init.method,
    headers: {
      "Content-Type": "application/json",
      access_token: config.apiKey,
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(30000),
  })
  const corpo = (await resposta.json().catch(() => null)) as
    | (T & { errors?: Array<{ description?: string }> })
    | null
  if (!resposta.ok) {
    const detalhe =
      corpo?.errors?.[0]?.description || "Falha na comunicação com o Asaas."
    throw new Error(detalhe)
  }
  return corpo as T
}

export interface ClienteAsaas {
  id: string
}

export async function criarClienteAsaas(params: {
  nome: string
  email: string
  cpfCnpj?: string | null
}): Promise<ClienteAsaas> {
  const corpo: Record<string, unknown> = {
    name: params.nome,
    email: params.email,
  }
  const documento = (params.cpfCnpj ?? "").replace(/\D/g, "")
  if (documento) corpo.cpfCnpj = documento
  return chamarAsaas<ClienteAsaas>("/customers", {
    method: "POST",
    body: corpo,
  })
}

export interface AssinaturaAsaas {
  id: string
  status?: string
}

export async function criarAssinaturaAsaas(params: {
  customerId: string
  valor: number
  ciclo: "monthly" | "annual"
  proximoVencimento: string // ISO date yyyy-mm-dd
  descricao: string
}): Promise<AssinaturaAsaas> {
  return chamarAsaas<AssinaturaAsaas>("/subscriptions", {
    method: "POST",
    body: {
      customer: params.customerId,
      billingType: "PIX",
      value: params.valor,
      cycle: params.ciclo === "annual" ? "YEARLY" : "MONTHLY",
      nextDueDate: params.proximoVencimento,
      description: params.descricao,
    },
  })
}

export async function cancelarAssinaturaAsaas(assinaturaId: string) {
  return chamarAsaas(`/subscriptions/${encodeURIComponent(assinaturaId)}`, {
    method: "DELETE",
  })
}

export async function buscarAssinaturaAsaas(assinaturaId: string) {
  return chamarAsaas<AssinaturaAsaas>(
    `/subscriptions/${encodeURIComponent(assinaturaId)}`,
    { method: "GET" }
  )
}

/** Valida chave e ambiente consultando /customers (sem criar nada). */
export async function testarConexaoAsaas(): Promise<{
  ok: boolean
  detalhe: string
}> {
  const config = await obterConfiguracaoAsaas()
  if (!config.apiKey) {
    return { ok: false, detalhe: "Chave de API do Asaas não configurada." }
  }
  try {
    await chamarAsaas<{ data?: unknown[] }>("/customers?limit=1", {
      method: "GET",
    })
    return {
      ok: true,
      detalhe: `Conexão válida com ${config.env === "sandbox" ? "sandbox" : "produção"} (${config.baseUrl}).`,
    }
  } catch (erro) {
    return {
      ok: false,
      detalhe: erro instanceof Error ? erro.message : "Falha ao consultar o Asaas.",
    }
  }
}
