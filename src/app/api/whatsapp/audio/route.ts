import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { caminhoDoWorkspace } from "@/lib/server/audio-storage"

export async function GET(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }

  const messageId = new URL(request.url).searchParams.get("messageId")
  if (!messageId) {
    return NextResponse.json({ erro: "messageId obrigatório." }, { status: 400 })
  }

  const { data: mensagem, error } = await supabase
    .from("conversation_messages")
    .select("id, workspace_id, midia_url")
    .eq("id", messageId)
    .maybeSingle()
  if (error || !mensagem?.midia_url) {
    return NextResponse.json({ erro: "Áudio não encontrado." }, { status: 404 })
  }
  if (!caminhoDoWorkspace(mensagem.midia_url, mensagem.workspace_id)) {
    return NextResponse.json({ erro: "Áudio fora do workspace." }, { status: 403 })
  }

  const { data: assinada, error: erroUrl } = await supabase.storage
    .from("whatsapp-audio")
    .createSignedUrl(mensagem.midia_url, 3600)
  if (erroUrl || !assinada?.signedUrl) {
    return NextResponse.json(
      { erro: "Não foi possível gerar o link do áudio." },
      { status: 500 }
    )
  }
  return NextResponse.json({ url: assinada.signedUrl })
}
