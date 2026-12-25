import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { LandingPage } from "@/components/landing/landing-page"

export const dynamic = "force-dynamic"

export default async function Home() {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (user) {
      redirect("/dashboard")
    }
  } catch {
    // Sem sessão/configuração: mostra a landing pública.
  }
  return <LandingPage />
}
