import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { ehDonoPlataforma } from "@/lib/server/platform"
import {
  asaasConfigurado,
  cancelarAssinaturaAsaas,
  criarAssinaturaAsaas,
  criarClienteAsaas,
} from "@/lib/server/asaas"
import type { Database, Json } from "@/lib/supabase/database.types"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

type BillingUpdate =
  Database["public"]["Tables"]["workspace_subscriptions"]["Update"]

export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  if (!(await ehDonoPlataforma(user))) {
    return NextResponse.json({ erro: "Acesso restrito ao proprietário." }, { status: 403 })
  }
  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json({ erro: "Servidor indisponível." }, { status: 503 })
  }
  if (!asaasConfigurado()) {
    return NextResponse.json(
      {
        erro:
          "Asaas não configurado no servidor. Defina ASAAS_API_KEY (e ASAAS_ENV=sandbox para testes) na Vercel.",
      },
      { status: 503 }
    )
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }
  const acao = String(body.acao ?? "")
  const workspaceId = String(body.workspaceId ?? "")
  if (!/^[0-9a-f-]{36}$/i.test(workspaceId)) {
    return NextResponse.json({ erro: "Workspace inválido." }, { status: 400 })
  }
  if (!["ativar", "cancelar"].includes(acao)) {
    return NextResponse.json({ erro: "Ação inválida." }, { status: 400 })
  }

  const { data: subscription } = await admin
    .from("workspace_subscriptions")
    .select("*")
    .eq("workspace_id", workspaceId)
    .maybeSingle()
  if (!subscription) {
    return NextResponse.json(
      { erro: "Este cliente ainda não tem assinatura. Crie a assinatura primeiro." },
      { status: 400 }
    )
  }
  const { data: workspace } = await admin
    .from("workspaces")
    .select("id, nome")
    .eq("id", workspaceId)
    .maybeSingle()
  if (!workspace) {
    return NextResponse.json({ erro: "Workspace não encontrado." }, { status: 404 })
  }

  try {
    if (acao === "cancelar") {
      if (subscription.asaas_subscription_id) {
        await cancelarAssinaturaAsaas(subscription.asaas_subscription_id)
        const patch: BillingUpdate = {
          asaas_subscription_id: null,
          updated_at: new Date().toISOString(),
        }
        await admin
          .from("workspace_subscriptions")
          .update(patch)
          .eq("workspace_id", workspaceId)
      }
      await admin.from("platform_audit_log").insert({
        ator: user.id,
        acao: "cancelar_cobranca_asaas",
        detalhe: {
          workspace_id: workspaceId,
          asaas_subscription_id: subscription.asaas_subscription_id,
        } as Json,
      })
      return NextResponse.json({ ok: true })
    }

    // ativar
    if (subscription.asaas_subscription_id) {
      return NextResponse.json({
        ok: true,
        jaAtivo: true,
        asaasCustomerId: subscription.asaas_customer_id,
        asaasSubscriptionId: subscription.asaas_subscription_id,
      })
    }

    const cpfCnpj = typeof body.cpfCnpj === "string" ? body.cpfCnpj.replace(/\D/g, "") : ""
    if (cpfCnpj && cpfCnpj.length !== 11 && cpfCnpj.length !== 14) {
      return NextResponse.json(
        { erro: "CPF/CNPJ inválido (use 11 ou 14 dígitos, se informar)." },
        { status: 400 }
      )
    }

    let customerId = subscription.asaas_customer_id
    if (!customerId) {
      const { data: responsavel } = await admin
        .from("workspace_members")
        .select("email")
        .eq("workspace_id", workspaceId)
        .eq("active", true)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle()
      const email = responsavel?.email
      if (!email) {
        return NextResponse.json(
          { erro: "Cliente sem e-mail de responsável para cadastrar no Asaas." },
          { status: 400 }
        )
      }
      const cliente = await criarClienteAsaas({
        nome: workspace.nome,
        email,
        cpfCnpj: cpfCnpj || null,
      })
      customerId = cliente.id
      await admin
        .from("workspace_subscriptions")
        .update({
          asaas_customer_id: customerId,
          updated_at: new Date().toISOString(),
        } as BillingUpdate)
        .eq("workspace_id", workspaceId)
    }

    const { data: plano } = await admin
      .from("plan_catalog")
      .select("nome, monthly_price_brl")
      .eq("slug", subscription.plan_slug)
      .maybeSingle()
    if (!plano) {
      return NextResponse.json({ erro: "Plano não encontrado no catálogo." }, { status: 400 })
    }
    const mensal = Number(plano.monthly_price_brl)
    const anualBeneficio = subscription.annual_benefit
    const valor =
      subscription.cycle === "annual"
        ? mensal * (anualBeneficio === "A" ? 10 : 12)
        : mensal

    const hoje = new Date()
    hoje.setHours(0, 0, 0, 0)
    const inicio = new Date(subscription.current_period_start)
    inicio.setHours(0, 0, 0, 0)
    const vencimento = inicio > hoje ? inicio : new Date(hoje.getTime() + 86400000)

    const assinatura = await criarAssinaturaAsaas({
      customerId,
      valor,
      ciclo: subscription.cycle === "annual" ? "annual" : "monthly",
      proximoVencimento: vencimento.toISOString().slice(0, 10),
      descricao: `Fluana ${plano.nome} — ${workspace.nome}`,
    })

    await admin
      .from("workspace_subscriptions")
      .update({
        asaas_customer_id: customerId,
        asaas_subscription_id: assinatura.id,
        updated_at: new Date().toISOString(),
      } as BillingUpdate)
      .eq("workspace_id", workspaceId)

    await admin.from("platform_audit_log").insert({
      ator: user.id,
      acao: "ativar_cobranca_asaas",
      detalhe: {
        workspace_id: workspaceId,
        asaas_customer_id: customerId,
        asaas_subscription_id: assinatura.id,
        valor,
        ciclo: subscription.cycle,
      } as Json,
    })

    return NextResponse.json({
      ok: true,
      asaasCustomerId: customerId,
      asaasSubscriptionId: assinatura.id,
      valor,
    })
  } catch (erro) {
    console.error(
      "[platform/billing] falha no Asaas:",
      erro instanceof Error ? erro.message : "erro desconhecido"
    )
    return NextResponse.json(
      {
        erro:
          erro instanceof Error
            ? erro.message
            : "Falha ao falar com o Asaas. Tente novamente.",
      },
      { status: 502 }
    )
  }
}
