import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"
import { obterConfigFollowUp } from "@/lib/server/followup"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }

  const leadId = params.id
  if (!leadId) {
    return NextResponse.json({ erro: "Lead inválido." }, { status: 400 })
  }

  const { data: lead } = await supabase
    .from("leads")
    .select("id, status")
    .eq("id", leadId)
    .eq("workspace_id", contexto.workspaceId)
    .maybeSingle()
  if (!lead) {
    return NextResponse.json({ erro: "Lead não encontrado." }, { status: 404 })
  }

  const [config, inscricaoRes, eventosRes] = await Promise.all([
    obterConfigFollowUp(supabase, contexto.workspaceId),
    supabase
      .from("lead_followups")
      .select(
        "id, status, attempts, next_attempt_at, started_at, last_attempt_at, last_inbound_at, last_error, paused_reason, updated_at"
      )
      .eq("workspace_id", contexto.workspaceId)
      .eq("lead_id", leadId)
      .maybeSingle(),
    supabase
      .from("lead_followup_events")
      .select("id, tipo, detalhe, created_at")
      .eq("workspace_id", contexto.workspaceId)
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false })
      .limit(50),
  ])

  return NextResponse.json({
    leadStatus: lead.status,
    config,
    inscricao: inscricaoRes.data ?? null,
    eventos: eventosRes.data ?? [],
  })
}
