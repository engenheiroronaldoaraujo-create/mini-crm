import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"
import { gravarAuditoriaAgente } from "@/services/agent/audit"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const MODOS = ["active", "paused", "human_only"] as const
type ModoIA = (typeof MODOS)[number]

const DESCRICAO_MODO: Record<ModoIA, string> = {
  active: "IA reativada",
  paused: "IA pausada",
  human_only: "Atendimento humano",
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  if (!contexto.podeEditar) {
    return NextResponse.json(
      { erro: "Seu papel não permite alterar o controle da IA." },
      { status: 403 }
    )
  }

  const leadId = params.id
  if (!leadId) {
    return NextResponse.json({ erro: "Lead inválido." }, { status: 400 })
  }

  let corpo: { ai_mode?: string; reason?: string }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const novoModo = corpo.ai_mode
  if (!novoModo || !MODOS.includes(novoModo as ModoIA)) {
    return NextResponse.json(
      { erro: "ai_mode deve ser active, paused ou human_only." },
      { status: 400 }
    )
  }
  const modo = novoModo as ModoIA

  const { data: lead, error: erroLead } = await supabase
    .from("leads")
    .select("id, name, ai_mode")
    .eq("id", leadId)
    .eq("workspace_id", contexto.workspaceId)
    .maybeSingle()
  if (erroLead || !lead) {
    return NextResponse.json({ erro: "Lead não encontrado." }, { status: 404 })
  }

  const modoAnterior = (lead.ai_mode as ModoIA) || "active"
  if (modoAnterior === modo) {
    return NextResponse.json({
      ok: true,
      ai_mode: modo,
      conversas_afetadas: 0,
    })
  }

  const { error: erroUpdate } = await supabase
    .from("leads")
    .update({ ai_mode: modo })
    .eq("id", leadId)
    .eq("workspace_id", contexto.workspaceId)
  if (erroUpdate) {
    console.error("[leads/ai-mode] falha ao atualizar lead:", erroUpdate.message)
    return NextResponse.json(
      { erro: "Não foi possível atualizar o controle da IA." },
      { status: 500 }
    )
  }

  // Sincroniza conversas do lead para o gate do orquestrador:
  // paused/human_only fecham a resposta automática; active reabre as que
  // estavam pendentes com a IA (responsavel = 'ai').
  let conversasAfetadas = 0
  if (modo === "active") {
    const { data: atualizadas } = await supabase
      .from("conversations")
      .update({ status: "aberta" })
      .eq("workspace_id", contexto.workspaceId)
      .eq("lead_id", leadId)
      .eq("responsavel", "ai")
      .eq("status", "pendente")
      .select("id")
    conversasAfetadas = atualizadas?.length ?? 0
  } else {
    const { data: atualizadas } = await supabase
      .from("conversations")
      .update({ status: "pendente" })
      .eq("workspace_id", contexto.workspaceId)
      .eq("lead_id", leadId)
      .eq("status", "aberta")
      .select("id")
    conversasAfetadas = atualizadas?.length ?? 0
  }

  await gravarAuditoriaAgente(supabase, {
    workspaceId: contexto.workspaceId,
    leadId,
    actorType: "human",
    action: "ai_mode_changed",
    reason:
      corpo.reason?.trim() ||
      `${DESCRICAO_MODO[modo]} manualmente para ${lead.name || "lead"}.`,
    payload: {
      de: modoAnterior,
      para: modo,
      conversas_afetadas: conversasAfetadas,
      ator_user_id: contexto.userId,
    },
  })

  return NextResponse.json({
    ok: true,
    ai_mode: modo,
    conversas_afetadas: conversasAfetadas,
  })
}
