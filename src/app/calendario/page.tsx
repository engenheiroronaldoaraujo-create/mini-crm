"use client"

import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  addDays,
  format,
  isSameDay,
  isSameMinute,
  parseISO,
  startOfDay,
} from "date-fns"
import { ptBR } from "date-fns/locale"
import { CalendarDays, Plus, Trash2 } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { useEquipe } from "@/hooks/use-equipe"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  DIAS_SEMANA,
  type Agendamento,
  type Disponibilidade,
} from "@/types/agenda"

function horaCurta(data: Date): string {
  return data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
}

export default function CalendarioPage() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const supabase = createClient()
  const { workspaceId, usuario, podeEditar } = useEquipe()

  const [weekday, setWeekday] = useState("1")
  const [inicio, setInicio] = useState("09:00")
  const [fim, setFim] = useState("12:00")
  const [slot, setSlot] = useState("30")
  const [diasVisiveis, setDiasVisiveis] = useState(7)

  const hoje = useMemo(() => startOfDay(new Date()), [])
  const limite = useMemo(() => addDays(hoje, diasVisiveis), [hoje, diasVisiveis])

  const { data: disponibilidades = [] } = useQuery({
    queryKey: ["disponibilidades", workspaceId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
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
      const { data, error } = await (supabase as any)
        .from("appointments")
        .select("*, leads(id, name, company, phone)")
        .eq("workspace_id", workspaceId)
        .gte("start_at", hoje.toISOString())
        .lt("start_at", limite.toISOString())
        .neq("status", "cancelado")
        .order("start_at")
      if (error) throw error
      return (data || []) as Agendamento[]
    },
    enabled: !!workspaceId,
  })

  const adicionar = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any).from("calendar_availability").insert({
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
      const { error } = await (supabase as any)
        .from("calendar_availability")
        .delete()
        .eq("id", id)
      if (error) throw error
    },
    onSuccess: () => {
      toast({ title: "Disponibilidade removida." })
      queryClient.invalidateQueries({ queryKey: ["disponibilidades"] })
    },
  })

  const cancelarAgendamento = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any)
        .from("appointments")
        .update({ status: "cancelado" })
        .eq("id", id)
      if (error) throw error
    },
    onSuccess: () => {
      toast({ title: "Agendamento cancelado." })
      queryClient.invalidateQueries({ queryKey: ["agendamentos"] })
    },
  })

  const dias = useMemo(() => {
    return Array.from({ length: diasVisiveis }, (_, indice) => addDays(hoje, indice))
  }, [hoje, diasVisiveis])

  const agendaPorDia = useMemo(() => {
    const mapa: Record<string, { inicio: Date; fim: Date; livro: boolean; agendamento?: Agendamento }[]> = {}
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
          const agendamento = agendamentos.find(
            (item) =>
              item.status === "agendado" &&
              isSameMinute(parseISO(item.start_at), cursor)
          )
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
            Defina seus horários disponíveis; a IA agenda apresentações apenas neles.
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
                      <p className="text-xs text-slate-500">
                        {format(dia, "dd/MM")}
                      </p>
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
                          <span>{horaCurta(item.inicio)}–{horaCurta(item.fim)}</span>
                          {item.livro && (
                            <span className="max-w-[110px] truncate">
                              {item.agendamento?.leads?.name ?? "Agendado"}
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
                            <span>{horaCurta(item.inicio)}–{horaCurta(item.fim)}</span>
                            {item.livro && (
                              <span className="max-w-[110px] truncate">
                                {item.agendamento?.leads?.name ?? "Agendado"}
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

      <Card>
        <CardHeader>
          <CardTitle>Apresentações agendadas</CardTitle>
        </CardHeader>
        <CardContent>
          {agendamentosOrdenados.length === 0 && (
            <p className="text-sm text-slate-500">
              Nenhuma apresentação agendada. A Sofia agenda automaticamente quando o lead
              escolhe um horário disponível.
            </p>
          )}
          <div className="space-y-2">
            {agendamentosOrdenados.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 px-3 py-2"
              >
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
                  </p>
                </div>
                {podeEditar && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive"
                    onClick={() => cancelarAgendamento.mutate(item.id)}
                  >
                    Cancelar
                  </Button>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
