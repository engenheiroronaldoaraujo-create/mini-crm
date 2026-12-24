"use client"

import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  addDays,
  addMinutes,
  format,
  isSameMinute,
  parseISO,
  startOfDay,
} from "date-fns"
import { ptBR } from "date-fns/locale"
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Plus,
  RotateCcw,
  Trash2,
  UserX,
} from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { useEquipe } from "@/hooks/use-equipe"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  DIAS_SEMANA,
  STATUS_AGENDAMENTO_LABEL,
  type Agendamento,
  type Disponibilidade,
  type StatusAgendamento,
} from "@/types/agenda"

function horaCurta(data: Date): string {
  return data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
}

function dataHoraLocal(data: string, hora: string): Date {
  return new Date(`${data}T${hora}:00`)
}

export default function CalendarioPage() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const supabase = createClient()
  const { workspaceId, usuario, membros, podeEditar } = useEquipe()

  const [weekday, setWeekday] = useState("1")
  const [inicio, setInicio] = useState("09:00")
  const [fim, setFim] = useState("12:00")
  const [slot, setSlot] = useState("30")
  const [diasVisiveis, setDiasVisiveis] = useState(7)

  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [titulo, setTitulo] = useState("Apresentação comercial")
  const [leadId, setLeadId] = useState("nenhum")
  const [responsavelId, setResponsavelId] = useState("nenhum")
  const [data, setData] = useState(() => format(addDays(new Date(), 1), "yyyy-MM-dd"))
  const [hora, setHora] = useState("10:00")
  const [duracao, setDuracao] = useState("30")
  const [meetingUrl, setMeetingUrl] = useState("")
  const [notas, setNotas] = useState("")

  const hoje = useMemo(() => startOfDay(new Date()), [])
  const limite = useMemo(() => addDays(hoje, diasVisiveis), [hoje, diasVisiveis])
  const membrosAtivos = membros.filter((membro) => membro.active)

  const { data: disponibilidades = [] } = useQuery({
    queryKey: ["disponibilidades", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("calendar_availability")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("weekday")
        .order("start_time")
      if (error) throw error
      return (data || []) as Disponibilidade[]
    },
    enabled: !!workspaceId,
  })

  const { data: agendamentos = [] } = useQuery({
    queryKey: ["agendamentos", workspaceId, diasVisiveis],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("appointments")
        .select("*, leads(id, name, company, phone)")
        .eq("workspace_id", workspaceId)
        .gte("start_at", addDays(hoje, -30).toISOString())
        .lt("start_at", limite.toISOString())
        .order("start_at")
      if (error) throw error
      return (data || []) as Agendamento[]
    },
    enabled: !!workspaceId,
  })

  const { data: leads = [] } = useQuery({
    queryKey: ["leads-opcoes-agenda", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leads")
        .select("id, name, company")
        .eq("workspace_id", workspaceId)
        .order("name")
        .limit(500)
      if (error) throw error
      return (data || []) as { id: string; name: string; company: string | null }[]
    },
    enabled: !!workspaceId && podeEditar,
  })

  function invalidarAgenda() {
    queryClient.invalidateQueries({ queryKey: ["agendamentos"] })
    queryClient.invalidateQueries({ queryKey: ["conversao"] })
    queryClient.invalidateQueries({ queryKey: ["lead"] })
  }

  function limparFormulario() {
    setEditandoId(null)
    setTitulo("Apresentação comercial")
    setLeadId("nenhum")
    setResponsavelId("nenhum")
    setData(format(addDays(new Date(), 1), "yyyy-MM-dd"))
    setHora("10:00")
    setDuracao("30")
    setMeetingUrl("")
    setNotas("")
  }

  const adicionar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("calendar_availability").insert({
        workspace_id: workspaceId,
        weekday: Number(weekday),
        start_time: `${inicio}:00`,
        end_time: `${fim}:00`,
        slot_minutes: Number(slot),
      })
      if (error) throw error
    },
    onSuccess: () => {
      toast({ title: "Disponibilidade adicionada." })
      queryClient.invalidateQueries({ queryKey: ["disponibilidades"] })
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao adicionar",
        description: erro.message,
        variant: "destructive",
      }),
  })

  const remover = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("calendar_availability")
        .delete()
        .eq("id", id)
        .eq("workspace_id", workspaceId)
      if (error) throw error
    },
    onSuccess: () => {
      toast({ title: "Disponibilidade removida." })
      queryClient.invalidateQueries({ queryKey: ["disponibilidades"] })
    },
  })

  const salvarAgendamento = useMutation({
    mutationFn: async () => {
      if (!titulo.trim()) throw new Error("Informe o título da apresentação.")
      if (!data || !hora) throw new Error("Informe data e horário.")
      const inicioData = dataHoraLocal(data, hora)
      if (Number.isNaN(inicioData.getTime())) throw new Error("Data ou horário inválido.")
      const fimData = addMinutes(inicioData, Number(duracao))
      const payload = {
        title: titulo.trim(),
        lead_id: leadId === "nenhum" ? null : leadId,
        assigned_to: responsavelId === "nenhum" ? null : responsavelId,
        start_at: inicioData.toISOString(),
        end_at: fimData.toISOString(),
        meeting_url: meetingUrl.trim() || null,
        notes: notas.trim() || null,
        updated_at: new Date().toISOString(),
      }

      if (editandoId) {
        const { error } = await supabase
          .from("appointments")
          .update({
            ...payload,
            status: "agendado",
            confirmed_at: null,
            completed_at: null,
          })
          .eq("id", editandoId)
          .eq("workspace_id", workspaceId)
        if (error) throw error
      } else {
        const { error } = await supabase.from("appointments").insert({
          ...payload,
          workspace_id: workspaceId,
          created_by: usuario?.id ?? null,
          status: "agendado",
        })
        if (error) throw error
      }
    },
    onSuccess: () => {
      toast({
        title: editandoId ? "Apresentação reagendada." : "Apresentação agendada.",
      })
      limparFormulario()
      invalidarAgenda()
    },
    onError: (erro: any) =>
      toast({
        title: "Não foi possível salvar a agenda",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  const alterarStatus = useMutation({
    mutationFn: async ({
      id,
      status,
    }: {
      id: string
      status: StatusAgendamento
    }) => {
      const { error } = await supabase
        .from("appointments")
        .update({ status, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("workspace_id", workspaceId)
      if (error) throw error
    },
    onSuccess: (_dados, variavel) => {
      toast({ title: `Apresentação marcada como ${STATUS_AGENDAMENTO_LABEL[variavel.status].toLowerCase()}.` })
      invalidarAgenda()
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao atualizar apresentação",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  function prepararReagendamento(item: Agendamento) {
    const inicioData = parseISO(item.start_at)
    const fimData = parseISO(item.end_at)
    setEditandoId(item.id)
    setTitulo(item.title)
    setLeadId(item.lead_id || "nenhum")
    setResponsavelId(item.assigned_to || "nenhum")
    setData(format(inicioData, "yyyy-MM-dd"))
    setHora(format(inicioData, "HH:mm"))
    setDuracao(String(Math.max(10, Math.round((fimData.getTime() - inicioData.getTime()) / 60000))))
    setMeetingUrl(item.meeting_url || "")
    setNotas(item.notes || "")
  }

  const dias = useMemo(
    () => Array.from({ length: diasVisiveis }, (_, indice) => addDays(hoje, indice)),
    [hoje, diasVisiveis]
  )

  const agendaPorDia = useMemo(() => {
    const mapa: Record<
      string,
      { inicio: Date; fim: Date; livro: boolean; agendamento?: Agendamento }[]
    > = {}
    const ativos = agendamentos.filter((item) =>
      ["agendado", "confirmado"].includes(item.status)
    )
    for (const dia of dias) {
      const chave = format(dia, "yyyy-MM-dd")
      const slots: { inicio: Date; fim: Date; livro: boolean; agendamento?: Agendamento }[] = []
      const regras = disponibilidades.filter((item) => item.weekday === dia.getDay())
      for (const regra of regras) {
        const [sh, sm] = regra.start_time.split(":").map(Number)
        const [eh, em] = regra.end_time.split(":").map(Number)
        const cursor = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), sh, sm, 0, 0)
        const final = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), eh, em, 0, 0)
        while (cursor < final) {
          const fimSlot = new Date(cursor.getTime() + regra.slot_minutes * 60000)
          if (fimSlot > final) break
          const agendamento = ativos.find((item) => {
            const inicioItem = parseISO(item.start_at)
            const fimItem = parseISO(item.end_at)
            return (
              isSameMinute(inicioItem, cursor) ||
              (inicioItem < fimSlot && fimItem > cursor)
            )
          })
          slots.push({
            inicio: new Date(cursor),
            fim: fimSlot,
            livro: !!agendamento,
            agendamento,
          })
          cursor.setMinutes(cursor.getMinutes() + regra.slot_minutes)
        }
      }
      slots.sort((a, b) => a.inicio.getTime() - b.inicio.getTime())
      mapa[chave] = slots
    }
    return mapa
  }, [dias, disponibilidades, agendamentos])

  const agendamentosOrdenados = [...agendamentos].sort(
    (a, b) => parseISO(a.start_at).getTime() - parseISO(b.start_at).getTime()
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">AGENDA</p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Calendário
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Disponibilidade, apresentações e comparecimento em um só lugar.
          </p>
        </div>
        <Select value={String(diasVisiveis)} onValueChange={(valor) => setDiasVisiveis(Number(valor))}>
          <SelectTrigger className="w-full sm:w-[170px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7">Próximos 7 dias</SelectItem>
            <SelectItem value="14">Próximos 14 dias</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Horários disponíveis</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {disponibilidades.length === 0 && (
              <p className="text-xs text-slate-500">
                Nenhum horário configurado. Sem disponibilidade a IA não consegue agendar.
              </p>
            )}
            <div className="space-y-2">
              {disponibilidades.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-800">
                      {DIAS_SEMANA[item.weekday]}
                    </p>
                    <p className="text-slate-500">
                      {item.start_time.slice(0, 5)}–{item.end_time.slice(0, 5)} ·{" "}
                      {item.slot_minutes} min
                    </p>
                  </div>
                  {podeEditar && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive"
                      onClick={() => remover.mutate(item.id)}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  )}
                </div>
              ))}
            </div>

            {podeEditar && (
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <div className="space-y-1">
                  <Label className="text-xs">Dia da semana</Label>
                  <Select value={weekday} onValueChange={setWeekday}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DIAS_SEMANA.map((dia, indice) => (
                        <SelectItem key={dia} value={String(indice)}>
                          {dia}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Início</Label>
                    <Input type="time" value={inicio} onChange={(e) => setInicio(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Fim</Label>
                    <Input type="time" value={fim} onChange={(e) => setFim(e.target.value)} />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Duração da apresentação</Label>
                  <Select value={slot} onValueChange={setSlot}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="15">15 min</SelectItem>
                      <SelectItem value="30">30 min</SelectItem>
                      <SelectItem value="45">45 min</SelectItem>
                      <SelectItem value="60">60 min</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  className="w-full"
                  onClick={() => adicionar.mutate()}
                  disabled={adicionar.isPending || fim <= inicio}
                >
                  <Plus className="mr-1 h-4 w-4" />
                  Adicionar disponibilidade
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {dias.slice(0, 4).map((dia) => {
              const chave = format(dia, "yyyy-MM-dd")
              const slots = agendaPorDia[chave] ?? []
              return (
                <Card key={chave}>
                  <CardContent className="p-4">
                    <div className="flex items-baseline justify-between">
                      <p className="text-sm font-bold text-slate-900">
                        {format(dia, "EEE", { locale: ptBR })}
                      </p>
                      <p className="text-xs text-slate-500">{format(dia, "dd/MM")}</p>
                    </div>
                    <div className="mt-3 space-y-1.5">
                      {slots.length === 0 && (
                        <p className="text-[11px] text-slate-400">Sem horários</p>
                      )}
                      {slots.map((item) => (
                        <div
                          key={item.inicio.toISOString()}
                          className={`flex items-center justify-between rounded-md border px-2 py-1 text-[11px] ${
                            item.livro
                              ? "border-primary/40 bg-primary/5 font-semibold text-primary"
                              : "border-slate-200 text-slate-500"
                          }`}
                        >
                          <span>
                            {horaCurta(item.inicio)}–{horaCurta(item.fim)}
                          </span>
                          {item.livro && (
                            <span className="max-w-[110px] truncate">
                              {item.agendamento?.leads?.name ?? item.agendamento?.title ?? "Agendado"}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>

          {dias.length > 4 && (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {dias.slice(4).map((dia) => {
                const chave = format(dia, "yyyy-MM-dd")
                const slots = agendaPorDia[chave] ?? []
                return (
                  <Card key={chave}>
                    <CardContent className="p-4">
                      <div className="flex items-baseline justify-between">
                        <p className="text-sm font-bold text-slate-900">
                          {format(dia, "EEE", { locale: ptBR })}
                        </p>
                        <p className="text-xs text-slate-500">{format(dia, "dd/MM")}</p>
                      </div>
                      <div className="mt-3 space-y-1.5">
                        {slots.length === 0 && (
                          <p className="text-[11px] text-slate-400">Sem horários</p>
                        )}
                        {slots.map((item) => (
                          <div
                            key={item.inicio.toISOString()}
                            className={`flex items-center justify-between rounded-md border px-2 py-1 text-[11px] ${
                              item.livro
                                ? "border-primary/40 bg-primary/5 font-semibold text-primary"
                                : "border-slate-200 text-slate-500"
                            }`}
                          >
                            <span>
                              {horaCurta(item.inicio)}–{horaCurta(item.fim)}
                            </span>
                            {item.livro && (
                              <span className="max-w-[110px] truncate">
                                {item.agendamento?.leads?.name ?? item.agendamento?.title ?? "Agendado"}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {podeEditar && (
        <Card className={editandoId ? "border-primary/40" : ""}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-primary" />
              {editandoId ? "Reagendar apresentação" : "Novo agendamento"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1 lg:col-span-2">
                <Label className="text-xs">Título *</Label>
                <Input value={titulo} onChange={(evento) => setTitulo(evento.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Lead</Label>
                <Select
                  value={leadId}
                  onValueChange={(valor) => {
                    setLeadId(valor)
                    const lead = leads.find((item) => item.id === valor)
                    if (lead && !titulo.trim()) setTitulo(`Apresentação — ${lead.name}`)
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="nenhum">Sem lead</SelectItem>
                    {leads.map((lead) => (
                      <SelectItem key={lead.id} value={lead.id}>
                        {lead.name} {lead.company ? `· ${lead.company}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Especialista</Label>
                <Select value={responsavelId} onValueChange={setResponsavelId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="nenhum">Sem responsável</SelectItem>
                    {membrosAtivos.map((membro) => (
                      <SelectItem key={membro.user_id} value={membro.user_id}>
                        {membro.email || membro.user_id.slice(0, 8)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Data *</Label>
                <Input type="date" value={data} onChange={(evento) => setData(evento.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Horário *</Label>
                <Input type="time" value={hora} onChange={(evento) => setHora(evento.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Duração</Label>
                <Select value={duracao} onValueChange={setDuracao}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["15", "30", "45", "60", "90"].map((valor) => (
                      <SelectItem key={valor} value={valor}>
                        {valor} min
                      </SelectItem>
                    ))}
                    {!["15", "30", "45", "60", "90"].includes(duracao) && (
                      <SelectItem value={duracao}>{duracao} min</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Link da reunião</Label>
                <Input
                  value={meetingUrl}
                  onChange={(evento) => setMeetingUrl(evento.target.value)}
                  placeholder="https://meet.google.com/..."
                />
              </div>
              <div className="space-y-1 lg:col-span-4">
                <Label className="text-xs">Notas</Label>
                <Textarea
                  value={notas}
                  onChange={(evento) => setNotas(evento.target.value)}
                  rows={2}
                  placeholder="Pauta, necessidades ou contexto para o especialista"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => salvarAgendamento.mutate()}
                disabled={salvarAgendamento.isPending}
              >
                {salvarAgendamento.isPending
                  ? "Salvando..."
                  : editandoId
                    ? "Salvar reagendamento"
                    : "Agendar apresentação"}
              </Button>
              {editandoId && (
                <Button variant="ghost" onClick={limparFormulario}>
                  Cancelar edição
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Apresentações (últimos 30 dias e próximos dias)</CardTitle>
        </CardHeader>
        <CardContent>
          {agendamentosOrdenados.length === 0 && (
            <p className="text-sm text-slate-500">
              Nenhuma apresentação no período. Agende manualmente ou configure a IA.
            </p>
          )}
          <div className="space-y-2">
            {agendamentosOrdenados.map((item) => {
              const responsavel = membrosAtivos.find(
                (membro) => membro.user_id === item.assigned_to
              )
              const ativo = ["agendado", "confirmado"].includes(item.status)
              return (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-200 px-3 py-2.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <CalendarDays className="h-4 w-4 text-primary" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500">
                        {format(parseISO(item.start_at), "dd/MM/yyyy 'às' HH:mm", {
                          locale: ptBR,
                        })}{" "}
                        · {item.leads?.name ?? "Sem lead"}
                        {responsavel?.email ? ` · ${responsavel.email}` : ""}
                      </p>
                    </div>
                    <Badge
                      variant={
                        item.status === "concluido"
                          ? "default"
                          : item.status === "cancelado" || item.status === "no_show"
                            ? "destructive"
                            : "secondary"
                      }
                      className="text-[10px]"
                    >
                      {STATUS_AGENDAMENTO_LABEL[item.status]}
                    </Badge>
                  </div>

                  {item.meeting_url && (
                    <a
                      href={item.meeting_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1.5 inline-block text-xs font-medium text-primary hover:underline"
                    >
                      Abrir link da reunião
                    </a>
                  )}

                  {podeEditar && ativo && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {item.status === "agendado" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() =>
                            alterarStatus.mutate({ id: item.id, status: "confirmado" })
                          }
                        >
                          <Check className="mr-1 h-3 w-3" />
                          Confirmar
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs text-emerald-700"
                        onClick={() =>
                          alterarStatus.mutate({ id: item.id, status: "concluido" })
                        }
                      >
                        <CheckCircle2 className="mr-1 h-3 w-3" />
                        Realizado
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs text-amber-700"
                        onClick={() =>
                          alterarStatus.mutate({ id: item.id, status: "no_show" })
                        }
                      >
                        <UserX className="mr-1 h-3 w-3" />
                        No-show
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => prepararReagendamento(item)}
                      >
                        <RotateCcw className="mr-1 h-3 w-3" />
                        Reagendar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs text-destructive"
                        onClick={() =>
                          alterarStatus.mutate({ id: item.id, status: "cancelado" })
                        }
                      >
                        Cancelar
                      </Button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" /> Horários são exibidos no fuso do navegador.
            </span>
            <span>
              Conflitos são validados por responsável; compromissos sem
              responsável reservam o horário para todo o workspace.
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
