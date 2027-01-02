"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  useSensor,
  useSensors,
  PointerSensor,
  TouchSensor,
} from "@dnd-kit/core"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { createClient } from "@/lib/supabase/client"
import { Lead, LeadStatus } from "@/types/database"
import type { Database } from "@/lib/supabase/database.types"
import { KanbanColumn } from "./kanban-column"
import { KanbanCard } from "./kanban-card"
import { LeadDetailsSheet } from "./lead-details-sheet"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Search, X, Plus, Download, Copy, PhoneCall, MessageCircle, Trash2, CheckSquare } from "lucide-react"
import { formatBRL, normalizar } from "@/lib/utils"
import { STATUS_LABELS } from "@/lib/labels"
import { useDebouncedValue } from "@/hooks/use-debounced-value"
import { useToast } from "@/hooks/use-toast"
import { useTags, useTagsDosLeads } from "@/hooks/use-tags"
import { useStageHistory } from "@/hooks/use-acompanhamento"
import { usePipelines } from "@/hooks/use-pipelines"
import { useEquipe } from "@/hooks/use-equipe"
import { usePlano } from "@/hooks/use-plano"
import { FollowUpsPanel } from "@/components/crm/follow-ups"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { MOTIVOS_PERDA } from "@/lib/labels"

const STATUSES: LeadStatus[] = ["new", "contacted", "negotiation", "followup", "closed", "lost"]

interface KanbanBoardProps {
  onNovoLead?: (status?: LeadStatus, pipelineId?: string) => void
}

function FiltroChip({
  rotulo,
  onRemover,
}: {
  rotulo: string
  onRemover: () => void
}) {
  return (
    <button
      type="button"
      onClick={onRemover}
      title="Remover filtro"
      className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 font-medium text-foreground transition hover:border-foreground/25"
    >
      <span className="max-w-[180px] truncate">{rotulo}</span>
      <X className="h-3 w-3 text-muted-foreground" />
    </button>
  )
}

function KpiItem({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="min-w-0 px-5 py-4">
      <p className="truncate text-[11px] font-medium text-muted-foreground">
        {titulo}
      </p>
      <p className="num mt-1 truncate text-2xl font-semibold tracking-tight text-foreground">
        {valor}
      </p>
    </div>
  )
}

