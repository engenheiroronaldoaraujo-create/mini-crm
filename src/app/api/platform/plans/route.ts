import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { ehDonoPlataforma } from "@/lib/server/platform"
import type { Database, Json } from "@/lib/supabase/database.types"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const NUMERICOS = [
  "monthly_price_brl",
  "implantation_amount_brl",
  "users_limit",
  "workspaces_limit",
  "funnels_limit",
  "whatsapp_numbers_limit",
  "active_agents_limit",
  "ai_conversations_month",
  "recording_retention_days",
] as const
const BOOLEANOS = [
  "supports_voice",
  "supports_dialer",
  "supports_transfer",
  "supports_roi",
  "supports_full_audit",
  "active",
] as const

export async function PUT(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  if (!(await ehDonoPlataforma(user))) {
    return NextResponse.json({ erro: "Acesso restrito ao proprietário." }, { status: 403 })
  }
  const admin = createAdminClient()
  if (!admin) return NextResponse.json({ erro: "Servidor indisponível." }, { status: 503 })

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }
  const slug = typeof body.slug === "string" ? body.slug : ""
  if (!["essencial", "profissional", "performance"].includes(slug)) {
    return NextResponse.json({ erro: "Plano inválido." }, { status: 400 })
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (typeof body.nome === "string" && body.nome.trim()) patch.nome = body.nome.trim()
  for (const campo of NUMERICOS) {
    if (campo in body) {
      const valor = Number(body[campo])
      if (!Number.isFinite(valor) || valor < 0) {
        return NextResponse.json({ erro: `Valor inválido: ${campo}` }, { status: 400 })
      }
      patch[campo] = campo.includes("price") || campo.includes("amount")
        ? valor
        : Math.round(valor)
    }
  }
  for (const campo of BOOLEANOS) {
    if (campo in body) patch[campo] = Boolean(body[campo])
  }

  const { error } = await admin
    .from("plan_catalog")
    .update(patch as Database["public"]["Tables"]["plan_catalog"]["Update"])
    .eq("slug", slug)
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 })

  await admin.from("platform_audit_log").insert({
    ator: user.id,
    acao: "atualizar_catalogo_plano",
    detalhe: { slug, ...patch } as Json,
  })
  return NextResponse.json({ ok: true })
}
