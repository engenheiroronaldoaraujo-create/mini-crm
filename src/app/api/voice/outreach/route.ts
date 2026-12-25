import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"
import { contatoEstaSuprimido } from "@/lib/server/optout"
import { verificarLimiteVoz } from "@/lib/server/quota"
import { obterAssinatura } from "@/lib/server/plans"

const VOICE_API_URL = (process.env.VOICE_API_URL || "").replace(/\/$/, "")
const VOICE_API_TOKEN = process.env.VOICE_API_TOKEN || ""

export async function POST(request: Request) {
  if (!VOICE_API_URL || !VOICE_API_TOKEN) {
    return NextResponse.json(
      { erro: "Integração de voz não configurada no servidor." },
      { status: 503 }
    )
  }

  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  if (!contexto.podeEditar) {
    return NextResponse.json(
      { erro: "Seu papel não permite disparar ligações." },
      { status: 403 }
    )
  }
  const workspaceId = contexto.workspaceId

  const { plano } = await obterAssinatura(supabase, workspaceId)
  if (plano && !plano.supports_voice) {
    return NextResponse.json(
      { erro: "O módulo de voz está disponível a partir do plano Profissional. Faça upgrade em Configurações → Plano." },
      { status: 403 }
    )
  }

  let corpo: { leadIds?: string[] }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const leadIds = Array.isArray(corpo.leadIds)
    ? corpo.leadIds.filter((id): id is string => typeof id === "string" && id.length > 0)
    : []
  if (!leadIds.length) {
    return NextResponse.json({ erro: "Selecione ao menos um lead." }, { status: 400 })
  }
  if (leadIds.length > 25) {
    return NextResponse.json(
      { erro: "Selecione no máximo 25 leads por lote de voz." },
      { status: 400 }
    )
  }

  const { data: agenteVoz } = await supabase
    .from("ai_agents")
    .select("limite_min_mes")
    .eq("workspace_id", workspaceId)
    .eq("tipo", "voz")
    .eq("ativo", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()

  const limiteVoz = await verificarLimiteVoz(supabase, workspaceId)
  if (!limiteVoz.permitido) {
    return NextResponse.json({ erro: limiteVoz.motivo }, { status: 429 })
  }

  if (agenteVoz?.limite_min_mes && agenteVoz.limite_min_mes > 0) {
    const inicioMes = new Date()
    inicioMes.setUTCDate(1)
    inicioMes.setUTCHours(0, 0, 0, 0)
    const { data: usos } = await supabase
      .from("usage_records")
      .select("quantidade, unidade")
      .eq("workspace_id", workspaceId)
      .eq("recurso", "voz_live")
      .gte("created_at", inicioMes.toISOString())
    const minutos = (usos ?? []).reduce((soma, item) => {
      const quantidade = Number(item.quantidade || 0)
      return soma + (item.unidade === "minutos" ? quantidade : quantidade / 60)
    }, 0)
    if (minutos >= agenteVoz.limite_min_mes) {
      return NextResponse.json(
        { erro: "Limite mensal de minutos do agente de voz atingido." },
        { status: 429 }
      )
    }
  }

  const resultados: Array<{ leadId: string; ok: boolean; erro?: string; callId?: string }> = []

  for (const leadId of leadIds) {
    try {
      const { data: lead, error: erroLead } = await supabase
        .from("leads")
        .select("id, name, phone, company, workspace_id")
        .eq("id", leadId)
        .eq("workspace_id", workspaceId)
        .single()
      if (erroLead || !lead) throw new Error("Lead não encontrado")
      if (!lead.phone || !String(lead.phone).replace(/\D/g, "")) {
        throw new Error("Lead sem telefone")
      }
      if (await contatoEstaSuprimido(supabase, workspaceId, "voz", lead.phone)) {
        throw new Error("Contato com opt-out para ligações")
      }

      const resposta = await fetch(`${VOICE_API_URL}/call`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${VOICE_API_TOKEN}`,
        },
        body: JSON.stringify({
          telefone: lead.phone,
          lead_id: lead.id,
          workspace_id: workspaceId,
          nome: lead.name,
          empresa: lead.company || "",
        }),
        signal: AbortSignal.timeout(20000),
      })
      const retorno = await resposta.json().catch(() => null)
      if (!resposta.ok) {
        throw new Error(retorno?.erro || "Falha ao enfileirar ligação")
      }

      await supabase.from("interactions").insert({
        lead_id: lead.id,
        type: "note",
        content: "Ligação com IA enfileirada.",
      })
      resultados.push({ leadId, ok: true, callId: retorno?.callId })
    } catch (erro) {
      resultados.push({
        leadId,
        ok: false,
        erro: erro instanceof Error ? erro.message : "Falha desconhecida",
      })
    }
  }

  const enviados = resultados.filter((item) => item.ok).length
  const falhas = resultados.length - enviados
  return NextResponse.json(
    {
      ok: enviados > 0,
      enviados,
      falhas,
      erro: enviados === 0 ? resultados[0]?.erro || "Nenhuma ligação enfileirada." : undefined,
      resultados,
    },
    { status: enviados > 0 ? 200 : 422 }
  )
}
