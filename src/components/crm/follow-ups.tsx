"use client"

import { useState } from "react"
import { format, parseISO } from "date-fns"
import { ptBR } from "date-fns/locale"
import { CalendarCheck, Check, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useToast } from "@/hooks/use-toast"
import { useFollowUps } from "@/hooks/use-acompanhamento"
import type { Lead } from "@/types/database"

function hoje(): string {
  return new Date().toISOString().slice(0, 10)
}

export function FollowUpsPanel({
  leads,
  readOnly = false,
}: {
  leads: Lead[]
  readOnly?: boolean
}) {
  const { followUps, alternar } = useFollowUps()
  const nomes = Object.fromEntries(leads.map((lead) => [lead.id, lead.name]))

  const pendentes = followUps.filter(
    (item) => !item.done && item.due_date <= hoje()
  )

  if (pendentes.length === 0) return null

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
      <div className="flex items-center gap-2">
        <Clock className="h-4 w-4 text-amber-600" />
        <h3 className="text-sm font-semibold text-amber-900">
          Follow-ups de hoje e atrasados ({pendentes.length})
        </h3>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {pendentes.map((item) => (
          <div
            key={item.id}
            className="flex items-center gap-2 rounded-md border border-amber-200 bg-white px-3 py-2 text-xs"
          >
            <div>
              <p className="font-medium text-slate-900">
                {nomes[item.lead_id] ?? "Lead"}
              </p>
              <p className="text-slate-600">
                {item.descricao} · {format(parseISO(item.due_date), "dd/MM", { locale: ptBR })}
              </p>
            </div>
            {!readOnly && (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-emerald-600"
                title="Concluir"
                onClick={() => alternar.mutate({ id: item.id, done: true })}
              >
                <Check className="h-4 w-4" />
              </Button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export function FollowUpsDoLead({
  leadId,
  readOnly = false,
}: {
  leadId: string
  readOnly?: boolean
}) {
  const { toast } = useToast()
  const { followUps, criar, alternar } = useFollowUps(leadId)
  const [descricao, setDescricao] = useState("")
  const [data, setData] = useState(hoje())

  return (
    <div className="space-y-3">
      {followUps.map((item) => (
        <div
          key={item.id}
          className={`flex items-center gap-3 rounded-md border p-2 ${
            item.done ? "border-slate-100 bg-slate-50 opacity-60" : "border-slate-200 bg-white"
          }`}
        >
          {!readOnly && (
            <Button
              variant="ghost"
              size="icon"
              className={`h-7 w-7 ${item.done ? "text-emerald-600" : "text-slate-400"}`}
              title={item.done ? "Reabrir" : "Concluir"}
              onClick={() => alternar.mutate({ id: item.id, done: !item.done })}
            >
              <Check className="h-4 w-4" />
            </Button>
          )}
          <div className="min-w-0 flex-1">
            <p className={`text-sm ${item.done ? "line-through" : "font-medium"}`}>
              {item.descricao}
            </p>
            <p className="text-xs text-slate-500">
              {format(parseISO(item.due_date), "dd/MM/yyyy", { locale: ptBR })}
            </p>
          </div>
        </div>
      ))}
      {followUps.length === 0 && (
        <p className="text-xs text-slate-500">Nenhum follow-up agendado.</p>
      )}

      {!readOnly && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={descricao}
            onChange={(event) => setDescricao(event.target.value)}
            placeholder="Ex.: ligar para confirmar proposta"
            className="flex-1"
          />
          <Input
            type="date"
            value={data}
            onChange={(event) => setData(event.target.value)}
            className="sm:w-40"
          />
          <Button
            onClick={() => {
              if (!descricao.trim() || !data) return
              criar.mutate(
                { leadId, descricao, dueDate: data },
                {
                  onSuccess: () => {
                    setDescricao("")
                    toast({ title: "Follow-up agendado." })
                  },
                }
              )
            }}
            disabled={criar.isPending || !descricao.trim()}
          >
            <CalendarCheck className="mr-1 h-4 w-4" />
            Agendar
          </Button>
        </div>
      )}
    </div>
  )
}
