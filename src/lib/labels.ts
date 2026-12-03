import type { LeadStatus } from "@/types/database"

export const STATUS_LABELS: Record<LeadStatus, string> = {
  new: "Novo",
  contacted: "Contatado",
  negotiation: "Em negociação",
  closed: "Ganho",
  lost: "Perdido",
}

export const STATUS_COLORS: Record<LeadStatus, string> = {
  new: "bg-slate-400",
  contacted: "bg-blue-500",
  negotiation: "bg-amber-500",
  closed: "bg-emerald-500",
  lost: "bg-rose-500",
}

export const CONTATO_LABELS = {
  com: "Com contato",
  sem: "Sem contato",
} as const
