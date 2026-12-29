export type CanalConversa = "whatsapp" | "telefone" | "manual"
export type StatusConversa = "aberta" | "pendente" | "encerrada"
export type DirecaoMensagem = "entrada" | "saida"
export type TipoMensagem = "texto" | "audio" | "imagem" | "arquivo" | "sistema"

export interface Conversa {
  id: string
  workspace_id: string
  lead_id: string | null
  canal: CanalConversa
  contato: string
  instancia: string | null
  status: StatusConversa
  responsavel: string
  created_at: string
  updated_at: string
  leads?: {
    id: string
    name: string
    company: string | null
    phone: string | null
    whatsapp_lid?: string | null
    status: string
    value: number
    source?: string | null
    assigned_to?: string | null
    campaign_name?: string | null
    ad_title?: string | null
    qualified?: boolean
    ai_summary?: string | null
    ai_next_action?: string | null
    ai_data?: Record<string, unknown> | null
    ai_mode?: "active" | "paused" | "human_only" | null
    last_ai_summary?: string | null
    qualification_data?: Record<string, unknown> | null
    last_contact_channel?: "whatsapp_text" | "whatsapp_audio" | "voice_call" | null
  } | null
}

export interface Mensagem {
  id: string
  workspace_id: string
  conversation_id: string
  message_id: string
  direcao: DirecaoMensagem
  tipo: TipoMensagem
  conteudo: string | null
  midia_url: string | null
  transcricao: string | null
  audio_duration_s?: number | null
  transcription_status?: string
  transcription_confidence?: number | null
  custo_usd: number
  delivery_status?: "pending" | "sent" | "delivered" | "read" | "failed"
  delivery_error?: string | null
  created_at: string
}

export const CANAL_LABEL: Record<CanalConversa, string> = {
  whatsapp: "WhatsApp",
  telefone: "Telefone",
  manual: "Manual",
}

export const STATUS_CONVERSA_LABEL: Record<StatusConversa, string> = {
  aberta: "Aberta",
  pendente: "Pendente",
  encerrada: "Encerrada",
}
