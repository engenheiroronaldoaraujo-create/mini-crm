"use client"

import { useEffect, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Bot, Loader2, Save } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { StatusLabel } from "@/components/ui/status-dot"

interface ConfigIA {
  enabled: boolean
  leads_pausados?: number
}

export function AiOnlyNewContactsCard() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [enabled, setEnabled] = useState(false)
  const [salvando, setSalvando] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ["ai-only-new-contacts"],
    queryFn: async () => {
      const resposta = await fetch("/api/settings/ai-new-contacts", {
        cache: "no-store",
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao carregar.")
      return corpo as ConfigIA
    },
  })

  useEffect(() => {
    if (data) setEnabled(Boolean(data.enabled))
  }, [data])

  async function salvar() {
    setSalvando(true)
    try {
      const resposta = await fetch("/api/settings/ai-new-contacts", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao salvar.")
      await queryClient.invalidateQueries({ queryKey: ["ai-only-new-contacts"] })
      await queryClient.invalidateQueries({ queryKey: ["conversas"] })
      const pausados = Number(corpo?.leads_pausados || 0)
      toast({
        title: enabled ? "Modo somente novos contatos ativado" : "Modo desativado",
        description:
          enabled && pausados > 0
            ? `${pausados} lead(s) existente(s) ficaram com a IA pausada. Reative individualmente em Conversas.`
            : "Configuração salva.",
      })
    } catch (erro: any) {
      toast({
        title: "Erro ao salvar",
        description: erro?.message || "Tente novamente.",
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
          <Bot className="h-4 w-4 text-primary" />
          IA somente para novos contatos
        </CardTitle>
        {!isLoading && (
          <StatusLabel tone={enabled ? "success" : "neutral"}>
            {enabled ? "Ativo" : "Desativado"}
          </StatusLabel>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">
          Quando ativado, a IA responde normalmente aos contatos novos. Quem já
          está na lista fica com a IA pausada e não recebe resposta automática —
          inclusive os contatos importados do histórico. Para liberar um contato
          existente, abra a conversa e clique em <strong>Reativar IA</strong>.
        </p>
        <label className="flex items-center gap-2 text-sm font-medium text-foreground">
          <input
            type="checkbox"
            checked={enabled}
            disabled={isLoading || salvando}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          Atender pela IA somente novos contatos
        </label>
        <p className="text-[11px] text-slate-500">
          Ao ativar agora, todos os leads já cadastrados com IA ativa são
          colocados em “IA pausada”. Depois disso, ativar/desativar um contato é
          só clicar em Reativar IA na conversa.
        </p>
        <Button size="sm" onClick={salvar} disabled={isLoading || salvando}>
          {salvando ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Save className="mr-2 h-4 w-4" />
          )}
          {salvando ? "Salvando..." : "Salvar"}
        </Button>
      </CardContent>
    </Card>
  )
}
