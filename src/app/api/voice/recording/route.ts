import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export async function GET(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }

  const url = new URL(request.url)
  const callId = url.searchParams.get("callId")
  if (!callId) {
    return NextResponse.json({ erro: "callId obrigatório." }, { status: 400 })
  }

  const { data: chamada, error } = await (supabase as any)
    .from("call_records")
    .select("id, gravacao_url")
    .eq("id", callId)
    .maybeSingle()
  if (error || !chamada) {
    return NextResponse.json({ erro: "Chamada não encontrada." }, { status: 404 })
  }
  if (!chamada.gravacao_url) {
    return NextResponse.json({ erro: "Chamada sem gravação." }, { status: 404 })
  }

  const { data: assinada, error: erroUrl } = await supabase.storage
    .from("recordings")
    .createSignedUrl(chamada.gravacao_url, 3600)
  if (erroUrl || !assinada?.signedUrl) {
    return NextResponse.json(
      { erro: "Não foi possível gerar o link da gravação." },
      { status: 500 }
    )
  }

  return NextResponse.json({ url: assinada.signedUrl })
}
