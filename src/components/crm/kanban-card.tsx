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
      className="relative cursor-grab rounded-xl border border-slate-200 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md active:cursor-grabbing"
    >
      {lead.qualified && (
        <span className="absolute left-3 top-3 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-emerald-700">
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
          className="absolute right-2 top-2 z-10 rounded bg-white/90 p-1 text-slate-400 hover:text-primary"
        >
          {selecionado ? (
            <CheckSquare className="h-4 w-4 text-primary" />
          ) : (
            <Square className="h-4 w-4" />
          )}
        </button>
      )}
      <div className="space-y-3 p-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_COLORS[status]}`} />
            <h4 className="font-bold text-slate-900 truncate">{lead.name}</h4>
          </div>
          <p className="text-sm text-slate-600 truncate">{lead.company}</p>
          {(lead.cidade || lead.segmento) && (
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {[lead.cidade, lead.segmento].filter(Boolean).join(" · ")}
            </p>
          )}
          {(lead.phone || lead.email) && (
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {lead.phone ? formatPhone(lead.phone) : lead.email}
            </p>
          )}
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {tags.slice(0, 2).map((tag) => (
                <span
                  key={tag.id}
                  className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                  style={estiloTag(tag.cor)}
                >
                  {tag.nome}
                </span>
              ))}
              {tags.length > 2 && (
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                  +{tags.length - 2}
                </span>
              )}
            </div>
          )}
          {diasNoEstagio > 21 && (
            <p className="mt-1 text-[10px] font-semibold text-amber-700">
              {diasNoEstagio} dias neste estágio
            </p>
          )}
          {lead.ai_summary && (
            <p className="mt-1 line-clamp-2 rounded-md bg-emerald-50 px-2 py-1 text-[10px] font-medium text-emerald-700">
              IA: {lead.ai_summary}
            </p>
          )}
          {(lead.contact_name || lead.contact_phone) && (
            <p className="mt-1 line-clamp-2 rounded-md bg-amber-50 px-2 py-1 text-[10px] font-medium text-amber-800">
              Responsável: {lead.contact_name || "—"}
              {lead.contact_phone ? ` · ${formatPhone(lead.contact_phone)}` : ""}
            </p>
          )}
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-base font-extrabold tracking-tight text-primary">
            {formatBRL(lead.value)}
          </span>
          <div className="flex shrink-0 items-center gap-2">
            {interacoes > 0 && (
              <span className="text-xs text-slate-500">{interacoes} nota(s)</span>
            )}
            <span className="text-xs text-slate-500">{timeAgo}</span>
          </div>
        </div>
      </div>
    </Card>
  )
}
