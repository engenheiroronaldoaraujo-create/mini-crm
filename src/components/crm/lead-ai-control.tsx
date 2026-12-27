"use client"

import { useEffect, useState } from "react"
import { Bot, Pause, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useToast } from "@/hooks/use-toast"
import type { AiMode } from "@/types/database"

const OPCOES: Array<{
  value: AiMode
  label: string
  descricao: string
  Icone: typeof Bot
}> = [
  {
    value: "active",
    label: "IA Ativa",
    descricao: "A IA qualifica, agenda e responde automaticamente.",
    Icone: Bot,
  },
  {
    value: "paused",
    label: "Pausada",
    descricao: "A IA não responde; as mensagens ficam registradas.",
    Icone: Pause,
  },
  {
    value: "human_only",
    label: "Humano",
    descricao: "Atendimento exclusivamente humano até reativar a IA.",
    Icone: UserRound,
  },
]

const LABEL_MODO: Record<AiMode, string> = {
  active: "IA Ativa",
  paused: "Pausada",
  human_only: "Humano",
}

export function LeadAiControl({
  leadId,
  value,
  disabled,
  onChange,
}: {
  leadId: string
  value: AiMode | null | undefined
  disabled?: boolean
  onChange?: (modo: AiMode) => void
}) {
  const { toast } = useToast()
  const [modo, setModo] = useState<AiMode>(value ?? "active")
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    setModo(value ?? "active")
  }, [value])

  async function alterar(novo: AiMode) {
    if (novo === modo || enviando) return
    const anterior = modo
    setModo(novo)
    setEnviando(true)
    try {
      const resposta = await fetch(`/api/leads/${leadId}/ai-mode`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ai_mode: novo }),
      })
      const dados = await resposta.json().catch(() => null)
      if (!resposta.ok) {
        throw new Error(dados?.erro || "Falha ao alterar o controle da IA.")
      }
      toast({
        title: "Controle da IA atualizado",
        description: `Modo atual: ${LABEL_MODO[novo]}.`,
      })
      onChange?.(novo)
    } catch (erro) {
      setModo(anterior)
      toast({
        title: "Erro ao alterar controle da IA",
        description: erro instanceof Error ? erro.message : "Tente novamente.",
        variant: "destructive",
      })
    } finally {
      setEnviando(false)
    }
  }

  const atual = OPCOES.find((item) => item.value === modo) || OPCOES[0]

  return (
    <Card className="border-sky-200 bg-sky-50/40">
      <CardContent className="space-y-3 pt-6">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-semibold text-sky-900">Controle da IA</h4>
          <span className="text-xs font-medium text-sky-800">{atual.label}</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {OPCOES.map(({ value: opcao, label, Icone }) => (
            <Button
              key={opcao}
              type="button"
              size="sm"
              variant={modo === opcao ? "default" : "outline"}
              disabled={disabled || enviando}
              onClick={() => alterar(opcao)}
              className="justify-center"
            >
              <Icone className="mr-1 h-4 w-4" />
              {label}
            </Button>
          ))}
        </div>
        <p className="text-xs text-slate-600">{atual.descricao}</p>
      </CardContent>
    </Card>
  )
}
