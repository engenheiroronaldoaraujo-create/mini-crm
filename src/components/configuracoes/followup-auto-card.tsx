"use client"

import { useEffect, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Clock, Loader2, Save } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { StatusLabel } from "@/components/ui/status-dot"
import type { ConfigFollowUp } from "@/lib/server/followup"

export function FollowUpAutoCard() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<ConfigFollowUp | null>(null)
  const [salvando, setSalvando] = useState(false)

  const { data } = useQuery({
    queryKey: ["followup-auto"],
    queryFn: async () => {
      const resposta = await fetch("/api/settings/followup", { cache: "no-store" })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao carregar.")
      return corpo as ConfigFollowUp
    },
  })

  useEffect(() => {
    if (data) setForm(data)
  }, [data])

  async function salvar() {
    if (!form) return
    setSalvando(true)
    try {
      const resposta = await fetch("/api/settings/followup", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao salvar.")
      setForm(corpo as ConfigFollowUp)
      await queryClient.invalidateQueries({ queryKey: ["followup-auto"] })
      toast({ title: "Follow-up automático salvo." })
    } catch (erro: any) {
      toast({
        title: "Erro ao salvar",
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
          <Clock className="h-4 w-4 text-primary" />
          Follow-up automático no WhatsApp
        </CardTitle>
        {form && (
          <StatusLabel tone={form.enabled ? "success" : "neutral"}>
            {form.enabled ? "Ativo" : "Desativado"}
          </StatusLabel>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">
          Funciona somente para leads no estágio{" "}
          <strong>Follow-up Automático</strong> do funil. Ao entrar no estágio,
          o lead aguarda o tempo de inatividade e recebe o texto abaixo. A
          contagem é reiniciada quando o contato responde. O fluxo é pausado
          em atendimento humano ou com a IA desativada, e cancelado ao sair do
          estágio ou em caso de opt-out.
        </p>

        {form && (
          <>
            <label className="flex items-center gap-2 text-sm font-medium text-foreground">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
              />
              Ativar follow-up automático
            </label>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Inatividade (minutos)</Label>
                <Input
                  type="number"
                  min={5}
                  max={1440}
                  value={form.inactivity_minutes}
                  onChange={(e) =>
                    setForm({ ...form, inactivity_minutes: Number(e.target.value) })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Intervalo entre tentativas (horas)</Label>
                <Input
                  type="number"
                  min={1}
                  max={720}
                  value={form.interval_hours}
                  onChange={(e) =>
                    setForm({ ...form, interval_hours: Number(e.target.value) })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Máx. de tentativas</Label>
                <Input
                  type="number"
                  min={1}
                  max={5}
                  value={form.max_attempts}
                  onChange={(e) =>
                    setForm({ ...form, max_attempts: Number(e.target.value) })
                  }
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={form.business_hours_only}
                onChange={(e) =>
                  setForm({ ...form, business_hours_only: e.target.checked })
                }
              />
              Enviar apenas em horário comercial (09h–18h, fuso do workspace)
            </label>

            <div className="space-y-1">
              <Label className="text-xs">
                Mensagem (use {"{{nome}}"} se quiser o primeiro nome)
              </Label>
              <Textarea
                value={form.template}
                onChange={(e) => setForm({ ...form, template: e.target.value })}
                rows={2}
              />
            </div>

            <Button onClick={salvar} disabled={salvando}>
              {salvando ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-2 h-4 w-4" />
              )}
              Salvar configuração
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  )
}
