"use client"

import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Lead, LeadStatus } from "@/types/database"
import { Card } from "@/components/ui/card"
import { formatBRL, formatPhone } from "@/lib/utils"
import { STATUS_COLORS } from "@/lib/labels"
import { estiloTag } from "@/lib/tag-color"
import type { Tag } from "@/hooks/use-tags"
import { formatDistanceToNow } from "date-fns"
import { ptBR } from "date-fns/locale"
import { LeadDetailsSheet } from "./lead-details-sheet"
import { useState } from "react"

interface KanbanCardProps {
  lead: Lead
  status: LeadStatus
  interacoes?: number
  tags?: Tag[]
  diasNoEstagio?: number
}

export function KanbanCard({
  lead,
  status,
  interacoes = 0,
  tags = [],
  diasNoEstagio = 0,
}: KanbanCardProps) {
  const [isSheetOpen, setIsSheetOpen] = useState(false)
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: lead.id,
    data: {
      type: "lead",
      status,
    },
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  const timeAgo = formatDistanceToNow(new Date(lead.created_at), {
    addSuffix: true,
    locale: ptBR,
  })

  return (
    <>
      <Card
        ref={setNodeRef}
        style={style}
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing hover:shadow-md transition-shadow bg-white"
        onClick={() => setIsSheetOpen(true)}
      >
        <div className="p-4 space-y-3 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_COLORS[status]}`} />
              <h4 className="font-semibold text-slate-900 truncate">{lead.name}</h4>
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
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-900 truncate">{formatBRL(lead.value)}</span>
            <div className="flex shrink-0 items-center gap-2">
              {interacoes > 0 && (
                <span className="text-xs text-slate-500">{interacoes} nota(s)</span>
              )}
              <span className="text-xs text-slate-500">{timeAgo}</span>
            </div>
          </div>
        </div>
      </Card>
      <LeadDetailsSheet
        leadId={lead.id}
        open={isSheetOpen}
        onOpenChange={setIsSheetOpen}
      />
    </>
  )
}

