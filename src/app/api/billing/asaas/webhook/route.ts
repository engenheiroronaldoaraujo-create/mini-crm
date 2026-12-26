import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { obterConfiguracaoAsaas } from "@/lib/server/asaas"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/**
 * Webhook do Asaas (configurar no painel do Asaas apontando para esta rota,
 * informando o token salvo em /plataforma → Integrações ou ASAAS_WEBHOOK_TOKEN).
 * Idempotente: o mesmo evento (tipo + id do pagamento/assinatura) só é
 * processado uma vez, registrado em billing_events.
 */
export async function POST(request: Request) {
  const config = await obterConfiguracaoAsaas()
  const tokenEsperado = config.webhookToken
  if (!tokenEsperado) {
    return NextResponse.json(
      { erro: "Webhook não configurado (defina o token em /plataforma → Integrações)." },
      { status: 503 }
    )
  }
  if (request.headers.get("asaas-access-token") !== tokenEsperado) {
    return NextResponse.json({ erro: "Token inválido." }, { status: 401 })
  }

  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json({ erro: "Servidor indisponível." }, { status: 503 })
  }

  let body: {
    event?: string
    payment?: {
      id?: string
      customer?: string
      subscription?: string | null
      status?: string
      value?: number
      dueDate?: string
    }
    subscription?: { id?: string; customer?: string; status?: string }
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const evento = String(body.event ?? "")
  const pagamento = body.payment
  const assinaturaAsaas = body.subscription
  const externalId = pagamento?.id || assinaturaAsaas?.id || null
  const externalKey = `${evento}:${externalId ?? "sem-id"}`
  const asaasSubId = pagamento?.subscription || assinaturaAsaas?.id || null
  const asaasCustomerId = pagamento?.customer || assinaturaAsaas?.customer || null
  const novoStatusPagamento = pagamento?.status || assinaturaAsaas?.status || null

  // Resolver o workspace pela assinatura/cliente Asaas já vinculados.
  let workspaceId: string | null = null
  if (asaasSubId) {
    const { data } = await admin
      .from("workspace_subscriptions")
      .select("workspace_id")
      .eq("asaas_subscription_id", asaasSubId)
      .maybeSingle()
    workspaceId = data?.workspace_id ?? null
  }
  if (!workspaceId && asaasCustomerId) {
    const { data } = await admin
      .from("workspace_subscriptions")
      .select("workspace_id")
      .eq("asaas_customer_id", asaasCustomerId)
      .maybeSingle()
    workspaceId = data?.workspace_id ?? null
  }
  if (workspaceId && asaasSubId) {
    await admin
      .from("workspace_subscriptions")
      .update({
        asaas_subscription_id: asaasSubId,
        updated_at: new Date().toISOString(),
      })
      .eq("workspace_id", workspaceId)
  }

  const { error: erroEvento } = await admin.from("billing_events").insert({
    provider: "asaas",
    event_type: evento,
    external_key: externalKey,
    external_id: externalId,
    workspace_id: workspaceId,
    status: novoStatusPagamento,
  })
  if (erroEvento) {
    // Único (provider, external_key): evento repetido, já processado.
    if (erroEvento.code === "23505") {
      return NextResponse.json({ ok: true, duplicado: true })
    }
    console.error("[asaas-webhook] falha ao registrar evento:", erroEvento.message)
    return NextResponse.json({ erro: "Falha ao registrar o evento." }, { status: 500 })
  }

  if (!workspaceId) {
    return NextResponse.json({ ok: true, ignorado: "assinatura desconhecida" })
  }

  let novoStatus: string | null = null
  if (evento === "PAYMENT_CONFIRMED" || evento === "PAYMENT_RECEIVED") {
    novoStatus = "ativa"
  } else if (evento === "PAYMENT_OVERDUE") {
    novoStatus = "inadimplente"
  } else if (evento === "PAYMENT_REFUNDED") {
    novoStatus = "suspensa"
  } else if (
    evento === "SUBSCRIPTION_DELETED" ||
    evento === "SUBSCRIPTION_CANCELED"
  ) {
    novoStatus = "cancelada"
  }

  if (novoStatus) {
    const { data: antes } = await admin
      .from("workspace_subscriptions")
      .select("status")
      .eq("workspace_id", workspaceId)
      .maybeSingle()
    await admin
      .from("workspace_subscriptions")
      .update({ status: novoStatus, updated_at: new Date().toISOString() })
      .eq("workspace_id", workspaceId)
    await admin.from("platform_audit_log").insert({
      ator: null,
      acao: "asaas_webhook_status",
      detalhe: {
        workspace_id: workspaceId,
        evento,
        external_id: externalId,
        de: antes?.status ?? null,
        para: novoStatus,
      },
    })
  }

  return NextResponse.json({ ok: true })
}
