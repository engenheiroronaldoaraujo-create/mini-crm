import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const VOICE_API_URL = (process.env.VOICE_API_URL || "").replace(/\/$/, "")
const VOICE_API_TOKEN = process.env.VOICE_API_TOKEN || ""

export async function GET() {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })

  const [campanhas, itens, worker] = await Promise.all([
    supabase
      .from("call_campaigns")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", contexto.workspaceId)
      .eq("status", "active"),
    supabase
      .from("call_campaign_leads")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", contexto.workspaceId)
      .in("status", ["pending", "scheduled", "dialing"]),
    VOICE_API_URL && VOICE_API_TOKEN
      ? fetch(`${VOICE_API_URL}/health`, {
          headers: { Authorization: `Bearer ${VOICE_API_TOKEN}` },
          signal: AbortSignal.timeout(8000),
          cache: "no-store",
        })
          .then(async (resposta) => {
            if (!resposta.ok) return null
            return (await resposta.json().catch(() => null)) as Record<string, unknown> | null
          })
          .catch(() => null)
      : Promise.resolve(null),
  ])

  return NextResponse.json({
    configured: Boolean(VOICE_API_URL && VOICE_API_TOKEN),
    activeCampaigns: campanhas.count ?? 0,
    pendingLeads: itens.count ?? 0,
    worker,
  })
}
