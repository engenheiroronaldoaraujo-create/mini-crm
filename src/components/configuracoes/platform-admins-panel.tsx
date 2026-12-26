"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Loader2, Plus, ShieldCheck, Trash2 } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { StatusLabel } from "@/components/ui/status-dot"

interface AdminItem {
  user_id: string
  email: string | null
  origem: "painel" | "bootstrap_legado"
  created_at: string
}

export function PlatformAdminsPanel() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [email, setEmail] = useState("")
  const [legadoBanner, setLegadoBanner] = useState(true)

  const { data } = useQuery({
    queryKey: ["platform-admins"],
    queryFn: async () => {
      const resposta = await fetch("/api/platform/admins", { cache: "no-store" })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao carregar administradores.")
      return corpo as { admins: AdminItem[]; painelCount: number }
    },
  })

  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: ["platform-admins"] })
    void queryClient.invalidateQueries({ queryKey: ["platform-owner"] })
  }

  const adicionar = useMutation({
    mutationFn: async () => {
      const resposta = await fetch("/api/platform/admins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao adicionar.")
    },
    onSuccess: () => {
      setEmail("")
      toast({ title: "Administrador da plataforma adicionado." })
      invalidar()
    },
    onError: (erro: Error) =>
      toast({ title: "Erro", description: erro.message, variant: "destructive" }),
  })

  const remover = useMutation({
    mutationFn: async (userId: string) => {
      const resposta = await fetch(
        `/api/platform/admins?userId=${encodeURIComponent(userId)}`,
        { method: "DELETE" }
      )
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao remover.")
    },
    onSuccess: () => {
      toast({ title: "Acesso removido." })
      invalidar()
    },
    onError: (erro: Error) =>
      toast({ title: "Erro", description: erro.message, variant: "destructive" }),
  })

  const legados = (data?.admins ?? []).filter((a) => a.origem === "bootstrap_legado")

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-primary" />
          Administradores da plataforma
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">
          O acesso ao painel da plataforma é definido somente aqui. Não há mais
          e-mail ou workspace fixo no código — novos ambientes configuram o
          primeiro administrador na tela inicial de configuração.
        </p>

        {legados.length > 0 && legadoBanner && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-warning">
            <span className="min-w-0 flex-1">
              Existem {legados.length} vínculo(s) de bootstrap legado inseridos
              por migrations antigas. Eles não concedem acesso; remova-os após
              configurar seus administradores abaixo.
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                for (const item of legados) remover.mutate(item.user_id)
                setLegadoBanner(false)
              }}
            >
              Remover legados
            </Button>
          </div>
        )}

        <div className="space-y-2">
          {(data?.admins ?? []).map((item) => (
            <div
              key={item.user_id}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-sm"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-foreground">
                  {item.email || `Usuário ${item.user_id.slice(0, 8)}`}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {item.origem === "painel"
                    ? "Configurado pelo painel"
                    : "Bootstrap legado (sem acesso)"}
                </p>
              </div>
              <StatusLabel
                tone={item.origem === "painel" ? "success" : "warning"}
              >
                {item.origem === "painel" ? "Ativo" : "Legado"}
              </StatusLabel>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-destructive"
                disabled={remover.isPending}
                title="Remover acesso"
                onClick={() => remover.mutate(item.user_id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-secondary/30 p-3">
          <div className="min-w-[220px] flex-1 space-y-1">
            <Label className="text-xs">Adicionar por e-mail (conta já cadastrada)</Label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="dono@empresa.com"
            />
          </div>
          <Button
            onClick={() => adicionar.mutate()}
            disabled={adicionar.isPending || !email.trim()}
          >
            {adicionar.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Plus className="mr-2 h-4 w-4" />
            )}
            Adicionar
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
