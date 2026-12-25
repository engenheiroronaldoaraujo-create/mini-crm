import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// Rate limit simples em memória por IP (proteção básica anti-spam do MVP).
const tentativas = new Map<string, { count: number; resetAt: number }>()
const JANELA_MS = 60 * 60 * 1000
const LIMITE = 5

function limitar(ip: string): boolean {
  const agora = Date.now()
  const atual = tentativas.get(ip)
  if (!atual || atual.resetAt < agora) {
    tentativas.set(ip, { count: 1, resetAt: agora + JANELA_MS })
    return true
  }
  atual.count += 1
  return atual.count <= LIMITE
}

function texto(valor: unknown, max = 300): string {
  return typeof valor === "string" ? valor.trim().slice(0, max) : ""
}

export async function POST(request: Request) {
  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json(
      { erro: "Formulário indisponível no momento. Fale conosco pelo WhatsApp." },
      { status: 503 }
    )
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "desconhecido"
  if (!limitar(ip)) {
    return NextResponse.json(
      { erro: "Muitas tentativas. Aguarde alguns minutos ou fale pelo WhatsApp." },
      { status: 429 }
    )
  }

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  // Honeypot: campo invisível que bots preenchem.
  if (typeof body.website === "string" && body.website.trim()) {
    return NextResponse.json({ ok: true })
  }

  const nome = texto(body.nome, 160)
  const empresa = texto(body.empresa, 200)
  const whatsapp = texto(body.whatsapp, 40).replace(/[^\d+]/g, "")
  const email = texto(body.email, 200) || null
  const canalPrincipal = texto(body.canalPrincipal, 80) || null
  const volume = texto(body.volume, 80) || null
  const mensagem = texto(body.mensagem, 1000) || null
  const consentimento = body.consentimento === true

  if (!nome || !empresa) {
    return NextResponse.json({ erro: "Informe nome e empresa." }, { status: 400 })
  }
  if (!/^\d{10,15}$/.test(whatsapp.replace(/\D/g, ""))) {
    return NextResponse.json({ erro: "Informe um WhatsApp válido com DDD." }, { status: 400 })
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ erro: "E-mail inválido." }, { status: 400 })
  }
  if (!consentimento) {
    return NextResponse.json(
      { erro: "É preciso autorizar o contato para agendar a demonstração." },
      { status: 400 }
    )
  }

  const utm = {
    utm_source: texto(body.utmSource, 120) || null,
    utm_medium: texto(body.utmMedium, 120) || null,
    utm_campaign: texto(body.utmCampaign, 200) || null,
  }

  const { data: landingLead, error: erroLanding } = await admin
    .from("landing_leads")
    .insert({
      nome,
      empresa,
      whatsapp,
      email,
      canal_principal: canalPrincipal,
      volume_aproximado: volume,
      mensagem,
      origem: "landing_fluana",
      consentimento: true,
      consentimento_em: new Date().toISOString(),
      ...utm,
    })
    .select("id")
    .single()

  if (erroLanding || !landingLead) {
    console.error("[landing/leads] falha ao gravar:", erroLanding?.message)
    return NextResponse.json(
      { erro: "Não foi possível registrar seu pedido. Tente de novo ou fale pelo WhatsApp." },
      { status: 500 }
    )
  }

  // Cria o lead no CRM do workspace comercial, quando configurado.
  const workspaceId =
    process.env.LANDING_WORKSPACE_ID ||
    process.env.FLUANA_WORKSPACE_ID ||
    process.env.UANA_WORKSPACE_ID ||
    ""
  let crmLeadId: string | null = null
  if (workspaceId) {
    const { data: workspace } = await admin
      .from("workspaces")
      .select("owner_id")
      .eq("id", workspaceId)
      .maybeSingle()
    if (workspace) {
      const observacao = [
        "Origem: landing page Fluana",
        email ? `E-mail: ${email}` : null,
        canalPrincipal ? `Canal principal hoje: ${canalPrincipal}` : null,
        volume ? `Volume aproximado: ${volume}` : null,
        mensagem ? `Mensagem: ${mensagem}` : null,
        utm.utm_source ? `UTM source: ${utm.utm_source}` : null,
        utm.utm_medium ? `UTM medium: ${utm.utm_medium}` : null,
        utm.utm_campaign ? `UTM campaign: ${utm.utm_campaign}` : null,
      ]
        .filter(Boolean)
        .join("\n")
      const { data: lead, error: erroLead } = await admin
        .from("leads")
        .insert({
          user_id: workspace.owner_id,
          workspace_id: workspaceId,
          name: nome,
          email: email || `${whatsapp.replace(/\D/g, "")}@landing.local`,
          phone: whatsapp,
          company: empresa,
          role: "",
          source: "Landing Fluana",
          status: "new",
          observacao,
        })
        .select("id")
        .single()
      if (!erroLead && lead) {
        crmLeadId = lead.id
      } else if (erroLead) {
        console.error("[landing/leads] lead CRM não criado:", erroLead.message)
      }
    }
  }

  if (crmLeadId) {
    await admin
      .from("landing_leads")
      .update({ crm_lead_id: crmLeadId })
      .eq("id", landingLead.id)
  }

  await admin.from("landing_events").insert({
    event_type: "demo_form_submit",
    path: "/",
    ...utm,
    metadata: { landing_lead_id: landingLead.id, canal_principal: canalPrincipal },
  })

  return NextResponse.json({ ok: true, id: landingLead.id })
}
