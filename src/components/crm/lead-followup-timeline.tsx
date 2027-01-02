"use client"

import { useEffect, useMemo } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { format, parseISO } from "date-fns"
import { formatDistanceToNow } from "date-fns"
import { ptBR } from "date-fns/locale"
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  MessageCircle,
  PauseCircle,
  RotateCcw,
  Send,
  XCircle,
} from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import type { ConfigFollowUp } from "@/lib/server/followup"

interface InscricaoFollowUp {
  id: string
  status: "ativo" | "pausado" | "concluido" | "cancelado"
  attempts: number
  next_attempt_at: string | null
  started_at: string
  last_attempt_at: string | null
  last_inbound_at: string | null
  last_error: string | null
  paused_reason: string | null
  updated_at: string
}

interface EventoFollowUp {
  id: string
  tipo:
    | "inscrito"
    | "tentativa_enviada"
    | "tentativa_falha"
    | "resposta"
    | "pausado"
    | "retomado"
    | "concluido"
    | "cancelado"
  detalhe: string | null
  created_at: string
}

interface RespostaFollowUp {
  leadStatus: string
  config: ConfigFollowUp
  inscricao: InscricaoFollowUp | null
  eventos: EventoFollowUp[]
}

const EVENTO_LABEL: Record<EventoFollowUp["tipo"], string> = {
  inscrito: "Entrou no estágio",
  tentativa_enviada: "Tentativa enviada",
  tentativa_falha: "Falha na tentativa",
  resposta: "Resposta do contato",
  pausado: "Follow-up pausado",
  retomado: "Follow-up retomado",
  concluido: "Follow-up concluído",
  cancelado: "Follow-up cancelado",
}

function IconeEvento({ tipo }: { tipo: EventoFollowUp["tipo"] }) {
  if (tipo === "tentativa_enviada") return <Send className="h-3.5 w-3.5 text-primary" />
  if (tipo === "tentativa_falha") return <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
  if (tipo === "resposta") return <MessageCircle className="h-3.5 w-3.5 text-sky-600" />
  if (tipo === "pausado") return <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
  if (tipo === "retomado") return <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
  if (tipo === "concluido") return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
  if (tipo === "cancelado") return <XCircle className="h-3.5 w-3.5 text-rose-600" />
  return <Clock className="h-3.5 w-3.5 text-slate-500" />
}

function formatarData(iso: string | null | undefined): string {
  if (!iso) return "—"
  const data = parseISO(iso)
  if (Number.isNaN(data.getTime())) return "—"
  return format(data, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })
}

function formatarRelativo(iso: string | null | undefined): string {
  if (!iso) return ""
  const data = parseISO(iso)
  if (Number.isNaN(data.getTime())) return ""
  return formatDistanceToNow(data, { addSuffix: true, locale: ptBR })
}

