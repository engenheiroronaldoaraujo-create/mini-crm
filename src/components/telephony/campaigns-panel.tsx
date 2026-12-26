"use client"

import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  CalendarClock,
  CheckSquare,
  Pause,
  PhoneCall,
  Play,
  Plus,
  RotateCcw,
  Square,
} from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { useEquipe } from "@/hooks/use-equipe"
import { usePlano } from "@/hooks/use-plano"
import Link from "next/link"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { formatPhone, normalizar } from "@/lib/utils"

interface Campanha {
  id: string
  nome: string
  modo: string
  status: string
  caller_id: string | null
  window_start: string
  window_end: string
  max_attempts: number
  concurrency: number
  created_at: string
  counts: Record<string, number>
  total: number
}

interface LeadOpcao {
  id: string
  name: string
  company: string | null
  phone: string | null
}

const STATUS_LABEL: Record<string, string> = {
  pending: "Na fila",
  scheduled: "Reagendada",
  dialing: "Discando",
  completed: "Concluída",
  no_answer: "Não atendeu",
  busy: "Ocupado",
  failed: "Falhou",
  voicemail: "Caixa postal",
  opt_out: "Opt-out",
  invalid: "Inválida",
  cancelled: "Cancelada",
  skipped: "Ignorada",
}

