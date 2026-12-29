import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"

export const dynamic = "force-dynamic"

async function autorizar() {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) return { erro: "Não autenticado.", status: 401 } as const
  if (!contexto.podeGerenciar) {
    return {
      erro: "Somente proprietário ou administrador pode configurar.",
      status: 403,
    } as const
  }
  return { supabase, contexto } as const
}

async function lerConfig(
  supabase: Awaited<ReturnType<typeof createClient>>,
  workspaceId: string
) {
  const { data } = await supabase
    .from("workspace_settings")
    .select("ai_only_new_contacts")
    .eq("workspace_id", workspaceId)
    .maybeSingle()
  return { enabled: Boolean(data?.ai_only_new_contacts) }
}

export async function GET() {
  const auth = await autorizar()
  if ("erro" in auth) {
    return NextResponse.json({ erro: auth.erro }, { status: auth.status })
  }
  return NextResponse.json(await lerConfig(auth.supabase, auth.contexto.workspaceId))
}

export async function PUT(request: Request) {
  const auth = await autorizar()
  if ("erro" in auth) {
    return NextResponse.json({ erro: auth.erro }, { status: auth.status })
  }
  let corpo: { enabled?: boolean; ai_only_new_contacts?: boolean }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }
  const enabled = Boolean(
    corpo.enabled ?? corpo.ai_only_new_contacts ?? false
  )
  const workspaceId = auth.contexto.workspaceId

  const atual = await lerConfig(auth.supabase, workspaceId)
  let leadsPausados = 0

  // Ao ligar o modo, pausa a IA de quem já está na lista. Se já estava
  // ligado, não mexe nos leads que o usuário reativou manualmente.
  if (enabled && !atual.enabled) {
    const { data: pausados, error: erroPausa } = await auth.supabase
      .from("leads")
      .update({ ai_mode: "paused" })
      .eq("workspace_id", workspaceId)
      .eq("ai_mode", "active")
      .select("id")
    if (erroPausa) {
      return NextResponse.json({ erro: erroPausa.message }, { status: 500 })
    }
    leadsPausados = pausados?.length ?? 0
  }

  const { error } = await auth.supabase.from("workspace_settings").upsert(
    {
      workspace_id: workspaceId,
      ai_only_new_contacts: enabled,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "workspace_id" }
  )
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 })

  return NextResponse.json({
    enabled,
    leads_pausados: leadsPausados,
  })
}
