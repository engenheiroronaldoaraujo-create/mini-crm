import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import {
  enviarTextoWhatsApp,
  evolutionConfigurada,
} from "@/lib/whatsapp/evolution"
import { obterContextoUsuario } from "@/lib/server/workspace"
import { contatoEstaSuprimido } from "@/lib/server/optout"
import { verificarLimiteMensagens } from "@/lib/server/quota"

const EVOLUTION_INSTANCE =
  process.env.FLUANA_EVOLUTION_INSTANCE || process.env.EVOLUTION_INSTANCE || ""
const WORKSPACE_LEGADO =
  process.env.FLUANA_WORKSPACE_ID || process.env.UANA_WORKSPACE_ID || ""

export async function POST(request: Request) {
  if (!evolutionConfigurada()) {
    return NextResponse.json(
      { erro: "Integração WhatsApp não configurada no servidor." },
      { status: 503 }
    )
  }

  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  if (!contexto.podeEditar) {
    return NextResponse.json(
      { erro: "Seu papel não permite enviar mensagens." },
      { status: 403 }
    )
  }

  let corpo: { conversationId?: string; texto?: string }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const conversationId = corpo.conversationId
  const texto = (corpo.texto ?? "").trim()
  if (!conversationId || !texto) {
    return NextResponse.json(
      { erro: "Informe a conversa e o texto." },
      { status: 400 }
    )
  }
  if (texto.length > 4000) {
    return NextResponse.json(
      { erro: "A mensagem excede o limite de 4.000 caracteres." },
      { status: 400 }
    )
  }

  const { data: conversa, error: erroConversa } = await supabase
    .from("conversations")
    .select("id, workspace_id, contato, instancia, status, canal")
    .eq("id", conversationId)
    .eq("workspace_id", contexto.workspaceId)
    .single()

  if (erroConversa || !conversa) {
    return NextResponse.json({ erro: "Conversa não encontrada." }, { status: 404 })
  }
  if (conversa.canal !== "whatsapp") {
    return NextResponse.json(
      { erro: "Este canal ainda não possui envio integrado." },
      { status: 400 }
    )
  }
  if (conversa.status === "encerrada") {
    return NextResponse.json({ erro: "Conversa encerrada." }, { status: 409 })
  }

  if (
    await contatoEstaSuprimido(
      supabase,
      contexto.workspaceId,
      "whatsapp",
      conversa.contato
    )
  ) {
    return NextResponse.json(
      { erro: "Contato com opt-out: envio bloqueado." },
      { status: 403 }
    )
  }

  const limite = await verificarLimiteMensagens(supabase, contexto.workspaceId)
  if (!limite.permitido) {
    return NextResponse.json({ erro: limite.motivo }, { status: 429 })
  }

  let instancia: string | null = null
  if (conversa.instancia) {
    const { data: conexao } = await supabase
      .from("whatsapp_instances")
      .select("instancia")
      .eq("workspace_id", contexto.workspaceId)
      .eq("instancia", conversa.instancia)
      .eq("ativo", true)
      .maybeSingle()
    instancia = conexao?.instancia ?? null
  }

  const legadoPermitido =
    WORKSPACE_LEGADO === contexto.workspaceId &&
    Boolean(EVOLUTION_INSTANCE) &&
    (!conversa.instancia || conversa.instancia === EVOLUTION_INSTANCE)

  if (!instancia && legadoPermitido) {
    instancia = EVOLUTION_INSTANCE || null
  }

  if (!instancia) {
    return NextResponse.json(
      { erro: "Instância de WhatsApp não autorizada para este workspace." },
      { status: 403 }
    )
  }

  // Registra a intenção antes do efeito externo. A RLS valida permissão e
  // workspace antes de qualquer chamada à Evolution.
  const idLocal = crypto.randomUUID()
  const { data: registro, error: erroInsert } = await supabase
    .from("conversation_messages")
    .insert({
      workspace_id: contexto.workspaceId,
      conversation_id: conversationId,
      message_id: idLocal,
      direcao: "saida",
      tipo: "texto",
      conteudo: texto,
      delivery_status: "pending",
    })
    .select("id")
    .single()

  if (erroInsert || !registro) {
    return NextResponse.json(
      { erro: "Não foi possível registrar a mensagem antes do envio." },
      { status: 500 }
    )
  }

  let messageId: string
  try {
    messageId = await enviarTextoWhatsApp(instancia, conversa.contato, texto)
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : "Falha ao enviar pelo WhatsApp."
    await supabase
      .from("conversation_messages")
      .update({
        delivery_status: "failed",
        delivery_error: mensagem.slice(0, 500),
        updated_at: new Date().toISOString(),
      })
      .eq("id", registro.id)
      .eq("workspace_id", contexto.workspaceId)
    return NextResponse.json({ erro: mensagem }, { status: 502 })
  }

  const { error: erroUpdate } = await supabase
    .from("conversation_messages")
    .update({
      message_id: messageId,
      delivery_status: "sent",
      delivery_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", registro.id)
    .eq("workspace_id", contexto.workspaceId)

  if (erroUpdate) {
    return NextResponse.json(
      { erro: "Mensagem enviada, mas o status não foi confirmado no CRM." },
      { status: 500 }
    )
  }

  return NextResponse.json({ ok: true, messageId })
}