export function LeadFollowUpTimeline({ leadId }: { leadId: string }) {
  const queryClient = useQueryClient()
  const supabase = useMemo(() => createClient(), [])

  const { data, isLoading, error } = useQuery({
    queryKey: ["lead-followup", leadId],
    queryFn: async () => {
      const resposta = await fetch(`/api/leads/${leadId}/followup`, {
        cache: "no-store",
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) {
        throw new Error(corpo?.erro || "Falha ao carregar o follow-up.")
      }
      return corpo as RespostaFollowUp
    },
    enabled: !!leadId,
    refetchInterval: 5000,
  })

  useEffect(() => {
    if (!leadId) return
    const invalidar = () =>
      queryClient.invalidateQueries({ queryKey: ["lead-followup", leadId] })
    const canal = supabase
      .channel(`lead-followup-${leadId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "lead_followups",
          filter: `lead_id=eq.${leadId}`,
        },
        invalidar
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "lead_followup_events",
          filter: `lead_id=eq.${leadId}`,
        },
        invalidar
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "leads",
          filter: `id=eq.${leadId}`,
        },
        invalidar
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(canal)
    }
  }, [leadId, queryClient, supabase])

  const leadNoEstagio = data?.leadStatus === "followup"
  const inscricao = data?.inscricao ?? null
  const config = data?.config
  const eventos = data?.eventos ?? []
  const maxAttempts = config?.max_attempts ?? 1
  const attempts = inscricao?.attempts ?? 0

  let estadoLabel = "Fora do follow-up"
  let estadoTone = "border-slate-200 bg-slate-50 text-slate-600"
  let passosConcluidos = 0
  let passoAtual = -1

  if (leadNoEstagio && inscricao) {
    if (inscricao.status === "cancelado") {
      estadoLabel = "Cancelado"
      estadoTone = "border-rose-200 bg-rose-50 text-rose-700"
      passoAtual = 3
      passosConcluidos = 0
    } else if (inscricao.status === "concluido") {
      estadoLabel = "Finalizado"
      estadoTone = "border-emerald-200 bg-emerald-50 text-emerald-700"
      passoAtual = 3
      passosConcluidos = 4
    } else if (inscricao.status === "pausado") {
      estadoLabel = "Pausado"
      estadoTone = "border-amber-200 bg-amber-50 text-amber-700"
      passoAtual = 1
      passosConcluidos = 1
    } else if (inscricao.last_error) {
      estadoLabel = "Erro no último envio"
      estadoTone = "border-rose-200 bg-rose-50 text-rose-700"
      passoAtual = 2
      passosConcluidos = 2
    } else if (attempts > 0) {
      estadoLabel = "Aguardando resposta"
      estadoTone = "border-sky-200 bg-sky-50 text-sky-700"
      passoAtual = 2
      passosConcluidos = 2
    } else {
      estadoLabel = "Aguardando inatividade"
      estadoTone = "border-sky-200 bg-sky-50 text-sky-700"
      passoAtual = 1
      passosConcluidos = 1
    }
  } else if (leadNoEstagio) {
    estadoLabel = "Aguardando inscrição"
    estadoTone = "border-sky-200 bg-sky-50 text-sky-700"
    passoAtual = 0
  }

  const passos = [
    "Inscrito",
    "Aguardando",
    "Tentativas",
    inscricao?.status === "cancelado" ? "Cancelado" : "Finalizado",
  ]

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="font-semibold">Follow-up Automático</h4>
            <p className="text-xs text-slate-500">
              Régua do fluxo automático por estágio
            </p>
          </div>
          <Badge variant="outline" className={estadoTone}>
            {estadoLabel}
          </Badge>
        </div>

        {isLoading && (
          <p className="py-4 text-center text-xs text-slate-500">Carregando...</p>
        )}
        {!isLoading && error && (
          <p className="py-4 text-center text-xs text-rose-600">
            {(error as Error).message}
          </p>
        )}
        {!isLoading && !error && config && !config.enabled && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              O follow-up automático está desativado nas configurações. Os leads
              no estágio ficam aguardando até a ativação.
            </span>
          </div>
        )}

        {!isLoading && !error && data && !leadNoEstagio && (
          <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600">
            <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Este lead está fora do fluxo. Mova-o para a coluna{" "}
              <strong>Follow-up Automático</strong> para inscrevê-lo.
            </span>
          </div>
        )}

        {!isLoading && !error && leadNoEstagio && (
          <>
            {inscricao && (
              <>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2">
                  <div className="text-xs text-slate-500">
                    Progresso das tentativas
                  </div>
                  <div className="text-xs font-semibold text-slate-800">
                    {Math.min(attempts, maxAttempts)} de {maxAttempts}
                    {attempts > maxAttempts ? ` (${attempts} enviadas)` : ""}
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1">
                  {passos.map((passo, indice) => {
                    const concluido = indice < passosConcluidos
                    const atual = indice === passoAtual
                    return (
                      <div key={passo} className="flex flex-col items-center gap-1.5 text-center">
                        <div className="flex w-full items-center gap-1">
                          <span
                            className={`h-0.5 flex-1 ${
                              indice === 0
                                ? "bg-transparent"
                                : concluido || atual
                                  ? "bg-primary/50"
                                  : "bg-slate-200"
                            }`}
                          />
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${
                              concluido
                                ? "border-primary bg-primary text-white"
                                : atual
                                  ? "border-primary bg-white text-primary ring-2 ring-primary/20"
                                  : "border-slate-200 bg-white text-slate-400"
                            }`}
                          >
                            {concluido ? "✓" : indice + 1}
                          </span>
                          <span
                            className={`h-0.5 flex-1 ${
                              indice === passos.length - 1
                                ? "bg-transparent"
                                : indice < passosConcluidos || indice < passoAtual
                                  ? "bg-primary/50"
                                  : "bg-slate-200"
                            }`}
                          />
                        </div>
                        <span
                          className={`text-[10px] leading-tight ${
                            atual
                              ? "font-semibold text-slate-800"
                              : concluido
                                ? "text-slate-600"
                                : "text-slate-400"
                          }`}
                        >
                          {passo}
                        </span>
                      </div>
                    )
                  })}
                </div>

                <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  <div className="rounded-md border border-slate-100 p-2">
                    <p className="text-slate-500">Inscrito em</p>
                    <p className="font-medium text-slate-800">
                      {formatarData(inscricao.started_at)}
                    </p>
                  </div>
                  <div className="rounded-md border border-slate-100 p-2">
                    <p className="text-slate-500">Próximo envio</p>
                    <p className="font-medium text-slate-800">
                      {inscricao.status === "ativo" && inscricao.next_attempt_at
                        ? `${formatarData(inscricao.next_attempt_at)} (${formatarRelativo(inscricao.next_attempt_at)})`
                        : "—"}
                    </p>
                  </div>
                  <div className="rounded-md border border-slate-100 p-2">
                    <p className="text-slate-500">Última tentativa</p>
                    <p className="font-medium text-slate-800">
                      {formatarData(inscricao.last_attempt_at)}
                    </p>
                  </div>
                  <div className="rounded-md border border-slate-100 p-2">
                    <p className="text-slate-500">Última resposta do contato</p>
                    <p className="font-medium text-slate-800">
                      {formatarData(inscricao.last_inbound_at)}
                    </p>
                  </div>
                </div>

                {inscricao.paused_reason && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                    <PauseCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{inscricao.paused_reason}</span>
                  </div>
                )}

                {inscricao.last_error && (
                  <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      {inscricao.status === "ativo"
                        ? "Último envio falhou: "
                        : "Motivo: "}
                      {inscricao.last_error}
                    </span>
                  </div>
                )}
              </>
            )}

            {eventos.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Histórico
                </p>
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {eventos.map((evento) => (
                    <div key={evento.id} className="flex gap-2">
                      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white">
                        <IconeEvento tipo={evento.tipo} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-xs font-semibold text-slate-800">
                            {EVENTO_LABEL[evento.tipo] || evento.tipo}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {formatarData(evento.created_at)}
                          </span>
                        </div>
                        {evento.detalhe && (
                          <p className="text-[11px] text-slate-600">
                            {evento.detalhe}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
