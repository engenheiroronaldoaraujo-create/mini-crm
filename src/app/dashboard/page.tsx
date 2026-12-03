"use client"

import { KanbanBoard } from "@/components/crm/kanban-board"
import { NewLeadDialog } from "@/components/crm/new-lead-dialog"
import { ImportExportActions } from "@/components/crm/import-export-actions"
import { ImportMapButton } from "@/components/crm/import-map-dialog"
import { Button } from "@/components/ui/button"
import { Plus } from "lucide-react"
import { Suspense, useState } from "react"

export default function DashboardPage() {
  const [isNewLeadOpen, setIsNewLeadOpen] = useState(false)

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
        <div className="flex flex-wrap items-center gap-2">
          <ImportExportActions />
          <ImportMapButton />
          <Button onClick={() => setIsNewLeadOpen(true)} className="w-full sm:w-auto">
            <Plus className="mr-2 h-4 w-4" />
            Novo Lead
          </Button>
        </div>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-100" />}>
        <KanbanBoard onNovoLead={() => setIsNewLeadOpen(true)} />
      </Suspense>
      <NewLeadDialog open={isNewLeadOpen} onOpenChange={setIsNewLeadOpen} />
    </div>
  )
}

