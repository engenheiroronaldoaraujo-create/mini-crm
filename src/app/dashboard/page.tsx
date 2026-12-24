"use client"

import { KanbanBoard } from "@/components/crm/kanban-board"
import { NewLeadDialog } from "@/components/crm/new-lead-dialog"
import { ImportExportActions } from "@/components/crm/import-export-actions"
import { ImportMapButton } from "@/components/crm/import-map-dialog"
import { Button } from "@/components/ui/button"
import { Plus } from "lucide-react"
import { Suspense, useState } from "react"
import { useEquipe } from "@/hooks/use-equipe"
import type { LeadStatus } from "@/types/database"

export default function DashboardPage() {
  const { podeEditar } = useEquipe()
  const [isNewLeadOpen, setIsNewLeadOpen] = useState(false)
  const [statusInicial, setStatusInicial] = useState<LeadStatus>("new")
  const [pipelineInicial, setPipelineInicial] = useState("")

  function abrirNovoLead(status: LeadStatus = "new", pipelineId?: string) {
    setStatusInicial(status)
    setPipelineInicial(pipelineId ?? "")
    setIsNewLeadOpen(true)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">ÁREA COMERCIAL</p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Pipeline de vendas
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Acompanhe negócios, priorize retornos e feche mais.
          </p>
        </div>
        {podeEditar && (
          <div className="flex flex-wrap items-center gap-2">
            <ImportExportActions />
            <ImportMapButton />
            <Button onClick={() => abrirNovoLead()} className="w-full sm:w-auto">
              <Plus className="mr-2 h-4 w-4" />
              Novo Lead
            </Button>
          </div>
        )}
      </div>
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

