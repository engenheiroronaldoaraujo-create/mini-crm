import type { Json } from "@/lib/supabase/database.types"

export type TipoAgente = "sdr_whatsapp" | "voz" | "closer" | "supervisor"

export interface Agente {
  id: string
  workspace_id: string
  nome: string
  tipo: TipoAgente
  modelo: string
  temperatura: number
  system_prompt: string
  canais: string[]
  horario_inicio: string | null
  horario_fim: string | null
  limite_min_mes: number | null
  transfer_rules: Json
  voice_enabled?: boolean
  voice_reply_mode?: string
  voice_name?: string | null
  voice_speed?: number
  ativo: boolean
  versao_ativa: number
  created_at: string
}

export interface VersaoAgente {
  id: string
  workspace_id: string
  agent_id: string
  versao: number
  system_prompt: string
  parametros: Json
  motivo: string | null
  created_at: string
}

export interface ConhecimentoAgente {
  id: string
  workspace_id: string
  agent_id: string
  titulo: string
  conteudo: string
  origem: string | null
  created_at: string
}

export const TIPO_AGENTE_LABEL: Record<TipoAgente, string> = {
  sdr_whatsapp: "SDR WhatsApp",
  voz: "Agente de voz",
  closer: "Closer (em breve)",
  supervisor: "Supervisor (em breve)",
}
