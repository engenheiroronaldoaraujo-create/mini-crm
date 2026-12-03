"use client"

import { useDroppable } from "@dnd-kit/core"
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { Lead, LeadStatus } from "@/types/database"
import { KanbanCard } from "./kanban-card"
import { formatBRL } from "@/lib/utils"
import { Card } from "@/components/ui/card"

interface KanbanColumnProps {
  status: LeadStatus
  title: string
  leads: Lead[]
  total: number
}

export function KanbanColumn({
  status,
  title,
  leads,
  total,
}: KanbanColumnProps) {
  const { setNodeRef } = useDroppable({
    id: status,
    data: {
      type: "column",
      status,
    },
  })

  return (
    <div className="w-[78vw] max-w-[320px] shrink-0 snap-start sm:w-80 sm:max-w-none">
      <Card className="bg-white shadow-sm">
        <div className="p-4 border-b">
          <h3 className="font-semibold text-slate-900">{title}</h3>
          <div className="flex items-center justify-between mt-1">
            <p className="text-sm font-semibold text-slate-900">{formatBRL(total)}</p>
            <p className="text-xs text-slate-500">Negócios: {leads.length}</p>
          </div>
        </div>
        <div
          ref={setNodeRef}
          className="p-4 space-y-3 min-h-[400px] max-h-[calc(100vh-250px)] overflow-y-auto"
        >
          <SortableContext
            items={leads.map((lead) => lead.id)}
            strategy={verticalListSortingStrategy}
          >
            {leads.map((lead) => (
              <KanbanCard key={lead.id} lead={lead} status={status} />
            ))}
          </SortableContext>
          {leads.length === 0 && (
            <div className="text-center text-slate-400 py-8 text-sm">
              Nenhum lead nesta coluna
            </div>
          )}
        </div>
      </Card>
    </div>
  )
}

