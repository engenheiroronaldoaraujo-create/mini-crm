"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { formatBRL } from "@/lib/utils"
import { labelMotivoPerda } from "@/lib/labels"
import type { Lead, StageHistory } from "@/types/database"

const MESES = 6

function mesLabel(data: Date): string {
  return data.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")
}

export default function RelatoriosPage() {
  const router = useRouter()
  const [leads, setLeads] = useState<Lead[]>([])
  const [historico, setHistorico] = useState<StageHistory[]>([])
  const [carregando, setCarregando] = useState(true)

  useEffect(() => {
    async function carregar() {
      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) {
        router.push("/auth/login")
        return
      }

      const [respLeads, respHistorico] = await Promise.all([
        (supabase.from("leads") as any).select("*").order("created_at", { ascending: false }),
        (supabase.from("stage_history") as any).select("*").order("created_at", { ascending: false }),
      ])

      setLeads((respLeads.data ?? []) as Lead[])
      setHistorico((respHistorico.data ?? []) as StageHistory[])
      setCarregando(false)
    }
    void carregar()
  }, [router])

  const dados = useMemo(() => {
    const hoje = new Date()
    const meses: { label: string; valor: number; quantidade: number }[] = []
    for (let i = MESES - 1; i >= 0; i--) {
      const data = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1)
      const fim = new Date(data.getFullYear(), data.getMonth() + 1, 1)
      const ganhos = historico.filter((item) => {
        if (item.para !== "closed") return false
        const quando = new Date(item.created_at)
        return quando >= data && quando < fim
      })
      meses.push({
        label: mesLabel(data),
        valor: ganhos.reduce(
          (soma, item) =>
            soma + (Number(leads.find((lead) => lead.id === item.lead_id)?.value) || 0),
          0
        ),
        quantidade: ganhos.length,
      })
    }

    function conversao(chave: "source" | "segmento") {
      const mapa = new Map<string, { total: number; ganhos: number }>()
      leads
        .filter((lead) => ["closed", "lost"].includes(lead.status))
        .forEach((lead) => {
          const grupo = (lead[chave] as string | null) || "Não informado"
          const atual = mapa.get(grupo) ?? { total: 0, ganhos: 0 }
          atual.total += 1
          if (lead.status === "closed") atual.ganhos += 1
          mapa.set(grupo, atual)
        })
      return Array.from(mapa.entries())
        .map(([grupo, valores]) => ({
          grupo,
          ...valores,
          taxa: Math.round((valores.ganhos / valores.total) * 100),
        }))
        .sort((a, b) => b.total - a.total)
    }

    const perdas = new Map<string, number>()
    leads
      .filter((lead) => lead.status === "lost")
      .forEach((lead) => {
        const motivo = labelMotivoPerda(lead.lost_reason)
        perdas.set(motivo, (perdas.get(motivo) ?? 0) + 1)
      })

    const totalGanho = leads
      .filter((lead) => lead.status === "closed")
      .reduce((soma, lead) => soma + (Number(lead.value) || 0), 0)

    return {
      meses,
      origens: conversao("source"),
      segmentos: conversao("segmento"),
      perdas: Array.from(perdas.entries()).sort((a, b) => b[1] - a[1]),
      totalGanho,
    }
  }, [leads, historico])

  if (carregando) {
    return <div className="h-64 animate-pulse rounded-lg bg-slate-100" />
  }

  const maiorMes = Math.max(...dados.meses.map((item) => item.valor), 1)

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow">ANÁLISE</p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Relatórios</h1>
        <p className="mt-1 text-sm text-slate-600">
          Conversão, receita e motivos de perda
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Ganhos por mês</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex h-48 items-end gap-2">
              {dados.meses.map((item) => (
                <div key={item.label} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-[10px] text-slate-500">
                    {item.quantidade || ""}
                  </span>
                  <div
                    className="w-full rounded-t bg-primary/80"
                    style={{ height: `${Math.max(4, (item.valor / maiorMes) * 100)}%` }}
                    title={formatBRL(item.valor)}
                  />
                  <span className="text-xs text-slate-600">{item.label}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-900">
              Total ganho: {formatBRL(dados.totalGanho)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Motivos de perda</CardTitle>
          </CardHeader>
          <CardContent>
            {dados.perdas.length === 0 && (
              <p className="text-sm text-slate-500">Nenhuma perda registrada.</p>
            )}
            <div className="space-y-2">
              {dados.perdas.map(([motivo, quantidade]) => (
                <div key={motivo} className="flex items-center justify-between text-sm">
                  <span className="text-slate-700">{motivo}</span>
                  <span className="font-semibold">{quantidade}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {[
          { titulo: "Conversão por origem", linhas: dados.origens },
          { titulo: "Conversão por segmento", linhas: dados.segmentos },
        ].map((bloco) => (
          <Card key={bloco.titulo}>
            <CardHeader>
              <CardTitle>{bloco.titulo}</CardTitle>
            </CardHeader>
            <CardContent>
              {bloco.linhas.length === 0 && (
                <p className="text-sm text-slate-500">Sem dados finalizados.</p>
              )}
              <div className="space-y-3">
                {bloco.linhas.map((linha) => (
                  <div key={linha.grupo}>
                    <div className="flex justify-between text-xs">
                      <span className="truncate text-slate-700">{linha.grupo}</span>
                      <span className="font-semibold">
                        {linha.taxa}% ({linha.ganhos}/{linha.total})
                      </span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-slate-100">
                      <div
                        className="h-2 rounded-full bg-primary"
                        style={{ width: `${linha.taxa}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Button variant="outline" onClick={() => router.push("/dashboard")}>
        Voltar ao funil
      </Button>
    </div>
  )
}
