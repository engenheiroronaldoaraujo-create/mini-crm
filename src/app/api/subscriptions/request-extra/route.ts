import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { obterContextoUsuario } from "@/lib/server/workspace"
import type { Json } from "@/lib/supabase/database.types"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const EXTRAS_PERMITIDOS = new Set([
  "pacote_conversas",
  "whatsapp_adicional",
  "usuario_adicional",
  "agente_adicional",
  "workspace_adicional",
])

export async function POST(request: Request) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  if (!contexto.podeGerenciar) {
    return NextResponse.json(
      { erro: "Somente proprietário ou administrador pode solicitar extras." },
      { status: 403 }
    )
  }
  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json({ erro: "Servidor indisponível." }, { status: 503 })
  }

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }
  const tipo = typeof body.tipo === "string" ? body.tipo : ""
  const quantidade = Math.max(1, Math.round(Number(body.quantidade ?? 1)) || 1)
  if (!EXTRAS_PERMITIDOS.has(tipo)) {
    return NextResponse.json({ erro: "Extra inválido." }, { status: 400 })
  }

  const detalhe = {
    workspace_id: contexto.workspaceId,
    tipo,
    quantidade,
    status: "solicitado",
  } as Json

  const [plataforma, workspace] = await Promise.all([
    admin.from("platform_audit_log").insert({
      ator: contexto.userId,
      acao: "solicitar_extra",
      detalhe,
    }),
    admin.from("audit_log").insert({
      workspace_id: contexto.workspaceId,
      ator: contexto.userId,
      acao: "solicitar_extra",
      entidade: "assinatura",
      entidade_id: contexto.workspaceId,
      detalhe,
    }),
  ])
  if (plataforma.error || workspace.error) {
    console.error("[subscriptions/request-extra]", {
      plataforma: plataforma.error?.message,
      workspace: workspace.error?.message,
    })
    return NextResponse.json(
      { erro: "Não foi possível registrar a solicitação." },
      { status: 500 }
    )
  }
  return NextResponse.json({ ok: true })
}
