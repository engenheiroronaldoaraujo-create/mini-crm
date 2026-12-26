import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"

export const dynamic = "force-dynamic"

/** Informa se já existe administrador configurado pelo painel. */
export async function GET() {
  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json({ erro: "Servidor indisponível." }, { status: 503 })
  }
  const { data, error } = await admin
    .from("platform_admins")
    .select("user_id")
    .eq("origem", "painel")
    .limit(1)
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 })
  return NextResponse.json({ configurado: (data ?? []).length > 0 })
}

/**
 * Configuração inicial do primeiro administrador da plataforma pelo painel.
 * Só é permitida quando não existe nenhum administrador origem='painel'.
 * Não usa e-mail fixo nem UUID de workspace hardcoded.
 */
export async function POST() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ erro: "Faça login para continuar." }, { status: 401 })
  }
  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json({ erro: "Servidor indisponível." }, { status: 503 })
  }

  const { data: existentes, error: erroLeitura } = await admin
    .from("platform_admins")
    .select("user_id, origem")
  if (erroLeitura) {
    return NextResponse.json({ erro: erroLeitura.message }, { status: 500 })
  }
  const jaConfigurado = (existentes ?? []).some((item) => item.origem === "painel")
  if (jaConfigurado) {
    return NextResponse.json(
      { erro: "A plataforma já possui administrador configurado." },
      { status: 409 }
    )
  }

  const { error } = await admin.from("platform_admins").upsert(
    {
      user_id: user.id,
      email: (user.email || "").toLowerCase() || null,
      origem: "painel",
    },
    { onConflict: "user_id" }
  )
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 })

  await admin.from("platform_audit_log").insert({
    ator: user.id,
    acao: "configurar_primeiro_admin_plataforma",
    detalhe: { email: user.email ?? null },
  })
  return NextResponse.json({ ok: true })
}
