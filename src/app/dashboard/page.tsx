"use client"

import { KanbanBoard } from "@/components/crm/kanban-board"
import { NewLeadDialog } from "@/components/crm/new-lead-dialog"
import { ImportExportActions } from "@/components/crm/import-export-actions"
import { ImportMapButton } from "@/components/crm/import-map-dialog"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/ui/page-header"
import { Plus } from "lucide-react"
import { Suspense, useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { ArrowRight, Sparkles } from "lucide-react"
import { useEquipe } from "@/hooks/use-equipe"
import type { StatusOnboarding } from "@/lib/onboarding"
import type { LeadStatus } from "@/types/database"

export default function DashboardPage() {
  const { podeEditar } = useEquipe()
  const [isNewLeadOpen, setIsNewLeadOpen] = useState(false)
  const [statusInicial, setStatusInicial] = useState<LeadStatus>("new")
  const [pipelineInicial, setPipelineInicial] = useState("")

  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.get("novo") === "1") {
      setIsNewLeadOpen(true)
      url.searchParams.delete("novo")
      window.history.replaceState({}, "", url.pathname + url.search)
    }
  }, [])

  function abrirNovoLead(status: LeadStatus = "new", pipelineId?: string) {
    setStatusInicial(status)
    setPipelineInicial(pipelineId ?? "")
    setIsNewLeadOpen(true)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pipeline de vendas"
        description="Acompanhe negócios, priorize retornos e feche mais."
        action={
          podeEditar ? (
            <div className="flex flex-wrap items-center gap-2">
              <ImportExportActions />
              <ImportMapButton />
              <Button onClick={() => abrirNovoLead()} className="w-full sm:w-auto">
                <Plus className="mr-2 h-4 w-4" />
                Novo lead
              </Button>
            </div>
          ) : null
        }
      />
      <BannerOnboarding />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-100" />}>
        <KanbanBoard onNovoLead={abrirNovoLead} />
      </Suspense>
      <NewLeadDialog
        open={isNewLeadOpen}
        onOpenChange={setIsNewLeadOpen}
        statusInicial={statusInicial}
        pipelineId={pipelineInicial}
      />
    </div>
  )
}

function BannerOnboarding() {
  const { workspaceId } = useEquipe()
  const { data } = useQuery({
    queryKey: ["onboarding-status", workspaceId],
    queryFn: async () => {
      const resposta = await fetch("/api/onboarding/status", { cache: "no-store" })
      if (!resposta.ok) return null
      return (await resposta.json()) as StatusOnboarding
    },
    enabled: !!workspaceId,
    staleTime: 5 * 60 * 1000,
  })

  if (!data || data.status === "concluido" || !data.proximaEtapa) return null

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground">
      <Sparkles className="h-4 w-4 shrink-0 text-primary" />
      <span className="min-w-0 flex-1">
        <strong>Sua implantação está em {data.percentual}%</strong> · próximo passo:{" "}
        {data.etapas.find((item) => item.chave === data.proximaEtapa)?.rotulo.toLowerCase()}
      </span>
      <Button asChild size="sm" variant="outline">
        <Link href="/onboarding">
          Continuar configuração
          <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
        </Link>
      </Button>
    </div>
  )
}