export function KanbanBoard({ onNovoLead }: KanbanBoardProps) {
  const supabase = createClient()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const paramString = searchParams.toString()

  const qParam = searchParams.get("q") ?? ""
  const origem = searchParams.get("origem") ?? ""
  const segmento = searchParams.get("segmento") ?? ""
  const contato = searchParams.get("contato") ?? ""
  const tag = searchParams.get("tag") ?? ""
  const ordem = searchParams.get("ordem") ?? "recentes"
  const pipelineParam = searchParams.get("pipeline")
  const soMeus = searchParams.get("meus") === "1"

  const [busca, setBusca] = useState(qParam)
  const buscaDebounced = useDebouncedValue(busca, 300)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [leadParaPerda, setLeadParaPerda] = useState<string | null>(null)
  const [motivoPerda, setMotivoPerda] = useState<string>(MOTIVOS_PERDA[0].value)
  const [selecionados, setSelecionados] = useState<string[]>([])
  const [statusLote, setStatusLote] = useState<LeadStatus>("contacted")
  const scrollTopoRef = useRef<HTMLDivElement>(null)
  const scrollColunasRef = useRef<HTMLDivElement>(null)
  const [larguraColunas, setLarguraColunas] = useState(0)

  useEffect(() => {
    const elemento = scrollColunasRef.current
    if (!elemento) return
    const atualizar = () => setLarguraColunas(elemento.scrollWidth)
    atualizar()
    const observador = new ResizeObserver(atualizar)
    observador.observe(elemento)
    if (elemento.firstElementChild) {
      observador.observe(elemento.firstElementChild)
    }
    window.addEventListener("resize", atualizar)
    return () => {
      observador.disconnect()
      window.removeEventListener("resize", atualizar)
    }
  }, [])
  const [confirmarPerdaLote, setConfirmarPerdaLote] = useState(false)
  const [motivoPerdaLote, setMotivoPerdaLote] = useState<string>(MOTIVOS_PERDA[0].value)
  const [enviandoIA, setEnviandoIA] = useState(false)
  const [enviandoWhats, setEnviandoWhats] = useState(false)
  const [formatoWhats, setFormatoWhats] = useState<"texto" | "audio">("texto")
  const [confirmarExclusaoLote, setConfirmarExclusaoLote] = useState(false)
  const [novoPipeline, setNovoPipeline] = useState("")
  const [dialogoPipeline, setDialogoPipeline] = useState(false)
  const [leadDetalhesId, setLeadDetalhesId] = useState<string | null>(null)
  const [limiteColuna, setLimiteColuna] = useState(40)

  useEffect(() => {
    setLimiteColuna(40)
  }, [paramString])

  useEffect(() => {
    setBusca(qParam)
  }, [qParam])

  useEffect(() => {
    if (buscaDebounced === qParam) return
    const params = new URLSearchParams(paramString)
    if (buscaDebounced.trim()) params.set("q", buscaDebounced.trim())
    else params.delete("q")
    const query = params.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [buscaDebounced, qParam, paramString, pathname, router])

  function atualizarFiltro(chave: string, valor: string) {
    const params = new URLSearchParams(paramString)
    if (!valor || valor === "todos") params.delete(chave)
    else params.set(chave, valor)
    const query = params.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }

  function limparFiltros() {
    setBusca("")
    router.replace(pathname, { scroll: false })
  }

  function alternarSelecao(id: string) {
    setSelecionados((atual) =>
      atual.includes(id) ? atual.filter((item) => item !== id) : [...atual, id]
    )
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 5 },
    })
  )

  const { data: leads = [], isLoading } = useQuery({
    queryKey: ["leads"],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) return []

      const { data, error } = await supabase.from("leads")
        .select("*")
        .order("created_at", { ascending: false })

      if (error) throw error
      return (data || []) as unknown as Lead[]
    },
  })

  const { data: interacoesPorLead = {} } = useQuery({
    queryKey: ["interaction-counts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("interactions")
        .select("lead_id")

      if (error) throw error
      const contagens: Record<string, number> = {}
      ;(data || []).forEach((item: any) => {
        if (!item.lead_id) return
        contagens[item.lead_id] = (contagens[item.lead_id] ?? 0) + 1
      })
      return contagens
    },
  })

  const updateStatusMutation = useMutation({
    mutationFn: async ({
      id,
      status,
      lostReason,
      de,
    }: {
      id: string
      status: LeadStatus
      lostReason?: string
      de?: LeadStatus
    }) => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) throw new Error("Usuário não autenticado")

      const patch: Database["public"]["Tables"]["leads"]["Update"] = { status }
      if (status === "lost" && lostReason) patch.lost_reason = lostReason
      if (status !== "lost") patch.lost_reason = null

      const { error } = await supabase.from("leads")
        .update(patch)
        .eq("id", id)

      // O histórico de estágio e os timestamps são gravados por trigger no banco.
      if (error) throw error
    },
    onMutate: async ({ id, status, lostReason }) => {
      await queryClient.cancelQueries({ queryKey: ["leads"] })
      const previousLeads = queryClient.getQueryData<Lead[]>(["leads"])

      queryClient.setQueryData<Lead[]>(["leads"], (old = []) =>
        old.map((lead) =>
          lead.id === id
            ? { ...lead, status, lost_reason: lostReason ?? lead.lost_reason }
            : lead
        )
      )

      return { previousLeads }
    },
    onError: (error: any, _variables, context) => {
      if (context?.previousLeads) {
        queryClient.setQueryData(["leads"], context.previousLeads)
      }
      toast({
        title: "Não foi possível mover o lead",
        description: error.message || "Tente novamente.",
        variant: "destructive",
      })
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["leads"] })
      queryClient.invalidateQueries({ queryKey: ["stage-history"] })
    },
  })

  const aplicarLoteMutation = useMutation({
    mutationFn: async ({
      ids,
      status,
      lostReason,
    }: {
      ids: string[]
      status: LeadStatus
      lostReason?: string
    }) => {
      const { error } = await supabase.from("leads")
        .update({
          status,
          lost_reason: status === "lost" ? lostReason || "outro" : null,
        })
        .in("id", ids)
      if (error) throw error
      // O trigger do banco registra stage_history e eventos para cada lead.
    },
    onSuccess: () => {
      toast({ title: `${selecionados.length} lead(s) atualizado(s).` })
      setSelecionados([])
      setConfirmarPerdaLote(false)
      queryClient.invalidateQueries({ queryKey: ["leads"] })
      queryClient.invalidateQueries({ queryKey: ["stage-history"] })
    },
    onError: (error: any) =>
      toast({
        title: "Erro ao aplicar em lote",
        description: error.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  const excluirLoteMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      // A rota de exclusão elimina também gravações e filhos em cascata.
      const apagados: string[] = []
      const falhas: Array<{ id: string; erro: string }> = []
      const tamanhoLote = 5
      for (let i = 0; i < ids.length; i += tamanhoLote) {
        const lote = ids.slice(i, i + tamanhoLote)
        const resultados = await Promise.allSettled(
          lote.map(async (id) => {
            const resposta = await fetch(`/api/leads/${encodeURIComponent(id)}`, {
              method: "DELETE",
            })
            if (!resposta.ok) {
              const dados = await resposta.json().catch(() => null)
              throw new Error(dados?.erro || "Falha ao excluir lead do lote.")
            }
            return id
          })
        )
        resultados.forEach((resultado, indice) => {
          if (resultado.status === "fulfilled") {
            apagados.push(resultado.value)
          } else {
            falhas.push({
              id: lote[indice],
              erro:
                resultado.reason instanceof Error
                  ? resultado.reason.message
                  : "Falha desconhecida",
            })
          }
        })
      }
      return { apagados, falhas }
    },
    onSuccess: (resultado, ids) => {
      if (resultado.falhas.length) {
        toast({
          title: `${resultado.apagados.length} de ${ids.length} lead(s) apagado(s).`,
          description: `${resultado.falhas.length} falha(s): ${resultado.falhas[0]?.erro ?? "tente novamente"}`,
          variant: "destructive",
        })
      } else {
        toast({ title: `${resultado.apagados.length} lead(s) apagado(s).` })
      }
      setSelecionados(resultado.falhas.map((item) => item.id))
      setConfirmarExclusaoLote(false)
      queryClient.invalidateQueries({ queryKey: ["leads"] })
      queryClient.invalidateQueries({ queryKey: ["stage-history"] })
      queryClient.invalidateQueries({ queryKey: ["interactions"] })
      queryClient.invalidateQueries({ queryKey: ["agendamentos"] })
      queryClient.invalidateQueries({ queryKey: ["conversas"] })
      queryClient.invalidateQueries({ queryKey: ["lead-tags"] })
      queryClient.invalidateQueries({ queryKey: ["leads-opcoes-conversa"] })
      queryClient.invalidateQueries({ queryKey: ["leads-opcoes-agenda"] })
      queryClient.invalidateQueries({ queryKey: ["conversao"] })
    },
    onError: (error: any) => {
      queryClient.invalidateQueries({ queryKey: ["leads"] })
      queryClient.invalidateQueries({ queryKey: ["conversas"] })
      queryClient.invalidateQueries({ queryKey: ["conversao"] })
      toast({
        title: "Erro ao apagar leads",
        description: error.message || "Tente novamente.",
        variant: "destructive",
      })
    },
  })

  async function ligarComIA() {
    if (!selecionados.length || enviandoIA) return
    setEnviandoIA(true)
    try {
      const resposta = await fetch("/api/voice/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: selecionados }),
      })
      const dados = await resposta.json().catch(() => null)
      if (!resposta.ok || !dados?.ok || Number(dados?.enviados) === 0) {
        throw new Error(dados?.erro || "Nenhuma ligação foi enfileirada")
      }
      toast({
        title: "Ligação com IA enfileirada",
        description: `${dados.enviados} ligação(ões) enfileirada(s); ${dados.falhas} falha(s).`,
      })
      setSelecionados([])
      queryClient.invalidateQueries({ queryKey: ["leads"] })
    } catch (erro) {
      toast({
        title: "Erro ao acionar as ligações",
        description: erro instanceof Error ? erro.message : "Tente novamente.",
        variant: "destructive",
      })
    } finally {
      setEnviandoIA(false)
    }
  }

  async function chamarNoWhatsApp() {
    if (!selecionados.length || enviandoWhats) return
    if (
      formatoWhats === "audio" &&
      selecionados.length > 1 &&
      !window.confirm(
        "Enviar áudio ativo em volume pode levar ao bloqueio do número pela Evolution/WhatsApp. Continuar?"
      )
    ) {
      return
    }
    setEnviandoWhats(true)
    try {
      const resposta = await fetch("/api/whatsapp/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: selecionados, formato: formatoWhats }),
      })
      const dados = await resposta.json().catch(() => null)
      if (!resposta.ok || !dados?.ok || Number(dados?.enviados) === 0) {
        throw new Error(dados?.erro || "Nenhuma mensagem foi enviada")
      }
      const falhasIds = Array.isArray(dados.resultados)
        ? dados.resultados.filter((item: { ok: boolean }) => !item.ok).map((item: { leadId: string }) => item.leadId)
        : []
      toast({
        title: "Contato no WhatsApp iniciado",
        description: `${dados.enviados} conversa(s) com a IA iniciada(s); ${dados.falhas} falha(s).`,
      })
      setSelecionados(falhasIds)
      queryClient.invalidateQueries({ queryKey: ["leads"] })
      queryClient.invalidateQueries({ queryKey: ["conversas"] })
    } catch (erro) {
      toast({
        title: "Erro ao chamar no WhatsApp",
        description: erro instanceof Error ? erro.message : "Tente novamente.",
        variant: "destructive",
      })
    } finally {
      setEnviandoWhats(false)
    }
  }

  async function exportarSelecionados() {
    const selecionadosDados = leads.filter((lead) => selecionados.includes(lead.id))
    if (!selecionadosDados.length) return
    const XLSX = await import("xlsx")
    const planilha = XLSX.utils.json_to_sheet(selecionadosDados)
    const livro = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(livro, planilha, "Selecionados")
    XLSX.writeFile(livro, `leads_selecionados_${new Date().toISOString().slice(0, 10)}.xlsx`)
  }

  const origens = useMemo(
    () =>
      Array.from(new Set(leads.map((lead) => lead.source).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, "pt-BR")
      ),
    [leads]
  )

  const segmentos = useMemo(
    () =>
      Array.from(
        new Set(leads.map((lead) => lead.segmento).filter(Boolean) as string[])
      ).sort((a, b) => a.localeCompare(b, "pt-BR")),
    [leads]
  )

  const { tags } = useTags()
  const { rows: tagsDosLeads } = useTagsDosLeads()
  const { ultimoPorLead } = useStageHistory()
  const { pipelines, criar: criarPipeline } = usePipelines()
  const { usuario, podeEditar, podeGerenciar } = useEquipe()
  const { data: planoData } = usePlano()
  const vozBloqueadaPorPlano = Boolean(planoData?.plano && !planoData.plano.supports_voice)
  const podeExcluir = podeGerenciar

  const pipelineAtivo =
    pipelineParam && pipelineParam !== "todos"
      ? pipelineParam
      : (pipelines[0]?.id ?? "")
  const pipelineFiltro = pipelineParam === "todos" ? "" : pipelineParam || pipelineAtivo

  const idsPorLead = useMemo(() => {
    const mapa: Record<string, string[]> = {}
    tagsDosLeads.forEach((row) => {
      if (!mapa[row.lead_id]) mapa[row.lead_id] = []
      mapa[row.lead_id].push(row.tag_id)
    })
    return mapa
  }, [tagsDosLeads])

  const tagsPorLead = useMemo(() => {
    const mapa: Record<string, (typeof tags)> = {}
    Object.entries(idsPorLead).forEach(([leadId, ids]) => {
      mapa[leadId] = tags.filter((tag) => ids.includes(tag.id))
    })
    return mapa
  }, [idsPorLead, tags])

  const leadsFiltrados = useMemo(() => {
    const termos = normalizar(buscaDebounced).trim().split(/\s+/).filter(Boolean)

    const filtrados = leads.filter((lead) => {
      if (soMeus && lead.assigned_to !== usuario?.id) return false
      if (pipelineFiltro && lead.pipeline_id && lead.pipeline_id !== pipelineFiltro) {
        return false
      }
      if (termos.length) {
        const campos = normalizar(
          [
            lead.name,
            lead.company,
            lead.email,
            lead.phone,
            lead.cidade,
            lead.segmento,
            lead.site,
            lead.observacao,
          ].join(" ")
        )
        if (!termos.every((termo) => campos.includes(termo))) return false
      }
      if (origem && lead.source !== origem) return false
      if (segmento && lead.segmento !== segmento) return false
      if (contato === "com" && !lead.email && !lead.phone) return false
      if (contato === "sem" && (lead.email || lead.phone)) return false
      if (tag && !(idsPorLead[lead.id] ?? []).includes(tag)) return false
      return true
    })

    if (ordem === "valor") {
      return [...filtrados].sort(
        (a, b) => (Number(b.value) || 0) - (Number(a.value) || 0)
      )
    }
    if (ordem === "az") {
      return [...filtrados].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
    }
    return filtrados
  }, [leads, buscaDebounced, origem, segmento, contato, tag, idsPorLead, ordem, pipelineFiltro, soMeus, usuario?.id])

  const filtrando = Boolean(
    buscaDebounced.trim() || origem || segmento || contato || tag || soMeus
  )

  const todosSelecionados =
    leadsFiltrados.length > 0 &&
    leadsFiltrados.every((lead) => selecionados.includes(lead.id))

  function alternarSelecionarTodos() {
    if (todosSelecionados) {
      setSelecionados([])
    } else {
      setSelecionados(leadsFiltrados.map((lead) => lead.id))
    }
  }

  const kpis = useMemo(() => {
    const emAberto = leadsFiltrados
      .filter((lead) => !["closed", "lost"].includes(lead.status))
      .reduce((sum, lead) => sum + (Number(lead.value) || 0), 0)
    const ganhos = leadsFiltrados
      .filter((lead) => lead.status === "closed")
      .reduce((sum, lead) => sum + (Number(lead.value) || 0), 0)
    const finalizados = leadsFiltrados.filter((lead) =>
      ["closed", "lost"].includes(lead.status)
    ).length
    const ganhosCount = leadsFiltrados.filter((lead) => lead.status === "closed").length
    const conversao = finalizados ? Math.round((ganhosCount / finalizados) * 100) : 0
    const limite = Date.now() - 7 * 24 * 60 * 60 * 1000
    const parados = leadsFiltrados.filter((lead) => {
      const referencia = ultimoPorLead[lead.id]?.created_at ?? lead.created_at
      return new Date(referencia).getTime() < limite
    }).length

    return { emAberto, ganhos, conversao, parados }
  }, [leadsFiltrados, ultimoPorLead])

  const diasPorLead = useMemo(() => {
    const mapa: Record<string, number> = {}
    leads.forEach((lead) => {
      const referencia = ultimoPorLead[lead.id]?.created_at ?? lead.created_at
      mapa[lead.id] = Math.max(
        0,
        Math.floor((Date.now() - new Date(referencia).getTime()) / 86_400_000)
      )
    })
    return mapa
  }, [leads, ultimoPorLead])

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveId(null)
    if (!podeEditar || !over) return

    const leadId = active.id as string
    const targetStatus = over.data.current?.status as LeadStatus
    if (!targetStatus) return

    const currentLead = leads.find((lead) => lead.id === leadId)
    if (!currentLead || currentLead.status === targetStatus) return

    if (targetStatus === "lost") {
      setLeadParaPerda(leadId)
      return
    }

    updateStatusMutation.mutate({
      id: leadId,
      status: targetStatus,
      de: currentLead.status,
    })
  }

  function confirmarPerda() {
    if (!leadParaPerda) return
    const lead = leads.find((item) => item.id === leadParaPerda)
    updateStatusMutation.mutate({
      id: leadParaPerda,
      status: "lost",
      lostReason: motivoPerda,
      de: lead?.status,
    })
    setLeadParaPerda(null)
  }

  const activeLead = activeId ? leads.find((lead) => lead.id === activeId) : null

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
        <div className="h-14 animate-pulse rounded-lg bg-slate-100" />
        <div className="flex gap-4 overflow-hidden">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-80 w-80 shrink-0 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      </div>
    )
  }

  if (leads.length === 0 && !filtrando) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center">
        <h2 className="text-lg font-semibold text-slate-900">Nenhum lead ainda</h2>
        <p className="mt-1 text-sm text-slate-600">
          Crie o primeiro lead ou importe sua planilha para começar.
        </p>
        {onNovoLead && (
          <Button
            className="mt-4"
            onClick={() => onNovoLead?.(undefined, pipelineAtivo || undefined)}
          >
            <Plus className="mr-2 h-4 w-4" />
            Novo lead
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="surface grid grid-cols-2 divide-y divide-border sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <KpiItem titulo="Em aberto" valor={formatBRL(kpis.emAberto)} />
        <KpiItem titulo="Ganhos" valor={formatBRL(kpis.ganhos)} />
        <KpiItem titulo="Conversão" valor={`${kpis.conversao}%`} />
        <KpiItem titulo="Parados 7+ dias" valor={String(kpis.parados)} />
      </div>

      <FollowUpsPanel leads={leads} readOnly={!podeEditar} />

      <div className="surface flex flex-col gap-2 p-2.5 sm:flex-row sm:flex-wrap sm:items-center">
        <Select
          value={pipelineParam ?? pipelineAtivo ?? "todos"}
          onValueChange={(v) => atualizarFiltro("pipeline", v)}
        >
          <SelectTrigger className="h-9 w-full sm:w-[160px]" aria-label="Pipeline">
            <SelectValue placeholder="Pipeline" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os pipelines</SelectItem>
            {pipelines.map((pipeline) => (
              <SelectItem key={pipeline.id} value={pipeline.id}>
                {pipeline.nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="ghost"
          size="icon"
          title="Novo pipeline"
          onClick={() => setDialogoPipeline(true)}
          className={podeEditar ? "" : "hidden"}
        >
          <Plus className="h-4 w-4" />
        </Button>

        <div className="relative min-w-0 flex-1 sm:min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={busca}
            onChange={(event) => setBusca(event.target.value)}
            placeholder="Buscar por nome, empresa, cidade, e-mail..."
            className="h-9 pl-9 pr-9"
            aria-label="Buscar leads"
          />
          {busca && (
            <button
              type="button"
              onClick={() => setBusca("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
              aria-label="Limpar busca"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <Select value={origem || "todos"} onValueChange={(v) => atualizarFiltro("origem", v)}>
          <SelectTrigger className="h-9 w-full sm:w-[145px]" aria-label="Filtrar por origem">
            <SelectValue placeholder="Origem" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todas as origens</SelectItem>
            {origens.map((item) => (
              <SelectItem key={item} value={item}>
                {item}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={segmento || "todos"} onValueChange={(v) => atualizarFiltro("segmento", v)}>
          <SelectTrigger className="h-9 w-full sm:w-[145px]" aria-label="Filtrar por segmento">
            <SelectValue placeholder="Segmento" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os segmentos</SelectItem>
            {segmentos.map((item) => (
              <SelectItem key={item} value={item}>
                {item}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={contato || "todos"} onValueChange={(v) => atualizarFiltro("contato", v)}>
          <SelectTrigger className="h-9 w-full sm:w-[135px]" aria-label="Filtrar por contato">
            <SelectValue placeholder="Contato" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Qualquer contato</SelectItem>
            <SelectItem value="com">Com e-mail/telefone</SelectItem>
            <SelectItem value="sem">Sem contato</SelectItem>
          </SelectContent>
        </Select>

        <Select value={tag || "todos"} onValueChange={(v) => atualizarFiltro("tag", v)}>
          <SelectTrigger className="h-9 w-full sm:w-[135px]" aria-label="Filtrar por etiqueta">
            <SelectValue placeholder="Etiqueta" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todas as etiquetas</SelectItem>
            {tags.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={soMeus ? "sim" : "nao"} onValueChange={(v) => atualizarFiltro("meus", v === "sim" ? "1" : "")}>
          <SelectTrigger className="h-9 w-full sm:w-[135px]" aria-label="Responsável">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="nao">Todos os leads</SelectItem>
            <SelectItem value="sim">Só meus leads</SelectItem>
          </SelectContent>
        </Select>

        <Select value={ordem} onValueChange={(v) => atualizarFiltro("ordem", v)}>
          <SelectTrigger className="h-9 w-full sm:w-[135px]" aria-label="Ordenar">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="recentes">Mais recentes</SelectItem>
            <SelectItem value="valor">Maior valor</SelectItem>
            <SelectItem value="az">Nome (A-Z)</SelectItem>
          </SelectContent>
        </Select>

        {filtrando && (
          <Button variant="ghost" size="sm" onClick={limparFiltros} className="w-full sm:w-auto">
            <X className="mr-1 h-4 w-4" />
            Limpar
          </Button>
        )}
      </div>

      {filtrando && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          <span>Filtros ativos:</span>
          {busca && (
            <FiltroChip rotulo={`Busca: ${busca}`} onRemover={() => setBusca("")} />
          )}
          {origem && origem !== "todos" && (
            <FiltroChip rotulo={`Origem: ${origem}`} onRemover={() => atualizarFiltro("origem", "")} />
          )}
          {segmento && segmento !== "todos" && (
            <FiltroChip rotulo={`Segmento: ${segmento}`} onRemover={() => atualizarFiltro("segmento", "")} />
          )}
          {contato && contato !== "todos" && (
            <FiltroChip rotulo={`Contato: ${contato === "com" ? "com contato" : "sem contato"}`} onRemover={() => atualizarFiltro("contato", "")} />
          )}
          {tag && tag !== "todos" && (
            <FiltroChip rotulo={`Etiqueta: ${tags.find((t) => t.id === tag)?.nome ?? tag}`} onRemover={() => atualizarFiltro("tag", "")} />
          )}
          {soMeus && <FiltroChip rotulo="Só meus leads" onRemover={() => atualizarFiltro("meus", "")} />}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        {filtrando && (
          <p>
            <span className="font-semibold text-slate-900">{leadsFiltrados.length}</span> de{" "}
            {leads.length} leads
          </p>
        )}
        {updateStatusMutation.isPending && (
          <span className="text-xs text-amber-600">Salvando...</span>
        )}
        {podeEditar && leadsFiltrados.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            className="ml-auto"
            onClick={alternarSelecionarTodos}
          >
            <CheckSquare className="mr-1 h-4 w-4" />
            {todosSelecionados
              ? "Desmarcar todos"
              : `Selecionar todos (${leadsFiltrados.length})`}
          </Button>
        )}
      </div>

      {podeEditar && selecionados.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
          <span className="text-sm font-semibold text-slate-900">
            {selecionados.length} selecionado(s)
          </span>
          <Select
            value={statusLote}
            onValueChange={(v) => setStatusLote(v as LeadStatus)}
          >
            <SelectTrigger className="w-full sm:w-[170px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {STATUS_LABELS[status]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            onClick={() => {
              if (statusLote === "lost") {
                setConfirmarPerdaLote(true)
                return
              }
              aplicarLoteMutation.mutate({ ids: selecionados, status: statusLote })
            }}
            disabled={aplicarLoteMutation.isPending}
          >
            Aplicar status
          </Button>
          <Button
            size="sm"
            onClick={ligarComIA}
            disabled={enviandoIA || vozBloqueadaPorPlano}
            title={vozBloqueadaPorPlano ? "Módulo de voz no plano Profissional" : undefined}
            className="bg-primary"
          >
            <PhoneCall className="mr-1 h-4 w-4" />
            {vozBloqueadaPorPlano ? "Voz no plano Profissional" : enviandoIA ? "Enfileirando..." : "Ligar com IA"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={chamarNoWhatsApp}
            disabled={enviandoWhats}
          >
            <MessageCircle className="mr-1 h-4 w-4 text-emerald-600" />
            {enviandoWhats ? "Enviando..." : "Chamar no WhatsApp"}
          </Button>
          <Select value={formatoWhats} onValueChange={(v) => setFormatoWhats(v as "texto" | "audio")}>
            <SelectTrigger className="w-[118px]" aria-label="Formato da primeira mensagem">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="texto">Texto</SelectItem>
              <SelectItem value="audio">Áudio</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={exportarSelecionados}>
            <Download className="mr-1 h-4 w-4" />
            Exportar
          </Button>
          {podeExcluir && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setConfirmarExclusaoLote(true)}
              disabled={excluirLoteMutation.isPending}
            >
              <Trash2 className="mr-1 h-4 w-4" />
              Apagar selecionados
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSelecionados([])}
          >
            Limpar seleção
          </Button>
        </div>
      )}

      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div
          ref={scrollTopoRef}
          onScroll={(evento) => {
            const colunas = scrollColunasRef.current
            if (
              colunas &&
              Math.abs(colunas.scrollLeft - evento.currentTarget.scrollLeft) > 1
            ) {
              colunas.scrollLeft = evento.currentTarget.scrollLeft
            }
          }}
          className="overflow-x-auto overflow-y-hidden pb-2"
          aria-label="Rolagem horizontal dos estágios"
        >
          <div
            className="h-1"
            style={{ width: larguraColunas > 0 ? larguraColunas : "100%" }}
          />
        </div>
        <div
          ref={scrollColunasRef}
          onScroll={(evento) => {
            const topo = scrollTopoRef.current
            if (
              topo &&
              Math.abs(topo.scrollLeft - evento.currentTarget.scrollLeft) > 1
            ) {
              topo.scrollLeft = evento.currentTarget.scrollLeft
            }
          }}
          className="overflow-x-auto pb-4 snap-x snap-mandatory sm:snap-none"
        >
          <div className="flex gap-3 sm:gap-4 min-w-max">
            {STATUSES.map((status) => {
              const columnLeads = leadsFiltrados.filter((lead) => lead.status === status)
              return (
                <KanbanColumn
                  key={status}
                  status={status}
                  title={STATUS_LABELS[status]}
                  leads={columnLeads}
                  total={columnLeads.reduce(
                    (sum, lead) => sum + (Number(lead.value) || 0),
                    0
                  )}
                  compactarVazia={filtrando}
                  interacoesPorLead={interacoesPorLead}
                  tagsPorLead={tagsPorLead}
                  diasPorLead={diasPorLead}
                  selecionados={selecionados}
                  onToggleSelecao={podeEditar ? alternarSelecao : undefined}
                  onAbrirLead={setLeadDetalhesId}
                  onCriar={
                    podeEditar
                      ? (s) => onNovoLead?.(s, pipelineAtivo || undefined)
                      : undefined
                  }
                  limite={limiteColuna}
                  onMostrarMais={() => setLimiteColuna((valor) => valor + 40)}
                />
              )
            })}
          </div>
        </div>
        <DragOverlay>
          {activeLead ? (
            <div className="opacity-90">
              <KanbanCard
                lead={activeLead}
                status={activeLead.status}
                interacoes={interacoesPorLead[activeLead.id] ?? 0}
                tags={tagsPorLead[activeLead.id] ?? []}
                diasNoEstagio={diasPorLead[activeLead.id] ?? 0}
                onAbrir={() => {}}
              />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {leadDetalhesId && (
        <LeadDetailsSheet
          leadId={leadDetalhesId}
          open={!!leadDetalhesId}
          onOpenChange={(valor) => !valor && setLeadDetalhesId(null)}
        />
      )}

      <Dialog open={!!leadParaPerda} onOpenChange={(valor) => !valor && setLeadParaPerda(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Motivo da perda</DialogTitle>
            <DialogDescription>
              Esse motivo entra no relatório de perdas.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Motivo</Label>
            <Select value={motivoPerda} onValueChange={setMotivoPerda}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MOTIVOS_PERDA.map((motivo) => (
                  <SelectItem key={motivo.value} value={motivo.value}>
                    {motivo.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLeadParaPerda(null)}>
              Cancelar
            </Button>
            <Button onClick={confirmarPerda}>Confirmar perda</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={confirmarPerdaLote}
        onOpenChange={(valor) => !valor && setConfirmarPerdaLote(false)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Motivo da perda em lote</DialogTitle>
            <DialogDescription>
              O mesmo motivo será aplicado aos {selecionados.length} lead(s)
              selecionado(s) e entrará no relatório de perdas.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Motivo</Label>
            <Select value={motivoPerdaLote} onValueChange={setMotivoPerdaLote}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MOTIVOS_PERDA.map((motivo) => (
                  <SelectItem key={motivo.value} value={motivo.value}>
                    {motivo.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmarPerdaLote(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={aplicarLoteMutation.isPending}
              onClick={() =>
                aplicarLoteMutation.mutate({
                  ids: selecionados,
                  status: "lost",
                  lostReason: motivoPerdaLote,
                })
              }
            >
              Confirmar perda em lote
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={confirmarExclusaoLote}
        onOpenChange={(valor) => !valor && setConfirmarExclusaoLote(false)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Apagar {selecionados.length} lead(s)?
            </DialogTitle>
            <DialogDescription>
              Essa ação não pode ser desfeita. Serão removidos definitivamente
              os dados do lead, interações, etiquetas, follow-ups,
              apresentações, conversas, ligações e gravações vinculadas.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmarExclusaoLote(false)}
              disabled={excluirLoteMutation.isPending}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={() => excluirLoteMutation.mutate(selecionados)}
              disabled={excluirLoteMutation.isPending || !selecionados.length}
            >
              <Trash2 className="mr-1 h-4 w-4" />
              {excluirLoteMutation.isPending
                ? "Apagando..."
                : "Apagar definitivamente"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialogoPipeline}
        onOpenChange={(valor) => !valor && setDialogoPipeline(false)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Novo pipeline</DialogTitle>
            <DialogDescription>
              Separe operações diferentes no mesmo CRM.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="nome-pipeline">Nome</Label>
            <Input
              id="nome-pipeline"
              value={novoPipeline}
              onChange={(evento) => setNovoPipeline(evento.target.value)}
              placeholder="Ex.: Prospecção Sul"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogoPipeline(false)}>
              Cancelar
            </Button>
            <Button
              disabled={!novoPipeline.trim() || criarPipeline.isPending}
              onClick={() =>
                criarPipeline.mutate(novoPipeline, {
                  onSuccess: () => {
                    setNovoPipeline("")
                    setDialogoPipeline(false)
                    toast({ title: "Pipeline criado." })
                  },
                })
              }
            >
              Criar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
