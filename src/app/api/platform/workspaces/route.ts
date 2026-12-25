import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { ehDonoPlataforma } from "@/lib/server/platform"
import type { Json } from "@/lib/supabase/database.types"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function PATCH(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  if (!(await ehDonoPlataforma(user))) {
    return NextResponse.json(
      { erro: "Acesso restrito ao proprietário da plataforma." },
      { status: 403 }
    )
  }
  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json(
      { erro: "Servidor sem credenciais administrativas." },
      { status: 503 }
    )
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const workspaceId = String(body.workspaceId ?? "").trim()
  const monthlyAiCostUsd = Number(body.monthlyAiCostUsd)
  const monthlyVoiceMinutes = Number(body.monthlyVoiceMinutes)
  const monthlyMessages = Number(body.monthlyMessages)
  const recordingRetentionDays = Number(body.recordingRetentionDays)

  if (!/^[0-9a-f-]{36}$/i.test(workspaceId)) {
    return NextResponse.json({ erro: "Workspace inválido." }, { status: 400 })
  }
  if (
    !Number.isFinite(monthlyAiCostUsd) ||
    monthlyAiCostUsd < 0 ||
    monthlyAiCostUsd > 1000000 ||
    !Number.isFinite(monthlyVoiceMinutes) ||
    monthlyVoiceMinutes < 0 ||
    monthlyVoiceMinutes > 1000000 ||
    !Number.isFinite(monthlyMessages) ||
    monthlyMessages < 0 ||
    monthlyMessages > 10000000 ||
    !Number.isFinite(recordingRetentionDays) ||
    recordingRetentionDays < 1 ||
    recordingRetentionDays > 3650
  ) {
    return NextResponse.json({ erro: "Franquias inválidas." }, { status: 400 })
  }

  const { data: workspace } = await admin
    .from("workspaces")
    .select("id, nome")
    .eq("id", workspaceId)
    .maybeSingle()
  if (!workspace) {
    return NextResponse.json({ erro: "Workspace não encontrado." }, { status: 404 })
  }

  const { error } = await admin.from("workspace_settings").upsert(
    {
      workspace_id: workspaceId,
      monthly_ai_cost_usd: monthlyAiCostUsd,
      monthly_voice_minutes: monthlyVoiceMinutes,
      monthly_messages: monthlyMessages,
      recording_retention_days: recordingRetentionDays,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "workspace_id" }
  )
  if (error) {
    console.error("[platform/workspaces] falha ao salvar:", error.message)
    return NextResponse.json(
      { erro: "Não foi possível atualizar as franquias do workspace." },
      { status: 500 }
    )
  }

  await admin.from("platform_audit_log").insert({
    ator: user.id,
    acao: "atualizar_franquias_workspace",
    detalhe: {
      workspace_id: workspaceId,
      workspace: workspace.nome,
      monthly_ai_cost_usd: monthlyAiCostUsd,
      monthly_voice_minutes: monthlyVoiceMinutes,
      monthly_messages: monthlyMessages,
      recording_retention_days: recordingRetentionDays,
    } as Json,
  })

  return NextResponse.json({ ok: true })
}
