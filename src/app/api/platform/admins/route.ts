import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { ehDonoPlataforma } from "@/lib/server/platform"

export const dynamic = "force-dynamic"

async function autorizar() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { erro: "Não autenticado.", status: 401 } as const
  if (!(await ehDonoPlataforma(user))) {
    return { erro: "Acesso restrito ao proprietário.", status: 403 } as const
  }
  const admin = createAdminClient()
  if (!admin) return { erro: "Servidor indisponível.", status: 503 } as const
  return { admin, user } as const
}

/** Lista administradores da plataforma configurados pelo painel ou legados. */
export async function GET() {
  const auth = await autorizar()
  if ("erro" in auth) {
    return NextResponse.json({ erro: auth.erro }, { status: auth.status })
  }
  const { admin } = auth
  const { data, error } = await admin
    .from("platform_admins")
    .select("user_id, email, origem, created_at")
    .order("created_at", { ascending: true })
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 })
  return NextResponse.json({
    admins: data ?? [],
    painelCount: (data ?? []).filter((item) => item.origem === "painel").length,
  })
}

async function buscarUsuarioPorEmail(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  email: string
) {
  let page = 1
  for (;;) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 500,
    })
    if (error) throw error
    const encontrado = data.users.find(
      (u) => (u.email || "").toLowerCase() === email
    )
    if (encontrado) return encontrado
    if (data.users.length < 500) return null
    page++
  }
}

/** Adiciona administrador da plataforma por e-mail de conta já cadastrada. */
export async function POST(request: Request) {
  const auth = await autorizar()
  if ("erro" in auth) {
    return NextResponse.json({ erro: auth.erro }, { status: auth.status })
  }
  const { admin, user } = auth

  let corpo: { email?: string }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }
  const email = (corpo.email || "").trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ erro: "Informe um e-mail válido." }, { status: 400 })
  }

  try {
    const encontrado = await buscarUsuarioPorEmail(admin, email)
    if (!encontrado) {
      return NextResponse.json(
        { erro: "Nenhuma conta cadastrada com esse e-mail. Peça para a pessoa criar conta primeiro." },
        { status: 404 }
      )
    }
    const { error } = await admin.from("platform_admins").upsert(
      {
        user_id: encontrado.id,
        email,
        origem: "painel",
      },
      { onConflict: "user_id" }
    )
    if (error) throw error
    await admin.from("platform_audit_log").insert({
      ator: user.id,
      acao: "adicionar_admin_plataforma",
      detalhe: { email },
    })
    return NextResponse.json({ ok: true, user_id: encontrado.id, email })
  } catch (erro: any) {
    return NextResponse.json(
      { erro: erro.message || "Falha ao adicionar administrador." },
      { status: 500 }
    )
  }
}

/** Remove administrador da plataforma (nunca deixa zero admins no painel). */
export async function DELETE(request: Request) {
  const auth = await autorizar()
  if ("erro" in auth) {
    return NextResponse.json({ erro: auth.erro }, { status: auth.status })
  }
  const { admin, user } = auth
  const userId = new URL(request.url).searchParams.get("userId")?.trim() || ""
  if (!userId) {
    return NextResponse.json({ erro: "Informe o usuário." }, { status: 400 })
  }

  const { data: todos } = await admin
    .from("platform_admins")
    .select("user_id, origem")
  const painelAdmins = (todos ?? []).filter((item) => item.origem === "painel")
  if (painelAdmins.length <= 1 && painelAdmins[0]?.user_id === userId) {
    return NextResponse.json(
      { erro: "Não é possível remover o último administrador da plataforma." },
      { status: 400 }
    )
  }

  const { error } = await admin
    .from("platform_admins")
    .delete()
    .eq("user_id", userId)
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 })
  await admin.from("platform_audit_log").insert({
    ator: user.id,
    acao: "remover_admin_plataforma",
    detalhe: { user_id: userId },
  })
  return NextResponse.json({ ok: true })
}
