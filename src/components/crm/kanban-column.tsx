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
          <Card className="border-dashed bg-secondary/40">
            <div className="px-4 py-5 text-center">
              <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
              <p className="mt-1 text-xs text-muted-foreground">Nenhum resultado</p>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="w-[78vw] max-w-[320px] shrink-0 snap-start sm:w-80 sm:max-w-none">
      <Card className="overflow-hidden bg-background/60">
        <div className="border-b border-border bg-card px-4 py-3">
          <div className="flex items-center gap-2">
            <span className={cn("h-2 w-2 rounded-full", STATUS_COLORS[status])} />
            <h3 className="flex-1 truncate text-[13px] font-semibold text-foreground">
              {title}
            </h3>
            <span className="num text-xs text-muted-foreground">{leads.length}</span>
            {onCriar && (
              <button
                type="button"
                title={`Criar negócio em ${title}`}
                onClick={() => onCriar(status)}
                className="rounded-md p-1 text-muted-foreground transition hover:bg-secondary hover:text-foreground"
              >
                <Plus className="h-4 w-4" />
              </button>
            )}
          </div>
          <p className="num mt-1 text-sm font-semibold tracking-tight text-foreground">
            {formatBRL(total)}
          </p>
        </div>
        <div
          ref={setNodeRef}
          className="max-h-[calc(100vh-280px)] min-h-[400px] space-y-2 overflow-y-auto p-2.5"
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
                className="w-full rounded-lg border border-dashed border-border bg-card/60 px-4 py-6 text-[13px] font-medium text-muted-foreground transition hover:border-foreground/25 hover:text-foreground"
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
