"use client"

import { useQuery } from "@tanstack/react-query"
import { formatDistanceToNow } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Bot, Calendar, Clock, UserRound } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

interface EventoTimeline {
  id: string
  source: "interaction" | "audit" | "appointment"
  actor_type: "ai" | "human" | "system"
  action: string
  reason: string | null
  content: string | null
  payload: Record<string, unknown> | null
  created_at: string
}

const ACAO_LABEL: Record<string, string> = {
  lead_qualified: "Qualificação atualizada pela IA",
  meeting_scheduled: "Reunião agendada pela IA",
  call_triggered: "Ligação com IA disparada",
  summary_saved: "Resumo salvo pela IA",
  handoff_to_human: "Transferido para humano",
  ai_response_skipped: "Resposta automática ignorada",
  ai_response_discarded: "Resposta automática descartada",
  ai_mode_changed: "Modo da IA alterado",
  call_completed: "Ligação finalizada",
  tool_failed: "Falha em ação da IA",
  agent_settings_updated: "Configuração do agente atualizada",
  interaction: "Interação registrada",
  call: "Ligação",
  email: "Email",
  meeting: "Reunião",
  note: "Nota",
  appointment_scheduled: "Compromisso na agenda",
  appointment_cancelled: "Compromisso cancelado",
}

const ATOR_LABEL = {
  ai: "IA",
  human: "Humano",
  system: "Sistema",
} as const

function estiloAtor(ator: EventoTimeline["actor_type"]) {
  if (ator === "ai") return "border-emerald-200 bg-emerald-50 text-emerald-700"
  if (ator === "human") return "border-sky-200 bg-sky-50 text-sky-700"
  return "border-slate-200 bg-slate-50 text-slate-600"
}

function IconeAtor({ ator }: { ator: EventoTimeline["actor_type"] }) {
  if (ator === "ai") return <Bot className="h-4 w-4 text-emerald-600" />
  if (ator === "human") return <UserRound className="h-4 w-4 text-sky-600" />
  return <Clock className="h-4 w-4 text-slate-500" />
}

export function LeadAgentTimeline({ leadId }: { leadId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["lead-timeline", leadId],
    queryFn: async () => {
      const resposta = await fetch(`/api/leads/${leadId}/timeline`)
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) {
        throw new Error(corpo?.erro || "Falha ao carregar a timeline.")
      }
      return (corpo?.eventos ?? []) as EventoTimeline[]
    },
    enabled: !!leadId,
  })

  const eventos = data ?? []

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex items-center justify-between">
          <h4 className="font-semibold">
            Linha do tempo ({eventos.length})
          </h4>
          <span className="text-[11px] text-slate-500">
            IA, humano e sistema
          </span>
        </div>

        {isLoading && (
          <p className="py-4 text-center text-xs text-slate-500">Carregando...</p>
        )}
        {!isLoading && eventos.length === 0 && (
          <p className="py-4 text-center text-sm text-slate-500">
            Nenhum evento registrado ainda
          </p>
        )}

        <div className="space-y-3">
          {eventos.map((evento) => (
            <div key={evento.id} className="flex gap-3">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border bg-white">
                {evento.source === "appointment" ? (
                  <Calendar className="h-4 w-4 text-slate-500" />
                ) : (
                  <IconeAtor ator={evento.actor_type} />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    variant="outline"
                    className={`px-1.5 py-0 text-[10px] ${estiloAtor(evento.actor_type)}`}
                  >
                    {ATOR_LABEL[evento.actor_type]}
                  </Badge>
                  <span className="text-xs font-semibold text-slate-800">
                    {ACAO_LABEL[evento.action] || evento.action}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {formatDistanceToNow(new Date(evento.created_at), {
                      addSuffix: true,
                      locale: ptBR,
                    })}
                  </span>
                </div>
                {evento.reason && (
                  <p className="line-clamp-2 text-xs text-slate-600">
                    {evento.reason}
                  </p>
                )}
                {evento.content && (
                  <p className="whitespace-pre-line break-words text-sm text-slate-700">
                    {evento.content}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
