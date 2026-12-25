import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"

export const dynamic = "force-dynamic"

const TIPOS = ["callback", "extensao", "webrtc"] as const

export async function GET() {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  const { data, error } = await supabase
    .from("transfer_targets")
    .select("*")
    .eq("workspace_id", contexto.workspaceId)
    .order("priority", { ascending: true })
    .order("created_at", { ascending: true })
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 })
  return NextResponse.json({ targets: data ?? [] })
}

export async function POST(request: Request) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto?.podeEditar) {
    return NextResponse.json({ erro: "Sem permissão para configurar destinos." }, { status: 403 })
  }
  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }
  const tipo = String(body.tipo ?? "").trim()
  const rotulo = typeof body.rotulo === "string" ? body.rotulo.trim() : ""
  const destino = typeof body.destino === "string" ? body.destino.trim() : ""
  if (!TIPOS.includes(tipo as (typeof TIPOS)[number]) || !rotulo || !destino) {
    return NextResponse.json({ erro: "Informe tipo, rótulo e destino." }, { status: 400 })
  }
  if (tipo === "extensao" && !/^[0-9*+#]+$/.test(destino)) {
    return NextResponse.json({ erro: "Extensão inválida. Use apenas dígitos, * ou #." }, { status: 400 })
  }
  if (tipo === "webrtc" && !/^[a-z0-9._-]+$/i.test(destino)) {
    return NextResponse.json({ erro: "Usuário WebRTC inválido." }, { status: 400 })
  }
  if (tipo === "callback" && destino.replace(/\D/g, "").length < 10) {
    return NextResponse.json({ erro: "Informe um telefone válido para callback." }, { status: 400 })
  }

  const prioridade = Number(body.priority)
  const { data, error } = await supabase
    .from("transfer_targets")
    .insert({
      workspace_id: contexto.workspaceId,
      tipo,
      rotulo: rotulo.slice(0, 120),
      destino: destino.slice(0, 200),
      user_id:
        typeof body.userId === "string" && /^[0-9a-f-]{36}$/i.test(body.userId)
          ? body.userId
          : null,
      endpoint_name:
        typeof body.endpointName === "string" && body.endpointName.trim()
          ? body.endpointName.trim().slice(0, 100)
          : null,
      priority: Number.isFinite(prioridade) ? Math.round(prioridade) : 100,
      active: body.active === undefined ? true : Boolean(body.active),
    })
    .select("*")
    .single()
  if (error || !data) {
    return NextResponse.json({ erro: error?.message || "Falha ao criar destino." }, { status: 500 })
  }
  return NextResponse.json({ ok: true, target: data })
}

export async function DELETE(request: Request) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto?.podeEditar) {
    return NextResponse.json({ erro: "Sem permissão para remover destinos." }, { status: 403 })
  }
  const id = new URL(request.url).searchParams.get("id")
  if (!id) return NextResponse.json({ erro: "Informe o destino." }, { status: 400 })
  const { error } = await supabase
    .from("transfer_targets")
    .delete()
    .eq("id", id)
    .eq("workspace_id", contexto.workspaceId)
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