export function CampaignsPanel() {
  const { workspaceId, podeEditar, papel } = useEquipe()
  const { data: planoData } = usePlano()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const supabase = createClient()

  const [criarAberto, setCriarAberto] = useState(false)
  const [nome, setNome] = useState("")
  const [modo, setModo] = useState("ia")
  const [agentId, setAgentId] = useState("auto")
  const [callerId, setCallerId] = useState("")
  const [windowStart, setWindowStart] = useState("08:00")
  const [windowEnd, setWindowEnd] = useState("20:00")
  const [maxAttempts, setMaxAttempts] = useState("3")
  const [concurrency, setConcurrency] = useState("1")
  const [pauseSeconds, setPauseSeconds] = useState("5")
  const [buscaLead, setBuscaLead] = useState("")
  const [selecionados, setSelecionados] = useState<string[]>([])

  const { data: campanhas = [], isLoading } = useQuery({
    queryKey: ["voice-campaigns", workspaceId],
    queryFn: async () => {
      const resposta = await fetch("/api/voice/campaigns", { cache: "no-store" })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao carregar campanhas.")
      return (corpo.campaigns ?? []) as Campanha[]
    },
    enabled: !!workspaceId,
    refetchInterval: 15000,
  })

  const { data: fila } = useQuery({
    queryKey: ["voice-queue", workspaceId],
    queryFn: async () => {
      const resposta = await fetch("/api/voice/queue", { cache: "no-store" })
      if (!resposta.ok) return null
      return (await resposta.json().catch(() => null)) as {
        configured: boolean
        activeCampaigns: number
        pendingLeads: number
        worker: Record<string, unknown> | null
      } | null
    },
    enabled: !!workspaceId,
    refetchInterval: 10000,
  })

  const { data: leads = [] } = useQuery({
    queryKey: ["campaign-lead-options", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leads")
        .select("id, name, company, phone")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(500)
      if (error) throw error
      return (data ?? []) as LeadOpcao[]
    },
    enabled: !!workspaceId && criarAberto,
  })

  const { data: agentes = [] } = useQuery({
    queryKey: ["campaign-agents", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ai_agents")
        .select("id, nome, tipo, ativo")
        .eq("workspace_id", workspaceId)
        .in("tipo", ["voz", "sdr_whatsapp"])
        .order("created_at", { ascending: true })
      if (error) throw error
      return (data ?? []) as { id: string; nome: string; tipo: string; ativo: boolean }[]
    },
    enabled: !!workspaceId && criarAberto,
  })

  const { data: telephony } = useQuery({
    queryKey: ["campaign-telephony", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("workspace_telephony_configs")
        .select("id, caller_id, active")
        .eq("workspace_id", workspaceId)
        .maybeSingle()
      if (error) throw error
      return data as { id: string; caller_id: string | null; active: boolean } | null
    },
    enabled: !!workspaceId && criarAberto,
  })

  const leadsFiltrados = useMemo(() => {
    const termo = normalizar(buscaLead.trim())
    if (!termo) return leads
    return leads.filter((lead) =>
      normalizar(`${lead.name} ${lead.company ?? ""} ${lead.phone ?? ""}`).includes(termo)
    )
  }, [leads, buscaLead])

  const criar = useMutation({
    mutationFn: async () => {
      const resposta = await fetch("/api/voice/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome,
          modo,
          agentId: agentId === "auto" ? undefined : agentId,
          telephonyConfigId: telephony?.id,
          callerId: callerId || telephony?.caller_id || undefined,
          leadIds: selecionados,
          windowStart,
          windowEnd,
          maxAttempts: Number(maxAttempts),
          concurrency: Number(concurrency),
          pauseSeconds: Number(pauseSeconds),
        }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao criar campanha.")
      return corpo
    },
    onSuccess: (corpo) => {
      toast({
        title: "Campanha criada.",
        description: `${corpo.pending ?? 0} lead(s) na fila de discagem.`,
      })
      setCriarAberto(false)
      setNome("")
      setSelecionados([])
      queryClient.invalidateQueries({ queryKey: ["voice-campaigns"] })
      queryClient.invalidateQueries({ queryKey: ["voice-queue"] })
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao criar campanha",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  const controlar = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const resposta = await fetch("/api/voice/campaigns", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao controlar campanha.")
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["voice-campaigns"] })
      queryClient.invalidateQueries({ queryKey: ["voice-queue"] })
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao controlar campanha",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  function alternarLead(id: string) {
    setSelecionados((atual) =>
      atual.includes(id) ? atual.filter((item) => item !== id) : [...atual, id]
    )
  }

  if (planoData?.plano && !planoData.plano.supports_dialer) {
    return (
      <Card className="border-dashed border-slate-300 bg-slate-50">
        <CardContent className="space-y-3 p-8 text-center">
          <p className="text-lg font-extrabold text-slate-900">
            Discador power-assistido no plano Profissional
          </p>
          <p className="mx-auto max-w-md text-sm text-slate-600">
            Seu plano atual ({planoData.plano.nome}) atende pelo WhatsApp.
            Faça upgrade para discar listas automaticamente, com tentativas
            agendadas e transferência para o consultor.
          </p>
          <Button asChild className="bg-primary text-primary-foreground hover:bg-primary/90">
            <Link href="/configuracoes">Ver meu plano</Link>
          </Button>
        </CardContent>
      </Card>
    )
  }

  const workerFila = fila?.worker as
    | { queued?: number; active?: string | null; campaignActive?: string[] }
    | null
    | undefined

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <PhoneCall className="h-4 w-4 text-primary" />
            Discador power-assistido
          </CardTitle>
          {podeEditar && (
            <Button size="sm" onClick={() => setCriarAberto(true)}>
              <Plus className="mr-1 h-4 w-4" />
              Nova campanha
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <Badge variant={fila?.configured ? "default" : "destructive"}>
              {fila?.configured ? "Serviço de voz configurado" : "Voz não configurada"}
            </Badge>
            <span>
              Campanhas ativas: <strong>{fila?.activeCampaigns ?? 0}</strong>
            </span>
            <span>
              Leads pendentes: <strong>{fila?.pendingLeads ?? 0}</strong>
            </span>
            <span>
              Fila do worker: <strong>{workerFila?.queued ?? 0}</strong>
            </span>
            <span>
              Em chamada:{" "}
              <strong>{workerFila?.active ? "sim" : "não"}</strong>
            </span>
            {papel && <span className="text-slate-400">Papel: {papel}</span>}
          </div>

          {isLoading && (
            <div className="h-24 animate-pulse rounded-lg bg-slate-100" />
          )}
          {!isLoading && campanhas.length === 0 && (
            <p className="text-sm text-slate-500">
              Nenhuma campanha criada. Ligue manualmente pelo funil ou crie uma
              campanha power-assistida para discar a lista em sequência.
            </p>
          )}

          <div className="space-y-2">
            {campanhas.map((campanha) => {
              const finals = ["completed", "opt_out", "invalid", "cancelled", "skipped"]
              const concluidos = Object.entries(campanha.counts)
                .filter(([status]) => finals.includes(status))
                .reduce((soma, [, n]) => soma + n, 0)
              const progresso = campanha.total
                ? Math.round((concluidos / campanha.total) * 100)
                : 0
              return (
                <div
                  key={campanha.id}
                  className="rounded-xl border border-slate-200 p-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 flex-1 truncate text-sm font-bold text-slate-900">
                      {campanha.nome}
                    </p>
                    <Badge variant="outline" className="text-[10px]">
                      {campanha.modo === "discadora_humano"
                        ? "IA discadora → humano"
                        : "IA conduz"}
                    </Badge>
                    <Badge
                      variant={
                        campanha.status === "active"
                          ? "default"
                          : campanha.status === "paused"
                            ? "secondary"
                            : "outline"
                      }
                      className="text-[10px]"
                    >
                      {campanha.status === "active"
                        ? "Ativa"
                        : campanha.status === "paused"
                          ? "Pausada"
                          : campanha.status === "completed"
                            ? "Concluída"
                            : "Cancelada"}
                    </Badge>
                  </div>

                  <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
                    <span>
                      {concluidos}/{campanha.total} concluídos · janela{" "}
                      {campanha.window_start.slice(0, 5)}–
                      {campanha.window_end.slice(0, 5)}
                    </span>
                    <span>· até {campanha.max_attempts}x</span>
                    <span>· concorrência {campanha.concurrency}</span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-slate-100">
                    <div
                      className="h-2 rounded-full bg-primary"
                      style={{ width: `${progresso}%` }}
                    />
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1">
                    {Object.entries(campanha.counts).map(([status, quantidade]) => (
                      <span
                        key={status}
                        className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600"
                      >
                        {STATUS_LABEL[status] || status}: {quantidade}
                      </span>
                    ))}
                  </div>

                  {podeEditar && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {campanha.status === "active" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() =>
                            controlar.mutate({ id: campanha.id, status: "paused" })
                          }
                          disabled={controlar.isPending}
                        >
                          <Pause className="mr-1 h-3 w-3" />
                          Pausar
                        </Button>
                      )}
                      {campanha.status === "paused" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() =>
                            controlar.mutate({ id: campanha.id, status: "active" })
                          }
                          disabled={controlar.isPending}
                        >
                          <Play className="mr-1 h-3 w-3" />
                          Retomar
                        </Button>
                      )}
                      {["active", "paused"].includes(campanha.status) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs text-destructive"
                          onClick={() =>
                            controlar.mutate({ id: campanha.id, status: "cancelled" })
                          }
                          disabled={controlar.isPending}
                        >
                          <Square className="mr-1 h-3 w-3" />
                          Cancelar
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs"
                        onClick={() =>
                          controlar.mutate({ id: campanha.id, action: "retry_failed" })
                        }
                        disabled={controlar.isPending}
                      >
                        <RotateCcw className="mr-1 h-3 w-3" />
                        Reenfileirar falhas
                      </Button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>

      <Dialog open={criarAberto} onOpenChange={setCriarAberto}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Nova campanha de discagem</DialogTitle>
            <DialogDescription>
              Power-assistido: o sistema disca um lead por vez e avança após a
              disposição. Respeita janela de horário, opt-out e franquia de voz.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Nome da campanha *</Label>
                <Input
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex.: Retomada de leads sem resposta — anúncios"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Modo</Label>
                <Select value={modo} onValueChange={setModo}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ia">IA conduz a conversa</SelectItem>
                    <SelectItem value="discadora_humano">
                      IA discadora → humano conduz
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Agente de voz</Label>
                <Select value={agentId} onValueChange={setAgentId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Automático do workspace</SelectItem>
                    {agentes.map((agente) => (
                      <SelectItem key={agente.id} value={agente.id}>
                        {agente.nome} · {agente.tipo}
                        {agente.ativo ? "" : " (pausado)"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Caller ID</Label>
                <Input
                  value={callerId}
                  onChange={(e) => setCallerId(e.target.value)}
                  placeholder={telephony?.caller_id || "Padrão do tronco SIP"}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Concorrência</Label>
                <Select value={concurrency} onValueChange={setConcurrency}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 chamada por vez</SelectItem>
                    <SelectItem value="2">2 chamadas</SelectItem>
                    <SelectItem value="3">3 chamadas</SelectItem>
                    <SelectItem value="5">5 chamadas</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Início da janela</Label>
                <Input
                  type="time"
                  value={windowStart}
                  onChange={(e) => setWindowStart(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Fim da janela</Label>
                <Input
                  type="time"
                  value={windowEnd}
                  onChange={(e) => setWindowEnd(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Tentativas por lead</Label>
                <Select value={maxAttempts} onValueChange={setMaxAttempts}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["1", "2", "3", "4", "5"].map((valor) => (
                      <SelectItem key={valor} value={valor}>
                        {valor}x
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Pausa entre chamadas (s)</Label>
                <Input
                  type="number"
                  min={0}
                  max={3600}
                  value={pauseSeconds}
                  onChange={(e) => setPauseSeconds(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1 text-xs font-bold text-slate-700">
                  <CheckSquare className="h-3.5 w-3.5" />
                  Leads da campanha ({selecionados.length} selecionado(s))
                </p>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setSelecionados(leadsFiltrados.map((lead) => lead.id))
                  }
                >
                  Selecionar visíveis
                </Button>
              </div>
              <Input
                value={buscaLead}
                onChange={(e) => setBuscaLead(e.target.value)}
                placeholder="Buscar lead, empresa ou telefone"
              />
              <div className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                {leadsFiltrados.length === 0 && (
                  <p className="p-3 text-center text-xs text-slate-500">
                    Nenhum lead encontrado.
                  </p>
                )}
                {leadsFiltrados.map((lead) => {
                  const marcado = selecionados.includes(lead.id)
                  return (
                    <button
                      key={lead.id}
                      type="button"
                      onClick={() => alternarLead(lead.id)}
                      className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs ${
                        marcado ? "bg-primary/10 font-semibold" : "hover:bg-slate-50"
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          marcado
                            ? "border-primary bg-primary text-white"
                            : "border-slate-300"
                        }`}
                      >
                        {marcado ? "✓" : ""}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {lead.name}
                        {lead.company ? ` · ${lead.company}` : ""}
                      </span>
                      <span className="shrink-0 text-slate-400">
                        {lead.phone ? formatPhone(lead.phone) : "sem telefone"}
                      </span>
                    </button>
                  )
                })}
              </div>
              <p className="flex items-center gap-1 text-[11px] text-slate-400">
                <CalendarClock className="h-3 w-3" />
                Leads fora da janela, sem telefone ou com opt-out são marcados
                automaticamente e não são discados.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCriarAberto(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => criar.mutate()}
              disabled={
                criar.isPending || !nome.trim() || selecionados.length === 0
              }
            >
              {criar.isPending ? "Criando..." : "Criar e iniciar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
