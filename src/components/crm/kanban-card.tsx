"use client"

import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Lead, LeadStatus } from "@/types/database"
import { Card } from "@/components/ui/card"
import { formatBRL } from "@/lib/utils"
import { formatDistanceToNow } from "date-fns"
import { ptBR } from "date-fns/locale"
import { LeadDetailsSheet } from "./lead-details-sheet"
import { useState } from "react"

interface KanbanCardProps {
  lead: Lead
  status: LeadStatus
}

export function KanbanCard({ lead, status }: KanbanCardProps) {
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
            <h4 className="font-semibold text-slate-900 truncate">{lead.name}</h4>
            <p className="text-sm text-slate-600 truncate">{lead.company}</p>
            {(lead.cidade || lead.segmento) && (
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {[lead.cidade, lead.segmento].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-900 truncate">{formatBRL(lead.value)}</span>
            <span className="text-xs text-slate-500 shrink-0">{timeAgo}</span>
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

