"use client"

import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AlertTriangle,
  CalendarCheck,
  CircleDollarSign,
  Clock3,
  Filter,
  MessageCircleMore,
  Plus,
  Target,
  Trash2,
  TrendingUp,
  Users,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { formatBRL, normalizar } from "@/lib/utils"
import type { Lead } from "@/types/database"

interface AgendamentoResumo {
  id: string
  lead_id: string | null
  status: string
  start_at: string
  created_at: string
  assigned_to: string | null
}

interface Investimento {
  id: string
  campaign_id: string | null
  campaign_name: string
  period_start: string
  period_end: string
  amount: number
  source: string
}

interface ConversaPendente {
  id: string
  contato: string
  updated_at: string
  leads?: { name: string | null; company: string | null } | null
}

function chaveCampanha(nome: string | null | undefined): string {
  return normalizar(nome ?? "").trim()
}

function percentil(valores: number[], p: number): number {
  if (!valores.length) return 0
  const ordenados = [...valores].sort((a, b) => a - b)
  const indice = Math.min(
    ordenados.length - 1,
    Math.max(0, Math.ceil((p / 100) * ordenados.length) - 1)
  )
  return ordenados[indice]
}

function minutosEntre(inicio: string, fim: string): number {
  return Math.max(0, (new Date(fim).getTime() - new Date(inicio).getTime()) / 60000)
}

function dinheiroOuTraco(valor: number): string {
  return Number.isFinite(valor) && valor > 0 ? formatBRL(valor) : "—"
}

const DIA_MS = 86400000

/** Rateia o investimento pela interseção de dias com a janela analisada. */
function investimentoNaJanela(
  item: Investimento,
  inicioJanelaMs: number,
  fimJanelaMs: number
): number {
  const inicio = Date.parse(`${item.period_start}T00:00:00Z`)
  const fim = Date.parse(`${item.period_end}T00:00:00Z`)
  if (!Number.isFinite(inicio) || !Number.isFinite(fim) || fim < inicio) return 0
  const de = Math.max(inicio, inicioJanelaMs)
  const ate = Math.min(fim, fimJanelaMs)
  if (ate < de) return 0
  const diasTotais = Math.floor((fim - inicio) / DIA_MS) + 1
  const diasIntersecao = Math.floor((ate - de) / DIA_MS) + 1
  return Number(item.amount || 0) * (diasIntersecao / diasTotais)
}

