import { NextResponse } from "next/server"
import { orquestrarAgente } from "@/services/agent/orchestrator"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

function tokenValido(request: Request): boolean {
  const esperado = process.env.VOICE_API_TOKEN || ""
  if (!esperado) return false
  const cabecalho = request.headers.get("authorization") || ""
  const token = cabecalho.startsWith("Bearer ")
    ? cabecalho.slice(7).trim()
    : request.headers.get("x-voice-token") || ""
  return token === esperado
}

/**
 * Entrada interna de eventos normalizados de outros canais (ex.: serviço de
 * voz chamando ao finalizar ligação). Autenticada com VOICE_API_TOKEN.
 */
export async function POST(request: Request) {
  if (!process.env.VOICE_API_TOKEN) {
    return NextResponse.json(
      { erro: "Integração de voz não configurada no servidor." },
      { status: 503 }
    )
  }
  if (!tokenValido(request)) {
    return NextResponse.json({ erro: "Token inválido." }, { status: 401 })
  }

  let corpo: {
    workspaceId?: string
    leadId?: string | null
    eventType?: string
    eventKey?: string | null
    callId?: string | null
    summary?: string | null
    transcript?: string | null
    outcome?: string | null
    durationSeconds?: number | null
  }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const workspaceId = corpo.workspaceId?.trim()
  const eventType = corpo.eventType?.trim()
  if (!workspaceId) {
    return NextResponse.json({ erro: "workspaceId obrigatório." }, { status: 400 })
  }
  if (!eventType) {
    return NextResponse.json({ erro: "eventType obrigatório." }, { status: 400 })
  }
  if (eventType !== "call_completed") {
    return NextResponse.json(
      { erro: "eventType não suportado por esta entrada." },
      { status: 400 }
    )
  }

  const leadId = corpo.leadId?.trim() || null
  const callId = corpo.callId?.trim() || null
  const eventKey =
    corpo.eventKey?.trim() ||
    (callId ? `voice:call_completed:${callId}` : null)

  try {
    const resultado = await orquestrarAgente({
      tenantId: workspaceId,
      leadId,
      channel: "voice",
      eventType: "call_completed",
      eventKey,
      audioTranscript: corpo.transcript ?? null,
      messageContent: corpo.summary ?? null,
      payload: {
        callId,
        summary: corpo.summary ?? null,
        transcript: corpo.transcript ?? null,
        outcome: corpo.outcome ?? null,
        durationSeconds: corpo.durationSeconds ?? null,
      },
    })
    return NextResponse.json({
      ok: true,
      skipped: resultado.skipped,
      skipReason: resultado.skipReason,
      duplicate: resultado.duplicate ?? false,
      toolsExecuted: resultado.toolsExecuted,
    })
  } catch (erro) {
    console.error("[agent/events] falha ao processar evento:", erro)
    return NextResponse.json(
      { erro: "Falha ao processar o evento." },
      { status: 500 }
    )
  }
}
