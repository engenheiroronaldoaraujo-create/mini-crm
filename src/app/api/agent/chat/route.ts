import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"
import { processarMensagemOperador } from "@/services/agent/operator"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET() {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }

  const [mensagensResult, pendentesResult] = await Promise.all([
    supabase
      .from("agent_operator_messages")
      .select("id, role, content, metadata, created_at")
      .eq("workspace_id", contexto.workspaceId)
      .eq("user_id", contexto.userId)
      .order("created_at", { ascending: true })
      .limit(200),
    supabase
      .from("agent_operator_pending_actions")
      .select("id, lead_id, tool_name, summary, expires_at, created_at")
      .eq("workspace_id", contexto.workspaceId)
      .eq("user_id", contexto.userId)
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: true }),
  ])

  if (mensagensResult.error) {
    console.error(
      "[agent/chat] leitura do histórico:",
      mensagensResult.error.message
    )
    return NextResponse.json(
      { erro: "Falha ao carregar o histórico do copiloto." },
      { status: 500 }
    )
  }

  return NextResponse.json({
    messages: mensagensResult.data ?? [],
    pendingActions: pendentesResult.data ?? [],
  })
}

export async function POST(request: Request) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  if (!contexto.podeEditar) {
    return NextResponse.json(
      { erro: "Seu papel não permite usar o copiloto para executar ações." },
      { status: 403 }
    )
  }

  let corpo: { message?: string; leadId?: string | null }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const message = (corpo.message ?? "").trim()
  if (!message) {
    return NextResponse.json({ erro: "Informe uma mensagem." }, { status: 400 })
  }
  if (message.length > 4000) {
    return NextResponse.json(
      { erro: "A mensagem excede o limite de 4.000 caracteres." },
      { status: 400 }
    )
  }

  const leadId =
    typeof corpo.leadId === "string" && corpo.leadId.trim()
      ? corpo.leadId.trim()
      : null
  if (leadId) {
    const { data: lead } = await supabase
      .from("leads")
      .select("id")
      .eq("id", leadId)
      .eq("workspace_id", contexto.workspaceId)
      .maybeSingle()
    if (!lead) {
      return NextResponse.json(
        { erro: "Lead em contexto não encontrado neste workspace." },
        { status: 404 }
      )
    }
  }

  try {
    const resultado = await processarMensagemOperador({
      workspaceId: contexto.workspaceId,
      userId: contexto.userId,
      message,
      leadId,
    })
    return NextResponse.json({ ok: true, ...resultado })
  } catch (erro) {
    console.error("[agent/chat] falha ao processar mensagem:", erro)
    const mensagem =
      erro instanceof Error ? erro.message : "Falha ao processar mensagem."
    return NextResponse.json({ erro: mensagem }, { status: 500 })
  }
}
