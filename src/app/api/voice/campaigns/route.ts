import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"
import { contatoEstaSuprimido } from "@/lib/server/optout"
import { verificarLimiteVoz } from "@/lib/server/quota"
import { obterAssinatura } from "@/lib/server/plans"
import type { Database } from "@/lib/supabase/database.types"

export const dynamic = "force-dynamic"

type CampanhaInsert = Database["public"]["Tables"]["call_campaigns"]["Insert"]
type CampanhaLeadInsert = Database["public"]["Tables"]["call_campaign_leads"]["Insert"]

function texto(valor: unknown, max = 200): string {
  return typeof valor === "string" ? valor.trim().slice(0, max) : ""
}
function inteiro(valor: unknown, padrao: number, min: number, max: number): number {
  const numero = Number(valor)
  return Number.isFinite(numero)
    ? Math.min(max, Math.max(min, Math.round(numero)))
    : padrao
}
function horarioValido(valor: unknown, padrao: string): string {
  const textoValor = texto(valor, 10)
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(textoValor) ? textoValor : padrao
}

export async function GET(request: Request) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })

  const id = new URL(request.url).searchParams.get("id")
  let query = supabase
    .from("call_campaigns")
    .select("*")
    .eq("workspace_id", contexto.workspaceId)
    .order("created_at", { ascending: false })
    .limit(100)
  if (id) query = query.eq("id", id)
  const { data: campanhas, error } = await query
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 })

  const ids = (campanhas ?? []).map((item) => item.id)
  if (!ids.length) return NextResponse.json({ campaigns: [] })
  const { data: itens, error: erroItens } = await supabase
    .from("call_campaign_leads")
    .select("campaign_id, status")
    .eq("workspace_id", contexto.workspaceId)
    .in("campaign_id", ids)
    .limit(10000)
  if (erroItens) return NextResponse.json({ erro: erroItens.message }, { status: 500 })

  const contagens = new Map<string, Record<string, number>>()
  for (const item of itens ?? []) {
    const atual = contagens.get(item.campaign_id) ?? {}
    atual[item.status] = (atual[item.status] ?? 0) + 1
    contagens.set(item.campaign_id, atual)
  }

  return NextResponse.json({
    campaigns: (campanhas ?? []).map((campanha) => ({
      ...campanha,
      counts: contagens.get(campanha.id) ?? {},
      total: Object.values(contagens.get(campanha.id) ?? {}).reduce((soma, n) => soma + n, 0),
    })),
  })
}

