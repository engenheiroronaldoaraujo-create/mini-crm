"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { Loader2, ShieldCheck } from "lucide-react"
import { useEquipe } from "@/hooks/use-equipe"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export default function SetupPlataformaPage() {
  const router = useRouter()
  const { usuario } = useEquipe()
  const { toast } = useToast()
  const [enviando, setEnviando] = useState(false)

  const { data: status } = useQuery({
    queryKey: ["platform-admins-setup"],
    queryFn: async () => {
      const resposta = await fetch("/api/platform/admins/bootstrap", {
        cache: "no-store",
      })
      if (!resposta.ok) return null
      return (await resposta.json()) as { configurado: boolean }
    },
  })

  async function configurar() {
    setEnviando(true)
    try {
      const resposta = await fetch("/api/platform/admins/bootstrap", {
        method: "POST",
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao configurar.")
      toast({ title: "Administrador da plataforma configurado!" })
      router.push("/plataforma")
      router.refresh()
    } catch (erro: any) {
      toast({
        title: "Não foi possível configurar",
        description: erro.message,
        variant: "destructive",
      })
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="mx-auto max-w-lg">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Configurar administrador da plataforma
          </CardTitle>
          <CardDescription>
            Primeiro acesso do proprietário da Fluana. Nenhum e-mail ou workspace
            vem fixo no código: quem fizer esta configuração passa a administrar
            a plataforma e pode convidar outros administradores pelo painel.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-foreground">
            Conta autenticada: <strong>{usuario?.email ?? "carregando..."}</strong>
          </p>
          {status?.configurado ? (
            <p className="rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">
              A plataforma já possui administrador configurado pelo painel. Se
              este for o seu acesso, abra o painel da plataforma; caso contrário,
              peça a um administrador para adicionar seu e-mail.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {!status?.configurado && (
              <Button onClick={configurar} disabled={enviando || !usuario?.email}>
                {enviando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Assumir administração da plataforma
              </Button>
            )}
            <Button variant="outline" asChild>
              <Link href={status?.configurado ? "/plataforma" : "/dashboard"}>
                {status?.configurado ? "Abrir painel da plataforma" : "Voltar ao CRM"}
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
