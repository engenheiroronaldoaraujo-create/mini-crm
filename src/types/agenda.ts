export interface Disponibilidade {
  id: string
  workspace_id: string
  weekday: number
  start_time: string
  end_time: string
  slot_minutes: number
  created_at: string
}

export type StatusAgendamento =
  | "agendado"
  | "confirmado"
  | "concluido"
  | "cancelado"
  | "no_show"

export interface Agendamento {
  id: string
  workspace_id: string
  lead_id: string | null
  title: string
  start_at: string
  end_at: string
  status: StatusAgendamento
  assigned_to?: string | null
  notes?: string | null
  meeting_url?: string | null
  confirmed_at?: string | null
  reminder_sent_at?: string | null
  completed_at?: string | null
  created_at: string
  leads?: {
    id: string
    name: string
    company: string | null
    phone: string | null
  } | null
}

export const STATUS_AGENDAMENTO_LABEL: Record<StatusAgendamento, string> = {
  agendado: "Agendado",
  confirmado: "Confirmado",
  concluido: "Realizado",
  cancelado: "Cancelado",
  no_show: "Não compareceu",
}

export const DIAS_SEMANA = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
]
