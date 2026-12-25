import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const EVENTOS_PERMITIDOS = new Set([
  "page_view",
  "cta_click",
  "whatsapp_click",
  "demo_form_start",
  "chat_demo_interaction",
])

function texto(valor: unknown, max = 200): string {
  return typeof valor === "string" ? valor.trim().slice(0, max) : ""
}

export async function POST(request: Request) {
  const admin = createAdminClient()
  if (!admin) return NextResponse.json({ ok: false }, { status: 503 })

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const eventType = texto(body.eventType, 60)
  if (!EVENTOS_PERMITIDOS.has(eventType)) {
    return NextResponse.json({ erro: "Evento inválido." }, { status: 400 })
  }

  const metadata =
    body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata)
      ? (body.metadata as Record<string, unknown>)
      : {}

  const { error } = await admin.from("landing_events").insert({
    event_type: eventType,
    path: texto(body.path, 200) || "/",
    utm_source: texto(body.utmSource, 120) || null,
    utm_medium: texto(body.utmMedium, 120) || null,
    utm_campaign: texto(body.utmCampaign, 200) || null,
    metadata: JSON.parse(JSON.stringify(metadata)),
  })
  if (error) {
    console.error("[landing/events] falha ao gravar:", error.message)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
