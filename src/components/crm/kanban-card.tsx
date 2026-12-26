"use client"

import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Lead, LeadStatus } from "@/types/database"
import { Card } from "@/components/ui/card"
import { formatBRL, formatPhone } from "@/lib/utils"
import { STATUS_COLORS } from "@/lib/labels"
import { estiloTag } from "@/lib/tag-color"
import type { Tag } from "@/hooks/use-tags"
import { CheckSquare, Square } from "lucide-react"

interface KanbanCardProps {
  lead: Lead
  status: LeadStatus
  interacoes?: number
  tags?: Tag[]
  diasNoEstagio?: number
  selecionado?: boolean
  onToggleSelecao?: (id: string) => void
  onAbrir: (id: string) => void
}

export function KanbanCard({
  lead,
  status,
  interacoes = 0,
  tags = [],
  diasNoEstagio = 0,
  selecionado = false,
  onToggleSelecao,
  onAbrir,
}: KanbanCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: lead.id,
    data: { type: "lead", status },
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  const timeAgo = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" }).format(
    -Math.max(1, Math.round((Date.now() - new Date(lead.created_at).getTime()) / 86_400_000)),
    "day"
  )

  return (
    <Card
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={() => onAbrir(lead.id)}
      className="relative cursor-grab rounded-lg border border-border bg-card transition-colors hover:border-foreground/25 active:cursor-grabbing"
    >
      {lead.qualified && (
        <span className="absolute left-3 top-3 rounded border border-success/25 bg-success-soft px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-success">
          Qualificado
        </span>
      )}
      {onToggleSelecao && (
        <button
          type="button"
          title={selecionado ? "Remover seleção" : "Selecionar"}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            onToggleSelecao(lead.id)
          }}
          className="absolute right-2 top-2 z-10 rounded bg-card/90 p-1 text-muted-foreground hover:text-foreground"
        >
          {selecionado ? (
            <CheckSquare className="h-4 w-4 text-primary" />
          ) : (
            <Square className="h-4 w-4" />
          )}
        </button>
      )}
      <div className="space-y-2.5 p-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_COLORS[status]}`} />
            <p className="truncate text-[14px] font-semibold leading-snug text-foreground">
              {lead.company || lead.name}
            </p>
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {lead.company ? lead.name : lead.role || "—"}
          </p>
          {(lead.cidade || lead.segmento) && (
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
              {[lead.cidade, lead.segmento].filter(Boolean).join(" · ")}
            </p>
          )}
          {(lead.phone || lead.email) && (
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
              {lead.phone ? formatPhone(lead.phone) : lead.email}
            </p>
          )}
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {tags.slice(0, 2).map((tag) => (
                <span
                  key={tag.id}
                  className="rounded border px-1.5 py-0.5 text-[10px] font-medium"
                  style={estiloTag(tag.cor)}
                >
                  {tag.nome}
                </span>
              ))}
              {tags.length > 2 && (
                <span className="rounded border border-border bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  +{tags.length - 2}
                </span>
              )}
            </div>
          )}
          {diasNoEstagio > 21 && (
            <p className="mt-1 flex items-center gap-1 text-[10px] font-medium text-warning">
              <span className="h-1.5 w-1.5 rounded-full bg-warning" />
              {diasNoEstagio} dias neste estágio
            </p>
          )}
          {lead.ai_summary && (
            <p className="mt-1 line-clamp-2 rounded border border-border bg-secondary/50 px-2 py-1 text-[10px] text-muted-foreground">
              IA: {lead.ai_summary}
            </p>
          )}
          {(lead.contact_name || lead.contact_phone) && (
            <p className="mt-1 line-clamp-2 rounded border border-warning/25 bg-warning-soft px-2 py-1 text-[10px] text-warning">
              Responsável: {lead.contact_name || "—"}
              {lead.contact_phone ? ` · ${formatPhone(lead.contact_phone)}` : ""}
            </p>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2">
          <span className="num text-sm font-semibold tracking-tight text-foreground">
            {formatBRL(lead.value)}
          </span>
          <div className="flex shrink-0 items-center gap-2 text-[11px] text-muted-foreground">
            {interacoes > 0 && <span>{interacoes} nota(s)</span>}
            <span>{timeAgo}</span>
          </div>
        </div>
      </div>
    </Card>
  )
}
