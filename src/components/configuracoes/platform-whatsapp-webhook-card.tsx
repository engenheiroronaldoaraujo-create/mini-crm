"use client"

import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckCircle2, KeyRound, Loader2, RefreshCw, Trash2 } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { StatusLabel } from "@/components/ui/status-dot"

interface StatusSegredo {
  configurado: boolean
  origem: "database" | "env" | "none"
}

export function PlatformWhatsappWebhookCard() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [segredo, setSegredo] = useState("")
  const [salvando, setSalvando] = useState(false)

  const { data } = useQuery({
    queryKey: ["platform-whatsapp-webhook"],
    queryFn: async () => {
      const resposta = await fetch("/api/platform/integrations/whatsapp", {
        cache: "no-store",
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao carregar.")
      return corpo as StatusSegredo
    },
    retry: false,
  })

  async function salvar(body: {
    webhookSecret?: string
    gerar?: boolean
    removerWebhookSecret?: boolean
  }) {
    setSalvando(true)
    try {
      const resposta = await fetch("/api/platform/integrations/whatsapp", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao salvar.")
      setSegredo("")
      await queryClient.invalidateQueries({
        queryKey: ["platform-whatsapp-webhook"],
      })
      void queryClient.invalidateQueries({ queryKey: ["health-config"] })
      toast({
        title: body.removerWebhookSecret
          ? "Segredo salvo do banco removido."
          : "Segredo do webhook salvo.",
        description: body.gerar
          ? "A Evolution vai receber o segredo automaticamente no registro do webhook."
          : undefined,
      })
    } catch (erro: any) {
      toast({
        title: "Erro ao salvar segredo",
        description: erro.message,
        variant: "destructive",
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-primary" />
          Webhook WhatsApp (Evolution)
        </CardTitle>
        <StatusLabel tone={data?.configurado ? "success" : "warning"}>
          {data?.configurado
            ? `Configurado${data.origem === "env" ? " (ambiente)" : ""}`
            : "Pendente"}
        </StatusLabel>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">
          Segredo usado para autenticar os eventos enviados pela Evolution ao
          CRM. Fica criptografado no banco e é enviado automaticamente ao
          registrar o webhook na conexão por QR Code ou vínculo manual. A variável
          <code> WHATSAPP_WEBHOOK_SECRET </code> continua funcionando como fallback.
        </p>

        {data?.configurado && data.origem === "database" && (
          <p className="flex items-center gap-1.5 text-xs text-success">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Pronto para registrar o webhook nas instâncias.
          </p>
        )}

        <div className="flex flex-wrap items-end gap-2">
          <Button
            type="button"
            onClick={() => salvar({ gerar: true })}
            disabled={salvando}
          >
            {salvando ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="mr-2 h-4 w-4" />
            )}
            Gerar e salvar segredo automaticamente
          </Button>
          {data?.origem === "database" && (
            <Button
              type="button"
              variant="outline"
              disabled={salvando}
              onClick={() => salvar({ removerWebhookSecret: true })}
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
              Remover
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
          <div className="min-w-[220px] flex-1 space-y-1">
            <Label className="text-xs">Ou informe um segredo existente</Label>
            <Input
              type="password"
              autoComplete="new-password"
              value={segredo}
              onChange={(e) => setSegredo(e.target.value)}
              placeholder="Mínimo de 12 caracteres"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={salvando || segredo.trim().length < 12}
            onClick={() => salvar({ webhookSecret: segredo.trim() })}
          >
            Salvar segredo
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
