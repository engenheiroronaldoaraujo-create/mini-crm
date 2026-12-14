"use client"

import { useDroppable } from "@dnd-kit/core"
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { Lead, LeadStatus } from "@/types/database"
import { KanbanCard } from "./kanban-card"
import { formatBRL, cn } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ChevronDown, Plus } from "lucide-react"
import { STATUS_COLORS } from "@/lib/labels"
import type { Tag } from "@/hooks/use-tags"

interface KanbanColumnProps {
  status: LeadStatus
  title: string
  leads: Lead[]
  total: number
  compactarVazia?: boolean
  interacoesPorLead?: Record<string, number>
  tagsPorLead?: Record<string, Tag[]>
  diasPorLead?: Record<string, number>
  selecionados?: string[]
  onToggleSelecao?: (id: string) => void
  onAbrirLead: (id: string) => void
  limite?: number
  onMostrarMais?: () => void
  onCriar?: (status: LeadStatus) => void
}

export function KanbanColumn({
  status,
  title,
  leads,
  total,
  compactarVazia = false,
  interacoesPorLead = {},
  tagsPorLead = {},
  diasPorLead = {},
  selecionados = [],
  onToggleSelecao,
  onAbrirLead,
  limite = 40,
  onMostrarMais,
  onCriar,
}: KanbanColumnProps) {
  const { setNodeRef } = useDroppable({
    id: status,
    data: {
      type: "column",
      status,
    },
  })

  if (compactarVazia && leads.length === 0) {
    return (
      <div className="w-[78vw] max-w-[320px] shrink-0 snap-start sm:w-64">
        <div ref={setNodeRef}>
          <Card className="bg-slate-50 shadow-none border-dashed">
            <div className="px-4 py-5 text-center">
              <h3 className="text-sm font-semibold text-slate-500">{title}</h3>
              <p className="text-xs text-slate-400 mt-1">Nenhum resultado</p>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="w-[78vw] max-w-[320px] shrink-0 snap-start sm:w-80 sm:max-w-none">
      <Card className="overflow-hidden border-slate-200/80 bg-white shadow-sm">
        <div className="border-b border-slate-100 bg-white px-4 py-4">
          <div className="flex items-center gap-2">
            <span className={cn("h-2.5 w-2.5 rounded-full", STATUS_COLORS[status])} />
            <h3 className="flex-1 truncate text-sm font-bold text-slate-900">{title}</h3>
            {onCriar && (
              <button
                type="button"
                title={`Criar negócio em ${title}`}
                onClick={() => onCriar(status)}
                className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-primary"
              >
                <Plus className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="mt-2 flex items-end justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Total
              </p>
              <p className="truncate text-lg font-extrabold tracking-tight text-primary">
                {formatBRL(total)}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">
              {leads.length}
            </span>
          </div>
        </div>
        <div
          ref={setNodeRef}
          className="max-h-[calc(100vh-280px)] min-h-[400px] space-y-3 overflow-y-auto bg-slate-50/60 p-3"
        >
          <SortableContext
            items={leads.slice(0, limite).map((lead) => lead.id)}
            strategy={verticalListSortingStrategy}
          >
            {leads.slice(0, limite).map((lead) => (
              <KanbanCard
                key={lead.id}
                lead={lead}
                status={status}
                interacoes={interacoesPorLead[lead.id] ?? 0}
                tags={tagsPorLead[lead.id] ?? []}
                diasNoEstagio={diasPorLead[lead.id] ?? 0}
                selecionado={selecionados.includes(lead.id)}
                onToggleSelecao={onToggleSelecao}
                onAbrir={onAbrirLead}
              />
            ))}
          </SortableContext>
          {leads.length === 0 && (
            onCriar ? (
              <button
                type="button"
                onClick={() => onCriar(status)}
                className="w-full rounded-lg border border-dashed border-slate-300 bg-white/60 px-4 py-6 text-sm font-semibold text-slate-500 transition hover:border-primary/50 hover:text-primary"
              >
                + Criar negócio
              </button>
            ) : (
              <div className="text-center text-slate-400 py-8 text-sm">
                Nenhum lead nesta coluna
              </div>
            )
          )}
          {leads.length > limite && (
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={onMostrarMais}
            >
              <ChevronDown className="mr-1 h-4 w-4" />
              Mostrar mais ({leads.length - limite})
            </Button>
          )}
        </div>
      </Card>
    </div>
  )
}
