"use client"

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { formatDistanceToNow } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Activity, DollarSign, ShieldCheck } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { useEquipe } from "@/hooks/use-equipe"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { formatUSD } from "@/lib/utils"

interface Uso {
  id: string
  workspace_id: string
  provedor: string
  recurso: string
  quantidade: number
  unidade: string
  custo_usd: number
  referencia_id: string | null
  created_at: string
}

interface Auditoria {
  id: string
  workspace_id: string
  ator: string | null
  acao: string
  entidade: string
  entidade_id: string | null
  detalhe: Record<string, unknown>
  created_at: string
}

const ACAO_LABEL: Record<string, string> = {
  ativar_versao_prompt: "Ativou versão de prompt",
  criar_versao_prompt: "Criou versão de prompt",
  atualizar_base_conhecimento: "Atualizou base de conhecimento",
  atualizar_configuracao_agente: "Atualizou configuração do agente",
  pausar_agente: "Pausou agente",
  retomar_agente: "Retomou agente",
  criar_followup: "Criou follow-up",
  atualizar_status_lead: "Atualizou status de lead",
}

export default function UsoPage() {
  const { workspaceId, membros } = useEquipe()
  const supabase = createClient()
  const [periodo, setPeriodo] = useState("30")

  const desde = useMemo(() => {
    const data = new Date()
    data.setDate(data.getDate() - Number(periodo))
    return data.toISOString()
  }, [periodo])

  const { data: usos = [] } = useQuery({
    queryKey: ["uso", workspaceId, periodo],
    queryFn: async () => {
      const { data, error } = await supabase.from("usage_records")
        .select("*")
        .eq("workspace_id", workspaceId)
        .gte("created_at", desde)
        .order("created_at", { ascending: false })
        .limit(500)
      if (error) throw error
      return (data || []) as Uso[]
    },
    enabled: !!workspaceId,
  })

  const { data: auditoria = [] } = useQuery({
    queryKey: ["auditoria", workspaceId, periodo],
    queryFn: async () => {
      const { data, error } = await supabase.from("audit_log")
        .select("*")
        .eq("workspace_id", workspaceId)
        .gte("created_at", desde)
        .order("created_at", { ascending: false })
        .limit(200)
      if (error) throw error
      return (data || []) as Auditoria[]
    },
    enabled: !!workspaceId,
  })

  const totalUsd = usos.reduce((soma, uso) => soma + Number(uso.custo_usd || 0), 0)
  const porProvedor = usos.reduce<Record<string, number>>((mapa, uso) => {
    mapa[uso.provedor] = (mapa[uso.provedor] ?? 0) + Number(uso.custo_usd || 0)
    return mapa
  }, {})

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">GOVERNANÇA</p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Uso e auditoria
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Consumo de IA, custos e registro das alterações administrativas.
          </p>
        </div>
        <Select value={periodo} onValueChange={setPeriodo}>
          <SelectTrigger className="w-full sm:w-[160px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7">Últimos 7 dias</SelectItem>
            <SelectItem value="30">Últimos 30 dias</SelectItem>
            <SelectItem value="90">Últimos 90 dias</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <DollarSign className="h-[18px] w-[18px]" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Custo estimado
              </p>
              <p className="text-lg font-extrabold text-slate-900">
                {formatUSD(totalUsd)}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Activity className="h-[18px] w-[18px]" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Registros de uso
              </p>
              <p className="text-lg font-extrabold text-slate-900">{usos.length}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <ShieldCheck className="h-[18px] w-[18px]" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Ações auditadas
              </p>
              <p className="text-lg font-extrabold text-slate-900">{auditoria.length}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Custo por provedor</CardTitle>
          </CardHeader>
          <CardContent>
            {Object.keys(porProvedor).length === 0 && (
              <p className="text-sm text-slate-500">
                Nenhum consumo registrado no período. A voz e o WhatsApp começam a
                gravar aqui na Fase 3/5.
              </p>
            )}
            <div className="space-y-2">
              {Object.entries(porProvedor).map(([provedor, valor]) => (
                <div key={provedor} className="flex items-center justify-between text-sm">
                  <span className="capitalize text-slate-700">{provedor}</span>
                  <span className="font-semibold">{formatUSD(valor)}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Últimos registros de uso</CardTitle>
          </CardHeader>
          <CardContent>
            {usos.length === 0 && (
              <p className="text-sm text-slate-500">Sem registros.</p>
            )}
            <div className="space-y-2">
              {usos.slice(0, 10).map((uso) => (
                <div
                  key={uso.id}
                  className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-800">
                      {uso.recurso} · {uso.provedor}
                    </p>
                    <p className="text-slate-400">
                      {uso.quantidade} {uso.unidade}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold">
                    {formatUSD(Number(uso.custo_usd || 0))}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Trilha de auditoria</CardTitle>
        </CardHeader>
        <CardContent>
          {auditoria.length === 0 && (
            <p className="text-sm text-slate-500">
              Nenhuma ação registrada no período. Ativações de prompt, alterações de
              agente e futuras ações do MCP aparecem aqui.
            </p>
          )}
          <div className="space-y-2">
            {auditoria.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-2 text-xs"
              >
                <Badge variant="outline" className="text-[10px]">
                  {item.entidade}
                </Badge>
                <span className="font-semibold text-slate-800">
                  {ACAO_LABEL[item.acao] ?? item.acao}
                </span>
                <span className="text-slate-400">
                  {formatDistanceToNow(new Date(item.created_at), {
                    addSuffix: true,
                    locale: ptBR,
                  })}
                </span>
                <span className="ml-auto text-slate-400">
                  {item.ator
                    ? membros.find((membro) => membro.user_id === item.ator)?.email ||
                      item.ator.slice(0, 8)
                    : "sistema"}
                </span>
                {item.detalhe && Object.keys(item.detalhe).length > 0 && (
                  <span className="w-full truncate text-[10px] text-slate-400">
                    {JSON.stringify(item.detalhe)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