export default function ConversaoPage() {
  const { workspaceId, podeGerenciar, usuario } = useEquipe()
  const { data: planoData } = usePlano()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const supabase = createClient()
  const [periodo, setPeriodo] = useState("30")
  const [mostrarSpend, setMostrarSpend] = useState(false)
  const [campanha, setCampanha] = useState("")
  const [campanhaId, setCampanhaId] = useState("")
  const [inicio, setInicio] = useState(() => {
    const data = new Date()
    data.setDate(data.getDate() - 30)
    return data.toISOString().slice(0, 10)
  })
  const [fim, setFim] = useState(() => new Date().toISOString().slice(0, 10))
  const [valor, setValor] = useState("")

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["conversao", workspaceId],
    queryFn: async () => {
      const [leads, agendamentos, investimentos, pendentes] = await Promise.all([
        supabase.from("leads").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
        supabase
          .from("appointments")
          .select("id, lead_id, status, start_at, created_at, assigned_to")
          .eq("workspace_id", workspaceId),
        supabase
          .from("marketing_spend")
          .select("id, campaign_id, campaign_name, period_start, period_end, amount, source")
          .eq("workspace_id", workspaceId)
          .order("period_start", { ascending: false }),
        supabase
          .from("conversations")
          .select("id, contato, updated_at, leads(name, company)", { count: "exact" })
          .eq("workspace_id", workspaceId)
          .eq("status", "pendente")
          .order("updated_at", { ascending: true })
          .limit(20),
      ])
      const erro = leads.error || agendamentos.error || investimentos.error || pendentes.error
      if (erro) throw erro
      return {
        leads: (leads.data ?? []) as Lead[],
        agendamentos: (agendamentos.data ?? []) as AgendamentoResumo[],
        investimentos: (investimentos.data ?? []) as Investimento[],
        pendentes: (pendentes.data ?? []) as unknown as ConversaPendente[],
        pendentesTotal: pendentes.count ?? pendentes.data?.length ?? 0,
      }
    },
    enabled: !!workspaceId,
    refetchInterval: 60000,
  })

  const criarSpend = useMutation({
    mutationFn: async () => {
      const amount = Number(valor.replace(",", "."))
      if (!campanha.trim()) throw new Error("Informe o nome da campanha.")
      if (!inicio || !fim || fim < inicio) throw new Error("Período inválido.")
      if (!Number.isFinite(amount) || amount <= 0) throw new Error("Informe um investimento válido.")
      const { error } = await supabase.from("marketing_spend").insert({
        workspace_id: workspaceId,
        campaign_name: campanha.trim(),
        campaign_id: campanhaId.trim() || null,
        period_start: inicio,
        period_end: fim,
        amount,
        source: "manual",
        created_by: usuario?.id ?? null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      toast({ title: "Investimento registrado." })
      setCampanha("")
      setCampanhaId("")
      setValor("")
      queryClient.invalidateQueries({ queryKey: ["conversao"] })
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao registrar investimento",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  const removerSpend = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("marketing_spend")
        .delete()
        .eq("id", id)
        .eq("workspace_id", workspaceId)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["conversao"] }),
    onError: (erro: any) =>
      toast({
        title: "Erro ao remover investimento",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  const metricas = useMemo(() => {
    const leads = data?.leads ?? []
    const agendamentos = data?.agendamentos ?? []
    const investimentos = data?.investimentos ?? []
    const agora = new Date()
    const corte =
      periodo === "all"
        ? null
        : new Date(agora.getTime() - Number(periodo) * 86400000)
    const coorte = corte
      ? leads.filter((lead) => new Date(lead.created_at) >= corte)
      : leads
    const idsCoorte = new Set(coorte.map((lead) => lead.id))
    const agCoorte = agendamentos.filter(
      (item) => item.lead_id && idsCoorte.has(item.lead_id)
    )

    const temposResposta = coorte
      .filter((lead) => lead.first_contact_at)
      .map((lead) => minutosEntre(lead.created_at, lead.first_contact_at as string))
      .filter((valor) => valor >= 0 && valor < 60 * 24 * 30)

    const qualificados = coorte.filter((lead) => lead.qualified).length
    const contatados = coorte.filter(
      (lead) => lead.first_contact_at || lead.status !== "new"
    ).length
    const reunioes = new Set(
      agCoorte
        .filter((item) => item.status !== "cancelado")
        .map((item) => item.lead_id as string)
    ).size
    const realizadas = agCoorte.filter((item) => item.status === "concluido").length
    const noShow = agCoorte.filter((item) => item.status === "no_show").length
    const ganhos = coorte.filter((lead) => lead.status === "closed")
    const receita = ganhos.reduce(
      (soma, lead) => soma + Number(lead.closed_value ?? lead.value ?? 0),
      0
    )
    const inicioJanelaMs = corte
      ? Date.UTC(corte.getFullYear(), corte.getMonth(), corte.getDate())
      : Date.UTC(1970, 0, 1)
    const fimJanelaMs = Date.UTC(
      agora.getFullYear(),
      agora.getMonth(),
      agora.getDate()
    )

    type GrupoCampanha = {
      nome: string
      aliases: Set<string>
      leads: number
      qualificados: number
      reunioes: Set<string>
      realizadas: number
      ganhos: number
      receita: number
      investimento: number
    }

    const campanhas = new Map<string, GrupoCampanha>()
    let totalInvestido = 0

    function aliasesCampanha(
      campaignId: string | null | undefined,
      campaignName: string | null | undefined
    ): string[] {
      const lista: string[] = []
      if (campaignId?.trim()) lista.push(`id:${campaignId.trim()}`)
      const nome = chaveCampanha(campaignName)
      if (nome && nome !== "sem campanha") lista.push(`nome:${nome}`)
      return lista
    }

    function obterGrupo(
      campaignId: string | null | undefined,
      campaignName: string | null | undefined,
      fallbackName: string
    ): GrupoCampanha {
      const aliases = aliasesCampanha(campaignId, campaignName)
      const nome = campaignName?.trim() || campaignId?.trim() || fallbackName
      const chave =
        aliases[0] ?? `sem:${chaveCampanha(fallbackName) || "campanha"}`
      let existente: GrupoCampanha | undefined
      for (const alias of aliases) {
        existente = Array.from(campanhas.values()).find((item) =>
          item.aliases.has(alias)
        )
        if (existente) break
      }
      if (!existente) existente = campanhas.get(chave)
      if (existente) {
        aliases.forEach((alias) => existente?.aliases.add(alias))
        return existente
      }

      const novo: GrupoCampanha = {
        nome,
        aliases: new Set(aliases),
        leads: 0,
        qualificados: 0,
        reunioes: new Set(),
        realizadas: 0,
        ganhos: 0,
        receita: 0,
        investimento: 0,
      }
      campanhas.set(chave, novo)
      return novo
    }

    function grupoDoLead(lead: Lead) {
      if (lead.campaign_name || lead.campaign_id) {
        return obterGrupo(
          lead.campaign_id,
          lead.campaign_name,
          lead.campaign_name || lead.campaign_id || "Sem campanha"
        )
      }
      return obterGrupo(
        null,
        lead.ad_title || lead.ad_id,
        lead.ad_title || lead.ad_id || "Sem campanha"
      )
    }

    for (const lead of coorte) {
      const item = grupoDoLead(lead)
      item.leads += 1
      if (lead.qualified) item.qualificados += 1
      if (lead.status === "closed") {
        item.ganhos += 1
        item.receita += Number(lead.closed_value ?? lead.value ?? 0)
      }
    }

    const leadsPorId = new Map(coorte.map((lead) => [lead.id, lead]))
    for (const agendamento of agCoorte) {
      const lead = agendamento.lead_id ? leadsPorId.get(agendamento.lead_id) : null
      if (!lead) continue
      const item = grupoDoLead(lead)
      if (agendamento.status !== "cancelado") {
        item.reunioes.add(agendamento.lead_id as string)
      }
      if (agendamento.status === "concluido") item.realizadas += 1
    }

    for (const investimento of investimentos) {
      const valorPeriodo = investimentoNaJanela(
        investimento,
        inicioJanelaMs,
        fimJanelaMs
      )
      if (valorPeriodo <= 0) continue
      const destino = obterGrupo(
        investimento.campaign_id,
        investimento.campaign_name,
        investimento.campaign_name || "Sem campanha"
      )
      destino.investimento += valorPeriodo
      totalInvestido += valorPeriodo
    }

    const linhasCampanha = Array.from(campanhas.values())
      .map(({ aliases: _aliases, ...item }) => ({
        ...item,
        nome: item.nome || "Sem campanha",
        reunioes: item.reunioes.size,
      }))
      .sort((a, b) => b.leads - a.leads || b.investimento - a.investimento)

    const primeiroContato = coorte.filter((lead) => lead.first_contact_at).length
    const taxaQualificacao = coorte.length
      ? Math.round((qualificados / coorte.length) * 100)
      : 0
    const taxaRealizacao =
      realizadas + noShow > 0
        ? Math.round((realizadas / (realizadas + noShow)) * 100)
        : 0

    const semContatoTodos = coorte
      .filter((lead) => !lead.first_contact_at && lead.status === "new")
      .filter(
        (lead) => Date.now() - new Date(lead.created_at).getTime() > 15 * 60000
      )
    const semContato = semContatoTodos.slice(0, 10)

    const proximasReunioes = agendamentos
      .filter(
        (item) =>
          ["agendado", "confirmado"].includes(item.status) &&
          new Date(item.start_at) >= agora
      )
      .sort(
        (a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime()
      )
      .slice(0, 5)

    return {
      total: coorte.length,
      contatados,
      primeiroContato,
      qualificados,
      taxaQualificacao,
      reunioes,
      realizadas,
      noShow,
      taxaRealizacao,
      ganhos: ganhos.length,
      receita,
      totalInvestido,
      tempoMediano: percentil(temposResposta, 50),
      tempoP95: percentil(temposResposta, 95),
      custoQualificado: qualificados ? totalInvestido / qualificados : 0,
      custoReuniao: realizadas ? totalInvestido / realizadas : 0,
      roas: totalInvestido ? receita / totalInvestido : 0,
      campanhas: linhasCampanha,
      semContato,
      totalSemContato: semContatoTodos.length,
      totalPendentes: data?.pendentesTotal ?? (data?.pendentes ?? []).length,
      proximasReunioes,
    }
  }, [data, periodo])

  if (isLoading) {
    return <div className="h-64 animate-pulse rounded-xl bg-slate-100" />
  }

  if (isError) {
    return (
      <Card className="border-rose-200 bg-rose-50/40">
        <CardContent className="space-y-3 p-6">
          <p className="font-semibold text-rose-900">
            Não foi possível carregar os indicadores de conversão.
          </p>
          <p className="text-sm text-rose-700">
            {error instanceof Error ? error.message : "Tente novamente."}
          </p>
          <Button variant="outline" onClick={() => refetch()}>
            Tentar novamente
          </Button>
        </CardContent>
      </Card>
    )
  }

  if (planoData?.plano && !planoData.plano.supports_roi) {
    return (
      <div className="space-y-6">
        <div>
          <p className="eyebrow">CRESCIMENTO</p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Conversão de campanhas
          </h1>
        </div>
        <Card className="border-dashed border-slate-300 bg-slate-50">
          <CardContent className="space-y-3 p-8 text-center">
            <p className="text-lg font-extrabold text-slate-900">
              Relatórios de campanha e ROI estão no plano Profissional
            </p>
            <p className="mx-auto max-w-md text-sm text-slate-600">
              Seu plano atual ({planoData.plano.nome}) inclui os relatórios
              básicos em Relatórios. Faça upgrade para ver custo por reunião,
              retorno por campanha e a fila de atenção.
            </p>
            <Button asChild className="bg-primary text-primary-foreground hover:bg-primary/90">
              <Link href="/configuracoes">Ver meu plano</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  const pendentes = data?.pendentes ?? []
  const investimentos = data?.investimentos ?? []

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">CRESCIMENTO</p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Conversão de campanhas
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Do clique no anúncio à reunião realizada e à receita.
          </p>
        </div>
        <Select value={periodo} onValueChange={setPeriodo}>
          <SelectTrigger className="w-full sm:w-[190px]">
            <Filter className="mr-2 h-4 w-4 text-slate-400" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7">Últimos 7 dias</SelectItem>
            <SelectItem value="30">Últimos 30 dias</SelectItem>
            <SelectItem value="90">Últimos 90 dias</SelectItem>
            <SelectItem value="all">Todo o período</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador
          titulo="Leads no período"
          valor={String(metricas.total)}
          detalhe={`${metricas.contatados} contatado(s)`}
          icone={Users}
        />
        <Indicador
          titulo="1ª resposta (mediana)"
          valor={
            metricas.primeiroContato
              ? `${metricas.tempoMediano.toFixed(1)} min`
              : "—"
          }
          detalhe={`P95: ${metricas.tempoP95.toFixed(1)} min`}
          icone={Clock3}
        />
        <Indicador
          titulo="Qualificados"
          valor={`${metricas.taxaQualificacao}%`}
          detalhe={`${metricas.qualificados} lead(s)`}
          icone={Target}
          tom="verde"
        />
        <Indicador
          titulo="Reuniões realizadas"
          valor={String(metricas.realizadas)}
          detalhe={`${metricas.reunioes} agendada(s) · ${metricas.taxaRealizacao}% comparecimento`}
          icone={CalendarCheck}
          tom="verde"
        />
        <Indicador
          titulo="Ganhos"
          valor={String(metricas.ganhos)}
          detalhe={formatBRL(metricas.receita)}
          icone={TrendingUp}
          tom="verde"
        />
        <Indicador
          titulo="Investimento registrado"
          valor={formatBRL(metricas.totalInvestido)}
          detalhe="Mídia no período"
          icone={CircleDollarSign}
          tom="neutro"
        />
        <Indicador
          titulo="Custo por reunião"
          valor={dinheiroOuTraco(metricas.custoReuniao)}
          detalhe={`Custo/qualificado: ${dinheiroOuTraco(metricas.custoQualificado)}`}
          icone={CircleDollarSign}
          tom="ambar"
        />
        <Indicador
          titulo="ROAS atribuído"
          valor={metricas.totalInvestido ? `${metricas.roas.toFixed(1)}x` : "—"}
          detalhe="Receita ganha ÷ investimento"
          icone={TrendingUp}
          tom="ambar"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>Funil por campanha</CardTitle>
            {podeGerenciar && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setMostrarSpend((valor) => !valor)}
              >
                <Plus className="mr-1 h-4 w-4" />
                Investimento
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {metricas.campanhas.length === 0 ? (
              <p className="text-sm text-slate-500">
                Ainda não há leads no período selecionado.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="text-[10px] uppercase tracking-wider text-slate-400">
                    <tr className="border-b border-slate-100">
                      <th className="py-2 pr-3 font-semibold">Campanha</th>
                      <th className="px-2 py-2 text-right font-semibold">Leads</th>
                      <th className="px-2 py-2 text-right font-semibold">Qualif.</th>
                      <th className="px-2 py-2 text-right font-semibold">Reuniões</th>
                      <th className="px-2 py-2 text-right font-semibold">Realizadas</th>
                      <th className="px-2 py-2 text-right font-semibold">Ganhos</th>
                      <th className="px-2 py-2 text-right font-semibold">Receita</th>
                      <th className="px-2 py-2 text-right font-semibold">Invest.</th>
                      <th className="py-2 pl-2 text-right font-semibold">Custo/reunião</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metricas.campanhas.map((item) => (
                      <tr key={item.nome} className="border-b border-slate-50">
                        <td className="max-w-[210px] truncate py-2.5 pr-3 font-semibold text-slate-800" title={item.nome}>
                          {item.nome}
                        </td>
                        <td className="px-2 py-2.5 text-right">{item.leads}</td>
                        <td className="px-2 py-2.5 text-right">{item.qualificados}</td>
                        <td className="px-2 py-2.5 text-right">{item.reunioes}</td>
                        <td className="px-2 py-2.5 text-right font-semibold text-emerald-700">
                          {item.realizadas}
                        </td>
                        <td className="px-2 py-2.5 text-right">{item.ganhos}</td>
                        <td className="px-2 py-2.5 text-right">{formatBRL(item.receita)}</td>
                        <td className="px-2 py-2.5 text-right">{formatBRL(item.investimento)}</td>
                        <td className="py-2.5 pl-2 text-right">
                          {dinheiroOuTraco(item.realizadas ? item.investimento / item.realizadas : 0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-[11px] text-slate-400">
              Indicadores de coorte: considera leads criados no período. A
              atribuição usa os campos de campanha do lead; preencha-os no
              detalhe do lead ou receba o ID automático do clique em anúncio.
            </p>

            {mostrarSpend && podeGerenciar && (
              <div className="space-y-3 rounded-lg border border-dashed border-slate-300 p-3">
                <p className="text-xs font-bold text-slate-600">
                  Registrar investimento manual
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Campanha *</Label>
                    <Input
                      value={campanha}
                      onChange={(evento) => setCampanha(evento.target.value)}
                      placeholder="Mesmo nome usado no lead"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">ID da campanha</Label>
                    <Input
                      value={campanhaId}
                      onChange={(evento) => setCampanhaId(evento.target.value)}
                      placeholder="Opcional"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Início</Label>
                    <Input
                      type="date"
                      value={inicio}
                      onChange={(evento) => setInicio(evento.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Fim</Label>
                    <Input
                      type="date"
                      value={fim}
                      onChange={(evento) => setFim(evento.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Valor investido (R$) *</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={valor}
                      onChange={(evento) => setValor(evento.target.value)}
                    />
                  </div>
                  <div className="flex items-end">
                    <Button
                      onClick={() => criarSpend.mutate()}
                      disabled={criarSpend.isPending}
                    >
                      {criarSpend.isPending ? "Salvando..." : "Registrar"}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {investimentos.length > 0 && (
              <div className="space-y-1.5 border-t border-slate-100 pt-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Investimentos registrados
                </p>
                {investimentos.slice(0, 8).map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center gap-2 text-xs text-slate-600"
                  >
                    <span className="font-semibold text-slate-800">{item.campaign_name}</span>
                    <span>
                      {new Date(`${item.period_start}T12:00:00`).toLocaleDateString("pt-BR")}–
                      {new Date(`${item.period_end}T12:00:00`).toLocaleDateString("pt-BR")}
                    </span>
                    <span className="ml-auto font-semibold">{formatBRL(item.amount)}</span>
                    {podeGerenciar && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6 text-destructive"
                        onClick={() => removerSpend.mutate(item.id)}
                        title="Remover investimento"
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                Fila de atenção
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <p className="text-xs font-bold text-slate-700">
                  Novos sem primeiro contato ({metricas.totalSemContato})
                </p>
                {metricas.semContato.length === 0 ? (
                  <p className="mt-1 text-xs text-slate-500">
                    Nenhum lead novo aguardando há mais de 15 minutos.
                  </p>
                ) : (
                  <div className="mt-1.5 space-y-1.5">
                    {metricas.semContato.map((lead) => (
                      <div
                        key={lead.id}
                        className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs"
                      >
                        <span className="min-w-0 flex-1 truncate font-semibold text-amber-900">
                          {lead.name}
                        </span>
                        <span className="shrink-0 text-amber-700">
                          {Math.floor(
                            (Date.now() - new Date(lead.created_at).getTime()) / 60000
                          )}{" "}
                          min
                        </span>
                      </div>
                    ))}
                    {metricas.totalSemContato > 10 && (
                      <p className="text-[11px] text-slate-400">
                        Mostrando os 10 mais recentes.
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="border-t border-slate-100 pt-3">
                <p className="flex items-center gap-1 text-xs font-bold text-slate-700">
                  <MessageCircleMore className="h-3.5 w-3.5" />
                  Handoffs aguardando humano ({metricas.totalPendentes})
                </p>
                {pendentes.length === 0 ? (
                  <p className="mt-1 text-xs text-slate-500">
                    Nenhuma conversa pendente.
                  </p>
                ) : (
                  <div className="mt-1.5 space-y-1.5">
                    {pendentes.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs"
                      >
                        <span className="min-w-0 flex-1 truncate font-semibold text-rose-900">
                          {item.leads?.name || item.contato}
                        </span>
                        <Badge variant="outline" className="shrink-0 border-rose-200 text-[10px] text-rose-700">
                          {Math.floor(
                            (Date.now() - new Date(item.updated_at).getTime()) / 60000
                          )}{" "}
                          min
                        </Badge>
                      </div>
                    ))}
                    {metricas.totalPendentes > 20 && (
                      <p className="text-[11px] text-slate-400">
                        Mostrando os 20 mais antigos.
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="border-t border-slate-100 pt-3">
                <p className="text-xs font-bold text-slate-700">
                  Próximas reuniões ({metricas.proximasReunioes.length})
                </p>
                {metricas.proximasReunioes.length === 0 ? (
                  <p className="mt-1 text-xs text-slate-500">
                    Nenhuma reunião futura agendada.
                  </p>
                ) : (
                  <div className="mt-1.5 space-y-1.5">
                    {metricas.proximasReunioes.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-md border border-slate-200 px-2 py-1.5 text-xs"
                      >
                        <p className="font-semibold text-slate-800">
                          {new Date(item.start_at).toLocaleString("pt-BR", {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                        <p className="text-slate-500">{item.status}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

function Indicador({
  titulo,
  valor,
  detalhe,
  icone: Icone,
  tom = "primario",
}: {
  titulo: string
  valor: string
  detalhe: string
  icone: typeof Users
  tom?: "primario" | "verde" | "ambar" | "neutro"
}) {
  const tons = {
    primario: "bg-primary/10 text-primary",
    verde: "bg-emerald-50 text-emerald-600",
    ambar: "bg-amber-50 text-amber-600",
    neutro: "bg-slate-100 text-slate-600",
  }
  return (
    <div className="surface surface-hover flex items-start gap-3 p-4">
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tons[tom]}`}>
        <Icone className="h-[18px] w-[18px]" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {titulo}
        </p>
        <p className="mt-1 truncate text-lg font-extrabold tracking-tight text-slate-900">
          {valor}
        </p>
        <p className="mt-0.5 truncate text-[11px] text-slate-500">{detalhe}</p>
      </div>
    </div>
  )
}