export async function POST(request: Request) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto?.podeEditar) {
    return NextResponse.json({ erro: "Seu papel não permite criar campanhas." }, { status: 403 })
  }

  const { plano } = await obterAssinatura(supabase, contexto.workspaceId)
  if (plano && !plano.supports_dialer) {
    return NextResponse.json(
      { erro: "O discador power-assistido está disponível a partir do plano Profissional. Faça upgrade em Configurações → Plano." },
      { status: 403 }
    )
  }

  const limite = await verificarLimiteVoz(supabase, contexto.workspaceId)
  if (!limite.permitido) {
    return NextResponse.json({ erro: limite.motivo }, { status: 429 })
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const nome = texto(body.nome, 160)
  const leadIds = Array.isArray(body.leadIds)
    ? body.leadIds.filter((id): id is string => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id))
    : []
  if (!nome) return NextResponse.json({ erro: "Informe o nome da campanha." }, { status: 400 })
  if (!leadIds.length || leadIds.length > 1000) {
    return NextResponse.json({ erro: "Selecione entre 1 e 1.000 leads." }, { status: 400 })
  }

  const modo = body.modo === "discadora_humano" ? "discadora_humano" : "ia"
  const windowStart = horarioValido(body.windowStart, "08:00")
  const windowEnd = horarioValido(body.windowEnd, "20:00")
  if (windowEnd <= windowStart) {
    return NextResponse.json({ erro: "A janela de horário é inválida." }, { status: 400 })
  }

  const agentId = typeof body.agentId === "string" && body.agentId.trim()
    ? body.agentId.trim()
    : null
  if (agentId) {
    const { data: agente } = await supabase
      .from("ai_agents")
      .select("id")
      .eq("id", agentId)
      .eq("workspace_id", contexto.workspaceId)
      .maybeSingle()
    if (!agente) {
      return NextResponse.json({ erro: "Agente de voz não encontrado." }, { status: 400 })
    }
  }

  const telephonyConfigId =
    typeof body.telephonyConfigId === "string" && body.telephonyConfigId.trim()
      ? body.telephonyConfigId.trim()
      : null
  let callerId = texto(body.callerId, 40) || null
  if (telephonyConfigId) {
    const { data: config } = await supabase
      .from("workspace_telephony_configs")
      .select("id, caller_id, active")
      .eq("id", telephonyConfigId)
      .eq("workspace_id", contexto.workspaceId)
      .maybeSingle()
    if (!config) {
      return NextResponse.json({ erro: "Configuração SIP não encontrada." }, { status: 400 })
    }
    if (!callerId) callerId = config.caller_id
  } else {
    const { data: config } = await supabase
      .from("workspace_telephony_configs")
      .select("id, caller_id")
      .eq("workspace_id", contexto.workspaceId)
      .eq("active", true)
      .maybeSingle()
    if (config && !callerId) callerId = config.caller_id
  }

  const timezone = texto(body.timezone, 80) || "America/Sao_Paulo"
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: timezone }).format(new Date())
  } catch {
    return NextResponse.json({ erro: "Fuso horário inválido." }, { status: 400 })
  }

  const startsAt = texto(body.startsAt, 60) || null
  const endsAt = texto(body.endsAt, 60) || null

  const campanhaInsert: CampanhaInsert = {
    workspace_id: contexto.workspaceId,
    nome,
    modo,
    agent_id: agentId,
    telephony_config_id: telephonyConfigId,
    caller_id: callerId,
    status: "active",
    starts_at: startsAt ? new Date(startsAt).toISOString() : null,
    ends_at: endsAt ? new Date(endsAt).toISOString() : null,
    window_start: `${windowStart}:00`,
    window_end: `${windowEnd}:00`,
    timezone,
    max_attempts: inteiro(body.maxAttempts, 3, 1, 10),
    concurrency: inteiro(body.concurrency, 1, 1, 5),
    pause_seconds: inteiro(body.pauseSeconds, 5, 0, 3600),
    created_by: contexto.userId,
  }

  const { data: campanha, error: erroCampanha } = await supabase
    .from("call_campaigns")
    .insert(campanhaInsert)
    .select("*")
    .single()
  if (erroCampanha || !campanha) {
    return NextResponse.json(
      { erro: erroCampanha?.message || "Falha ao criar campanha." },
      { status: 500 }
    )
  }

  const { data: leads, error: erroLeads } = await supabase
    .from("leads")
    .select("id, phone")
    .eq("workspace_id", contexto.workspaceId)
    .in("id", Array.from(new Set(leadIds)))
  if (erroLeads) {
    return NextResponse.json({ erro: erroLeads.message }, { status: 500 })
  }

  const linhas: CampanhaLeadInsert[] = []
  for (const lead of leads ?? []) {
    const digitos = (lead.phone ?? "").replace(/\D/g, "")
    if (digitos.length < 10) {
      linhas.push({
        workspace_id: contexto.workspaceId,
        campaign_id: campanha.id,
        lead_id: lead.id,
        phone: lead.phone || "",
        status: "invalid",
        last_error: "Telefone ausente ou inválido",
      })
      continue
    }
    const suprimido = await contatoEstaSuprimido(
      supabase,
      contexto.workspaceId,
      "voz",
      lead.phone
    )
    linhas.push({
      workspace_id: contexto.workspaceId,
      campaign_id: campanha.id,
      lead_id: lead.id,
      phone: lead.phone,
      status: suprimido ? "opt_out" : "pending",
      last_error: suprimido ? "Contato com opt-out" : null,
    })
  }

  if (linhas.length) {
    for (let i = 0; i < linhas.length; i += 200) {
      const { error } = await supabase
        .from("call_campaign_leads")
        .insert(linhas.slice(i, i + 200))
      if (error) {
        return NextResponse.json(
          { erro: `Campanha criada, mas falhou ao importar leads: ${error.message}` },
          { status: 500 }
        )
      }
    }
  }

  return NextResponse.json({
    ok: true,
    campaign: campanha,
    leadsReceived: linhas.length,
    pending: linhas.filter((item) => item.status === "pending").length,
  })
}

export async function PATCH(request: Request) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto?.podeEditar) {
    return NextResponse.json({ erro: "Sem permissão para controlar campanhas." }, { status: 403 })
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }
  const id = texto(body.id, 100)
  const status = texto(body.status, 30)
  const action = texto(body.action, 40)
  if (!id) return NextResponse.json({ erro: "Informe a campanha." }, { status: 400 })

  const { data: campanha } = await supabase
    .from("call_campaigns")
    .select("id, status")
    .eq("id", id)
    .eq("workspace_id", contexto.workspaceId)
    .maybeSingle()
  if (!campanha) {
    return NextResponse.json({ erro: "Campanha não encontrada." }, { status: 404 })
  }

  if (action === "retry_failed") {
    const { error } = await supabase
      .from("call_campaign_leads")
      .update({
        status: "pending",
        next_attempt_at: new Date().toISOString(),
        attempts: 0,
        last_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq("campaign_id", id)
      .eq("workspace_id", contexto.workspaceId)
      .in("status", ["no_answer", "busy", "failed", "voicemail"])
    if (error) return NextResponse.json({ erro: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  if (!["active", "paused", "cancelled"].includes(status)) {
    return NextResponse.json({ erro: "Status inválido." }, { status: 400 })
  }

  const { error } = await supabase
    .from("call_campaigns")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("workspace_id", contexto.workspaceId)
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 })

  if (status === "cancelled") {
    await supabase
      .from("call_campaign_leads")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("campaign_id", id)
      .eq("workspace_id", contexto.workspaceId)
      .in("status", ["pending", "scheduled"])
  }

  return NextResponse.json({ ok: true })
}
