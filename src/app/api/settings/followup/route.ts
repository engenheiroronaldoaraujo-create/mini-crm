import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"
import { obterConfigFollowUp } from "@/lib/server/followup"

export const dynamic = "force-dynamic"

async function autorizar() {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) return { erro: "Não autenticado.", status: 401 } as const
  if (!contexto.podeGerenciar) {
    return { erro: "Somente proprietário ou administrador pode configurar." , status: 403 } as const
  }
  return { supabase, contexto } as const
}

export async function GET() {
  const auth = await autorizar()
  if ("erro" in auth) {
    return NextResponse.json({ erro: auth.erro }, { status: auth.status })
  }
  const config = await obterConfigFollowUp(auth.supabase, auth.contexto.workspaceId)
  return NextResponse.json(config)
}

export async function PUT(request: Request) {
  const auth = await autorizar()
  if ("erro" in auth) {
    return NextResponse.json({ erro: auth.erro }, { status: auth.status })
  }
  let corpo: Record<string, unknown>
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const inactivity = Number(
    corpo.inactivity_minutes ?? corpo.followup_inactivity_minutes ?? 30
  )
  const interval = Number(
    corpo.interval_hours ?? corpo.followup_interval_hours ?? 24
  )
  const maxAttempts = Number(
    corpo.max_attempts ?? corpo.followup_max_attempts ?? 2
  )
  const template = String(
    corpo.template ?? corpo.followup_template ?? "Olá, ficou alguma dúvida?"
  ).trim()
  const enabled = Boolean(corpo.enabled ?? corpo.followup_enabled)
  const businessHoursOnly = Boolean(
    corpo.business_hours_only ?? corpo.followup_business_hours_only
  )

  if (!Number.isInteger(inactivity) || inactivity < 5 || inactivity > 1440) {
    return NextResponse.json({ erro: "Inatividade deve ser entre 5 e 1440 minutos." }, { status: 400 })
  }
  if (!Number.isInteger(interval) || interval < 1 || interval > 720) {
    return NextResponse.json({ erro: "Intervalo deve ser entre 1 e 720 horas." }, { status: 400 })
  }
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 5) {
    return NextResponse.json({ erro: "Tentativas deve ser entre 1 e 5." }, { status: 400 })
  }
  if (!template || template.length > 1000) {
    return NextResponse.json({ erro: "Informe um template com até 1000 caracteres." }, { status: 400 })
  }

  const { error } = await auth.supabase.from("workspace_settings").upsert(
    {
      workspace_id: auth.contexto.workspaceId,
      followup_enabled: enabled,
      followup_inactivity_minutes: inactivity,
      followup_interval_hours: interval,
      followup_max_attempts: maxAttempts,
      followup_business_hours_only: businessHoursOnly,
      followup_template: template,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "workspace_id" }
  )
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 })
  return NextResponse.json(await obterConfigFollowUp(auth.supabase, auth.contexto.workspaceId))
}
