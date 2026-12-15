import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

const EVOLUTION_URL = process.env.EVOLUTION_URL
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY
const EVOLUTION_INSTANCE = process.env.EVOLUTION_INSTANCE || "uana"

export async function POST(request: Request) {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) {
    return NextResponse.json(
      { erro: "Integração WhatsApp não configurada no servidor." },
      { status: 503 }
    )
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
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

  const { data: conversa, error: erroConversa } = await (supabase as any)
    .from("conversations")
    .select("id, workspace_id, contato, instancia, status")
    .eq("id", conversationId)
    .single()

  if (erroConversa || !conversa) {
    return NextResponse.json({ erro: "Conversa não encontrada." }, { status: 404 })
  }
  if (conversa.status === "encerrada") {
    return NextResponse.json({ erro: "Conversa encerrada." }, { status: 409 })
  }

  const instancia = conversa.instancia || EVOLUTION_INSTANCE

  try {
    const resposta = await fetch(
      `${EVOLUTION_URL.replace(/\/$/, "")}/message/sendText/${encodeURIComponent(instancia)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: EVOLUTION_API_KEY,
        },
        body: JSON.stringify({
          number: conversa.contato,
          text: texto,
        }),
        signal: AbortSignal.timeout(15000),
      }
    )

    const retorno = await resposta.json().catch(() => null)
    if (!resposta.ok) {
      return NextResponse.json(
        {
          erro:
            retorno?.response?.message ||
            retorno?.message ||
            "Falha ao enviar pelo WhatsApp.",
        },
        { status: 502 }
      )
    }

    const messageId =
      retorno?.key?.id || retorno?.messageId || crypto.randomUUID()

    const { error: erroInsert } = await (supabase
      .from("conversation_messages") as any)
      .insert({
        workspace_id: (conversa as any).workspace_id,
        conversation_id: conversationId,
        message_id: messageId,
        direcao: "saida",
        tipo: "texto",
        conteudo: texto,
      })

    if (erroInsert) {
      return NextResponse.json(
        { erro: "Mensagem enviada, mas falhou ao registrar no CRM." },
        { status: 500 }
      )
    }

    return NextResponse.json({ ok: true, messageId })
  } catch (erro) {
    return NextResponse.json(
      {
        erro:
          erro instanceof Error && erro.name === "TimeoutError"
            ? "WhatsApp demorou demais para responder."
            : "Não foi possível conectar ao WhatsApp.",
      },
      { status: 502 }
    )
  }
}
