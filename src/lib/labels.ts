import type { LeadStatus } from "@/types/database"

export const STATUS_LABELS: Record<LeadStatus, string> = {
  new: "Novo",
  contacted: "Contatado",
  negotiation: "Em negociação",
  followup: "Follow-up Automático",
  closed: "Ganho",
  lost: "Perdido",
}

export const STATUS_COLORS: Record<LeadStatus, string> = {
  new: "bg-slate-400",
  contacted: "bg-blue-500",
  negotiation: "bg-amber-500",
  followup: "bg-violet-500",
  closed: "bg-emerald-500",
  lost: "bg-rose-500",
}

export const MOTIVOS_PERDA = [
  { value: "preco", label: "Preço" },
  { value: "prazo", label: "Prazo" },
  { value: "sem_retorno", label: "Sem retorno" },
  { value: "concorrencia", label: "Concorrência" },
  { value: "nao_aderente", label: "Não aderente" },
  { value: "outro", label: "Outro" },
] as const

export function labelMotivoPerda(valor: string | null | undefined): string {
  return MOTIVOS_PERDA.find((item) => item.value === valor)?.label ?? "Não informado"
}

export const CONTATO_LABELS = {
  com: "Com contato",
  sem: "Sem contato",
} as const
