import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { ehDonoPlataforma } from "@/lib/server/platform"

export const dynamic = "force-dynamic"

export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  return NextResponse.json({ platformOwner: await ehDonoPlataforma(user) })
}
