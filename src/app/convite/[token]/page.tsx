"use client"

import { useEffect, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Logo } from "@/components/brand/logo"

export default function ConvitePage() {
  const params = useParams<{ token: string }>()
  const router = useRouter()
  const token = params?.token ?? ""
  const [estado, setEstado] = useState<"carregando" | "ok" | "erro" | "login">(
    "carregando"
  )
  const [mensagem, setMensagem] = useState("")

  useEffect(() => {
    async function aceitar() {
      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) {
        setEstado("login")
        return
      }

      const { data, error } = await (supabase as any).rpc("aceitar_convite", {
        token,
      })
      if (error || !data) {
        setEstado("erro")
        setMensagem(error?.message || "Convite inválido ou já usado.")
        return
      }

      setEstado("ok")
      setTimeout(() => router.push("/dashboard"), 1500)
    }
    void aceitar()
  }, [token, router])

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="items-center text-center">
          <Logo className="mb-2" />
          <CardTitle>Convite para o CRM</CardTitle>
          <CardDescription>
            {estado === "carregando" && "Validando convite..."}
            {estado === "ok" && "Convite aceito! Redirecionando..."}
            {estado === "erro" && "Não foi possível aceitar"}
            {estado === "login" && "Entre na sua conta"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {mensagem && <p className="text-sm text-destructive">{mensagem}</p>}
          {estado === "login" && (
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => router.push("/auth/login")}>Ir para login</Button>
              <Button variant="outline" onClick={() => router.push("/auth/register")}>
                Criar conta
              </Button>
            </div>
          )}
          {estado === "erro" && (
            <Button onClick={() => router.push("/auth/login")}>Voltar</Button>
          )}
        </CardContent>
      </Card>
    </main>
  )
}
