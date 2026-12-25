import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"
import {
  contarConversasIA,
  obterLimitesEfetivos,
} from "@/lib/server/plans"

export const dynamic = "force-dynamic"

export async function GET() {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  const workspaceId = contexto.workspaceId

  const { assinatura, plano, limites } = await obterLimitesEfetivos(
    supabase,
    workspaceId
  )

  const desde =
    assinatura?.current_period_start ??
    new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString()

  const [membros, funis, numeros, agentes, onboarding] = await Promise.all([
    supabase
      .from("workspace_members")
      .select("user_id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("active", true),
    supabase
      .from("pipelines")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId),
    supabase
      .from("whatsapp_instances")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("ativo", true),
    supabase
      .from("ai_agents")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("ativo", true),
    supabase
      .from("onboarding_progress")
      .select("*")
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
  ])

  const conversasIA = await contarConversasIA(supabase, workspaceId, desde)

  return NextResponse.json({
    assinatura: assinatura ?? null,
    plano: plano ?? null,
    limites: limites ?? null,
    uso: {
      users: membros.count ?? 0,
      funnels: funis.count ?? 0,
      whatsapp_numbers: numeros.count ?? 0,
      active_agents: agentes.count ?? 0,
      ai_conversations: conversasIA,
    },
    onboarding: onboarding.data ?? null,
  })
}
