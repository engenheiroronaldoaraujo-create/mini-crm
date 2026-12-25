/**
 * Cliente mínimo da API do Asaas para cobrança recorrente das assinaturas.
 *
 * Configuração (somente no servidor, nunca expor ao navegador):
 * - ASAAS_API_KEY: chave de API do Asaas (começa com "$aact_...").
 * - ASAAS_BASE_URL: opcional. Padrão sandbox quando ASAAS_ENV=sandbox,
 *   produção quando ASAAS_ENV=production (ou quando não informado).
 * - ASAAS_WEBHOOK_TOKEN: token esperado no header asaas-access-token do webhook.
 */

export function asaasConfigurado(): boolean {
  return Boolean(process.env.ASAAS_API_KEY?.trim())
}

function baseUrlAsaas(): string {
  const custom = process.env.ASAAS_BASE_URL?.trim()
  if (custom) return custom.replace(/\/$/, "")
  return process.env.ASAAS_ENV?.trim().toLowerCase() === "sandbox"
    ? "https://sandbox.asaas.com/api/v3"
    : "https://www.asaas.com/api/v3"
}

async function chamarAsaas<T>(
  caminho: string,
  init: { method: string; body?: Record<string, unknown> }
): Promise<T> {
  const apiKey = process.env.ASAAS_API_KEY?.trim()
  if (!apiKey) {
    throw new Error(
      "Asaas não configurado no servidor (defina ASAAS_API_KEY)."
    )
  }
  const resposta = await fetch(`${baseUrlAsaas()}${caminho}`, {
    method: init.method,
    headers: {
      "Content-Type": "application/json",
      access_token: apiKey,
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
