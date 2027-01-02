export type LeadStatus = 'new' | 'contacted' | 'negotiation' | 'followup' | 'closed' | 'lost';
export type InteractionType = 'call' | 'email' | 'meeting' | 'note';

export type AiMode = 'active' | 'paused' | 'human_only';
export type LastContactChannel = 'whatsapp_text' | 'whatsapp_audio' | 'voice_call';

export interface QualificationData {
  dor?: string | null;
  orcamento?: string | null;
  prazo?: string | null;
  decisor?: string | null;
  temperatura?: string | null;
  observacoes?: string | null;
  [key: string]: unknown;
}

export interface Lead {
  id: string;
  user_id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  role: string;
  status: LeadStatus;
  source: string;
  value: number;
  cidade: string | null;
  segmento: string | null;
  site: string | null;
  lost_reason: string | null;
  expected_close_date: string | null;
  pipeline_id?: string | null;
  assigned_to?: string | null;
  ai_summary?: string | null;
  ai_data?: Record<string, unknown> | null;
  ai_next_action?: string | null;
  ai_contacted_at?: string | null;
  ai_mode?: AiMode;
  qualification_data?: QualificationData | null;
  last_ai_summary?: string | null;
  last_contact_channel?: LastContactChannel | null;
  whatsapp_lid?: string | null;
  contact_confirmed?: boolean;
  contact_confirmed_at?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  contact_role?: string | null;
  contact_sector?: string | null;
  contact_notes?: string | null;
  contact_saved_at?: string | null;
  campaign_id?: string | null;
  campaign_name?: string | null;
  adset_id?: string | null;
  adset_name?: string | null;
  ad_id?: string | null;
  ad_name?: string | null;
  ad_title?: string | null;
  ad_description?: string | null;
  ad_source?: string | null;
  click_id?: string | null;
  leadgen_id?: string | null;
  qualified?: boolean;
  qualification_score?: number | null;
  qualified_at?: string | null;
  first_contact_at?: string | null;
  closed_at?: string | null;
  lost_at?: string | null;
  closed_value?: number | null;
  observacao: string | null;
  created_at: string;
}

export interface FollowUp {
  id: string;
  user_id: string;
  lead_id: string;
  descricao: string;
  due_date: string;
  done: boolean;
  created_at: string;
}

export interface StageHistory {
  id: string;
  user_id: string;
  lead_id: string;
  de: string | null;
  para: string;
  created_at: string;
}

export interface Interaction {
  id: string;
  lead_id: string;
  type: InteractionType;
  content: string;
  created_at: string;
}

export interface LeadWithInteractions extends Lead {
  interactions?: Interaction[];
}

