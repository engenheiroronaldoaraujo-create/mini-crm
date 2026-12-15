export interface Disponibilidade {
  id: string
  workspace_id: string
  weekday: number
  start_time: string
  end_time: string
  slot_minutes: number
  created_at: string
}

export interface Agendamento {
  id: string
  workspace_id: string
  lead_id: string | null
  title: string
  start_at: string
  end_at: string
  status: "agendado" | "concluido" | "cancelado"
  created_at: string
  leads?: {
    id: string
    name: string
    company: string | null
    phone: string | null
  } | null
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
