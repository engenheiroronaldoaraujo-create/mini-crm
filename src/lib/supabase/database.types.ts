// Tipos do schema public, derivados das migrations em supabase/migrations/
// (base_completa + f2_fundacao_uana + realtime/handoff + ai_outreach_calendar
// + lead_contact_fields). A geração via `supabase gen types` exige privilégio
// de conta sobre o projeto; ao regenerar, substitua este arquivo pelo gerado.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      leads: {
        Row: {
          id: string
          user_id: string
          workspace_id: string | null
          name: string
          email: string
          phone: string
          company: string
          role: string
          status: 'new' | 'contacted' | 'negotiation' | 'followup' | 'closed' | 'lost'
          source: string
          value: number
          observacao: string | null
          cidade: string | null
          segmento: string | null
          site: string | null
          lost_reason: string | null
          expected_close_date: string | null
          pipeline_id: string | null
          assigned_to: string | null
          ai_summary: string | null
          ai_data: Json
          ai_next_action: string | null
          ai_contacted_at: string | null
          ai_mode: 'active' | 'paused' | 'human_only'
          qualification_data: Json
          last_ai_summary: string | null
          last_contact_channel: 'whatsapp_text' | 'whatsapp_audio' | 'voice_call' | null
          whatsapp_lid: string | null
          contact_confirmed: boolean
          contact_confirmed_at: string | null
          contact_name: string | null
          contact_phone: string | null
          contact_role: string | null
          contact_sector: string | null
          contact_notes: string | null
          contact_saved_at: string | null
          phone_last10: string | null
          campaign_id: string | null
          campaign_name: string | null
          adset_id: string | null
          adset_name: string | null
          ad_id: string | null
          ad_name: string | null
          ad_title: string | null
          ad_description: string | null
          ad_source: string | null
          click_id: string | null
          leadgen_id: string | null
          qualified: boolean
          qualification_score: number | null
          qualified_at: string | null
          first_contact_at: string | null
          closed_at: string | null
          lost_at: string | null
          closed_value: number | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          workspace_id?: string | null
          name: string
          email: string
          phone: string
          company: string
          role: string
          status?: 'new' | 'contacted' | 'negotiation' | 'followup' | 'closed' | 'lost'
          source: string
          value?: number
          observacao?: string | null
          cidade?: string | null
          segmento?: string | null
          site?: string | null
          lost_reason?: string | null
          expected_close_date?: string | null
          pipeline_id?: string | null
          assigned_to?: string | null
          ai_summary?: string | null
          ai_data?: Json
          ai_next_action?: string | null
          ai_contacted_at?: string | null
          ai_mode?: 'active' | 'paused' | 'human_only'
          qualification_data?: Json
          last_ai_summary?: string | null
          last_contact_channel?: 'whatsapp_text' | 'whatsapp_audio' | 'voice_call' | null
          whatsapp_lid?: string | null
          contact_confirmed?: boolean
          contact_confirmed_at?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          contact_role?: string | null
          contact_sector?: string | null
          contact_notes?: string | null
          contact_saved_at?: string | null
          campaign_id?: string | null
          campaign_name?: string | null
          adset_id?: string | null
          adset_name?: string | null
          ad_id?: string | null
          ad_name?: string | null
          ad_title?: string | null
          ad_description?: string | null
          ad_source?: string | null
          click_id?: string | null
          leadgen_id?: string | null
          qualified?: boolean
          qualification_score?: number | null
          qualified_at?: string | null
          first_contact_at?: string | null
          closed_at?: string | null
          lost_at?: string | null
          closed_value?: number | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          workspace_id?: string | null
          name?: string
          email?: string
          phone?: string
          company?: string
          role?: string
          status?: 'new' | 'contacted' | 'negotiation' | 'followup' | 'closed' | 'lost'
          source?: string
          value?: number
          observacao?: string | null
          cidade?: string | null
          segmento?: string | null
          site?: string | null
          lost_reason?: string | null
          expected_close_date?: string | null
          pipeline_id?: string | null
          assigned_to?: string | null
          ai_summary?: string | null
          ai_data?: Json
          ai_next_action?: string | null
          ai_contacted_at?: string | null
          ai_mode?: 'active' | 'paused' | 'human_only'
          qualification_data?: Json
          last_ai_summary?: string | null
          last_contact_channel?: 'whatsapp_text' | 'whatsapp_audio' | 'voice_call' | null
          whatsapp_lid?: string | null
          contact_confirmed?: boolean
          contact_confirmed_at?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          contact_role?: string | null
          contact_sector?: string | null
          contact_notes?: string | null
          contact_saved_at?: string | null
          campaign_id?: string | null
          campaign_name?: string | null
          adset_id?: string | null
          adset_name?: string | null
          ad_id?: string | null
          ad_name?: string | null
          ad_title?: string | null
          ad_description?: string | null
          ad_source?: string | null
          click_id?: string | null
          leadgen_id?: string | null
          qualified?: boolean
          qualification_score?: number | null
          qualified_at?: string | null
          first_contact_at?: string | null
          closed_at?: string | null
          lost_at?: string | null
          closed_value?: number | null
          created_at?: string
        }
        Relationships: []
      }
      lead_followups: {
        Row: {
          id: string
          workspace_id: string
          lead_id: string
          status: 'ativo' | 'pausado' | 'concluido' | 'cancelado'
          attempts: number
          next_attempt_at: string | null
          started_at: string
          last_attempt_at: string | null
          last_inbound_at: string | null
          last_error: string | null
          paused_reason: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          lead_id: string
          status?: 'ativo' | 'pausado' | 'concluido' | 'cancelado'
          attempts?: number
          next_attempt_at?: string | null
          started_at?: string
          last_attempt_at?: string | null
          last_inbound_at?: string | null
          last_error?: string | null
          paused_reason?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          lead_id?: string
          status?: 'ativo' | 'pausado' | 'concluido' | 'cancelado'
          attempts?: number
          next_attempt_at?: string | null
          started_at?: string
          last_attempt_at?: string | null
          last_inbound_at?: string | null
          last_error?: string | null
          paused_reason?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'lead_followups_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: true
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
        ]
      }
      lead_followup_events: {
        Row: {
          id: string
          workspace_id: string
          lead_id: string
          enrollment_id: string | null
          tipo:
            | 'inscrito'
            | 'tentativa_enviada'
            | 'tentativa_falha'
            | 'resposta'
            | 'pausado'
            | 'retomado'
            | 'concluido'
            | 'cancelado'
          detalhe: string | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          lead_id: string
          enrollment_id?: string | null
          tipo:
            | 'inscrito'
            | 'tentativa_enviada'
            | 'tentativa_falha'
            | 'resposta'
            | 'pausado'
            | 'retomado'
            | 'concluido'
            | 'cancelado'
          detalhe?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          lead_id?: string
          enrollment_id?: string | null
          tipo?:
            | 'inscrito'
            | 'tentativa_enviada'
            | 'tentativa_falha'
            | 'resposta'
            | 'pausado'
            | 'retomado'
            | 'concluido'
            | 'cancelado'
          detalhe?: string | null
          created_at?: string
        }
        Relationships: []
      }
      interactions: {
        Row: {
          id: string
          lead_id: string
          type: 'call' | 'email' | 'meeting' | 'note'
          content: string
          created_at: string
        }
        Insert: {
          id?: string
          lead_id: string
          type: 'call' | 'email' | 'meeting' | 'note'
          content: string
          created_at?: string
        }
        Update: {
          id?: string
          lead_id?: string
          type?: 'call' | 'email' | 'meeting' | 'note'
          content?: string
          created_at?: string
        }
        Relationships: []
      }
      tags: {
        Row: {
          id: string
          user_id: string
          workspace_id: string | null
          nome: string
          cor: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          workspace_id?: string | null
          nome: string
          cor?: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          workspace_id?: string | null
          nome?: string
          cor?: string
          created_at?: string
        }
        Relationships: []
      }
      lead_tags: {
        Row: {
          lead_id: string
          tag_id: string
          user_id: string
          workspace_id: string | null
        }
        Insert: {
          lead_id: string
          tag_id: string
          user_id: string
          workspace_id?: string | null
        }
        Update: {
          lead_id?: string
          tag_id?: string
          user_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      follow_ups: {
        Row: {
          id: string
          user_id: string
          workspace_id: string | null
          lead_id: string
          descricao: string
          due_date: string
          done: boolean
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          workspace_id?: string | null
          lead_id: string
          descricao: string
          due_date: string
          done?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          workspace_id?: string | null
          lead_id?: string
          descricao?: string
          due_date?: string
          done?: boolean
          created_at?: string
        }
        Relationships: []
      }
      stage_history: {
        Row: {
          id: string
          user_id: string
          workspace_id: string | null
          lead_id: string
          de: string | null
          para: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          workspace_id?: string | null
          lead_id: string
          de?: string | null
          para: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          workspace_id?: string | null
          lead_id?: string
          de?: string | null
          para?: string
          created_at?: string
        }
        Relationships: []
      }
      pipelines: {
        Row: {
          id: string
          user_id: string
          workspace_id: string | null
          nome: string
          ordem: number
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          workspace_id?: string | null
          nome: string
          ordem?: number
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          workspace_id?: string | null
          nome?: string
          ordem?: number
          created_at?: string
        }
        Relationships: []
      }
      workspaces: {
        Row: {
          id: string
          nome: string
          owner_id: string
          created_at: string
        }
        Insert: {
          id?: string
          nome: string
          owner_id: string
          created_at?: string
        }
        Update: {
          id?: string
          nome?: string
          owner_id?: string
          created_at?: string
        }
        Relationships: []
      }
      workspace_members: {
        Row: {
          workspace_id: string
          user_id: string
          role: 'owner' | 'admin' | 'vendedor' | 'visualizador'
          email: string | null
          active: boolean
          created_at: string
        }
        Insert: {
          workspace_id: string
          user_id: string
          role?: 'owner' | 'admin' | 'vendedor' | 'visualizador'
          email?: string | null
          active?: boolean
          created_at?: string
        }
        Update: {
          workspace_id?: string
          user_id?: string
          role?: 'owner' | 'admin' | 'vendedor' | 'visualizador'
          email?: string | null
          active?: boolean
          created_at?: string
        }
        Relationships: []
      }
      workspace_invites: {
        Row: {
          id: string
          workspace_id: string
          email: string | null
          role: 'admin' | 'vendedor' | 'visualizador'
          token_hash: string
          created_by: string
          created_at: string
          accepted_at: string | null
        }
        Insert: {
          id?: string
          workspace_id: string
          email?: string | null
          role?: 'admin' | 'vendedor' | 'visualizador'
          token_hash: string
          created_by: string
          created_at?: string
          accepted_at?: string | null
        }
        Update: {
          id?: string
          workspace_id?: string
          email?: string | null
          role?: 'admin' | 'vendedor' | 'visualizador'
          token_hash?: string
          created_by?: string
          accepted_at?: string | null
          created_at?: string
        }
        Relationships: []
      }
      conversations: {
        Row: {
          id: string
          workspace_id: string
          lead_id: string | null
          canal: 'whatsapp' | 'telefone' | 'manual'
          contato: string
          instancia: string | null
          status: 'aberta' | 'pendente' | 'encerrada'
          responsavel: string
          last_inbound_at: string | null
          followup_attempts: number
          followup_next_at: string | null
          followup_stopped: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          lead_id?: string | null
          canal: 'whatsapp' | 'telefone' | 'manual'
          contato: string
          instancia?: string | null
          status?: 'aberta' | 'pendente' | 'encerrada'
          responsavel?: string
          last_inbound_at?: string | null
          followup_attempts?: number
          followup_next_at?: string | null
          followup_stopped?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          lead_id?: string | null
          canal?: 'whatsapp' | 'telefone' | 'manual'
          contato?: string
          instancia?: string | null
          status?: 'aberta' | 'pendente' | 'encerrada'
          responsavel?: string
          last_inbound_at?: string | null
          followup_attempts?: number
          followup_next_at?: string | null
          followup_stopped?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'conversations_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
        ]
      }
      conversation_participants: {
        Row: {
          id: string
          workspace_id: string
          conversation_id: string
          tipo: 'lead' | 'agente_ia' | 'humano'
          referencia: string | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          conversation_id: string
          tipo: 'lead' | 'agente_ia' | 'humano'
          referencia?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          conversation_id?: string
          tipo?: 'lead' | 'agente_ia' | 'humano'
          referencia?: string | null
          created_at?: string
        }
        Relationships: []
      }
      conversation_messages: {
        Row: {
          id: string
          workspace_id: string
          conversation_id: string
          message_id: string
          direcao: 'entrada' | 'saida'
          tipo: 'texto' | 'audio' | 'imagem' | 'arquivo' | 'sistema'
          conteudo: string | null
          midia_url: string | null
          transcricao: string | null
          tokens_in: number | null
          tokens_out: number | null
          custo_usd: number | null
          audio_duration_s: number | null
          transcription_status: string
          transcription_confidence: number | null
          delivery_status: 'pending' | 'sent' | 'delivered' | 'read' | 'failed'
          delivery_error: string | null
          importada: boolean
          updated_at: string
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          conversation_id: string
          message_id: string
          direcao: 'entrada' | 'saida'
          tipo?: 'texto' | 'audio' | 'imagem' | 'arquivo' | 'sistema'
          conteudo?: string | null
          midia_url?: string | null
          transcricao?: string | null
          tokens_in?: number | null
          tokens_out?: number | null
          custo_usd?: number | null
          audio_duration_s?: number | null
          transcription_status?: string
          transcription_confidence?: number | null
          delivery_status?: 'pending' | 'sent' | 'delivered' | 'read' | 'failed'
          delivery_error?: string | null
          importada?: boolean
          updated_at?: string
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          conversation_id?: string
          message_id?: string
          direcao?: 'entrada' | 'saida'
          tipo?: 'texto' | 'audio' | 'imagem' | 'arquivo' | 'sistema'
          conteudo?: string | null
          midia_url?: string | null
          transcricao?: string | null
          tokens_in?: number | null
          tokens_out?: number | null
          custo_usd?: number | null
          audio_duration_s?: number | null
          transcription_status?: string
          transcription_confidence?: number | null
          delivery_status?: 'pending' | 'sent' | 'delivered' | 'read' | 'failed'
          delivery_error?: string | null
          importada?: boolean
          updated_at?: string
          created_at?: string
        }
        Relationships: []
      }
      ai_agents: {
        Row: {
          id: string
          workspace_id: string
          nome: string
          tipo: 'sdr_whatsapp' | 'voz' | 'closer' | 'supervisor'
          modelo: string
          temperatura: number | null
          system_prompt: string
          canais: string[]
          horario_inicio: string | null
          horario_fim: string | null
          limite_min_mes: number | null
          transfer_rules: Json
          ativo: boolean
          voice_enabled: boolean
          voice_reply_mode: string
          voice_name: string | null
          voice_speed: number
          versao_ativa: number
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          nome: string
          tipo: 'sdr_whatsapp' | 'voz' | 'closer' | 'supervisor'
          modelo: string
          temperatura?: number | null
          system_prompt: string
          canais?: string[]
          horario_inicio?: string | null
          horario_fim?: string | null
          limite_min_mes?: number | null
          transfer_rules?: Json
          ativo?: boolean
          voice_enabled?: boolean
          voice_reply_mode?: string
          voice_name?: string | null
          voice_speed?: number
          versao_ativa?: number
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          nome?: string
          tipo?: 'sdr_whatsapp' | 'voz' | 'closer' | 'supervisor'
          modelo?: string
          temperatura?: number | null
          system_prompt?: string
          canais?: string[]
          horario_inicio?: string | null
          horario_fim?: string | null
          limite_min_mes?: number | null
          transfer_rules?: Json
          ativo?: boolean
          voice_enabled?: boolean
          voice_reply_mode?: string
          voice_name?: string | null
          voice_speed?: number
          versao_ativa?: number
          created_at?: string
        }
        Relationships: []
      }
      ai_agent_versions: {
        Row: {
          id: string
          workspace_id: string
          agent_id: string
          versao: number
          system_prompt: string
          parametros: Json
          motivo: string | null
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          agent_id: string
          versao: number
          system_prompt: string
          parametros?: Json
          motivo?: string | null
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          agent_id?: string
          versao?: number
          system_prompt?: string
          parametros?: Json
          motivo?: string | null
          created_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      ai_agent_knowledge: {
        Row: {
          id: string
          workspace_id: string
          agent_id: string
          titulo: string
          conteudo: string
          origem: string | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          agent_id: string
          titulo: string
          conteudo: string
          origem?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          agent_id?: string
          titulo?: string
          conteudo?: string
          origem?: string | null
          created_at?: string
        }
        Relationships: []
      }
      call_records: {
        Row: {
          id: string
          workspace_id: string
          lead_id: string | null
          agent_id: string | null
          campaign_id: string | null
          campaign_lead_id: string | null
          attempt_number: number | null
          status: string
          hangup_cause: string | null
          trunk_config_id: string | null
          caller_id: string | null
          dialed_number: string | null
          telecom_cost_usd: number | null
          ai_cost_usd: number | null
          direcao: 'ativa' | 'receptiva'
          telefone: string
          duracao_s: number | null
          gravacao_url: string | null
          resultado: string | null
          custo_usd: number | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          lead_id?: string | null
          agent_id?: string | null
          campaign_id?: string | null
          campaign_lead_id?: string | null
          attempt_number?: number | null
          status?: string
          hangup_cause?: string | null
          trunk_config_id?: string | null
          caller_id?: string | null
          dialed_number?: string | null
          telecom_cost_usd?: number | null
          ai_cost_usd?: number | null
          direcao?: 'ativa' | 'receptiva'
          telefone: string
          duracao_s?: number | null
          gravacao_url?: string | null
          resultado?: string | null
          custo_usd?: number | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          lead_id?: string | null
          agent_id?: string | null
          campaign_id?: string | null
          campaign_lead_id?: string | null
          attempt_number?: number | null
          status?: string
          hangup_cause?: string | null
          trunk_config_id?: string | null
          caller_id?: string | null
          dialed_number?: string | null
          telecom_cost_usd?: number | null
          ai_cost_usd?: number | null
          direcao?: 'ativa' | 'receptiva'
          telefone?: string
          duracao_s?: number | null
          gravacao_url?: string | null
          resultado?: string | null
          custo_usd?: number | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'call_records_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
        ]
      }
      call_transcriptions: {
        Row: {
          id: string
          workspace_id: string
          call_id: string
          quem: 'cliente' | 'agente' | 'sistema'
          texto: string
          inicio_ms: number | null
          fim_ms: number | null
          confianca: number | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          call_id: string
          quem: 'cliente' | 'agente' | 'sistema'
          texto: string
          inicio_ms?: number | null
          fim_ms?: number | null
          confianca?: number | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          call_id?: string
          quem?: 'cliente' | 'agente' | 'sistema'
          texto?: string
          inicio_ms?: number | null
          fim_ms?: number | null
          confianca?: number | null
          created_at?: string
        }
        Relationships: []
      }
      call_events: {
        Row: {
          id: string
          workspace_id: string
          call_id: string
          evento: string
          detalhe: Json
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          call_id: string
          evento: string
          detalhe?: Json
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          call_id?: string
          evento?: string
          detalhe?: Json
          created_at?: string
        }
        Relationships: []
      }
      automation_executions: {
        Row: {
          id: string
          workspace_id: string
          workflow: string
          chave_idempotencia: string
          status: 'ok' | 'erro' | 'pulou'
          tentativas: number
          erro: string | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          workflow: string
          chave_idempotencia: string
          status?: 'ok' | 'erro' | 'pulou'
          tentativas?: number
          erro?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          workflow?: string
          chave_idempotencia?: string
          status?: 'ok' | 'erro' | 'pulou'
          tentativas?: number
          erro?: string | null
          created_at?: string
        }
        Relationships: []
      }
      conversation_assignments: {
        Row: {
          id: string
          workspace_id: string
          conversation_id: string
          de: string
          para: string
          motivo: string | null
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          conversation_id: string
          de: string
          para: string
          motivo?: string | null
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          conversation_id?: string
          de?: string
          para?: string
          motivo?: string | null
          created_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      usage_records: {
        Row: {
          id: string
          workspace_id: string
          provedor: string
          recurso: string
          quantidade: number
          unidade: string
          custo_usd: number
          referencia_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          provedor: string
          recurso: string
          quantidade: number
          unidade: string
          custo_usd?: number
          referencia_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          provedor?: string
          recurso?: string
          quantidade?: number
          unidade?: string
          custo_usd?: number
          referencia_id?: string | null
          created_at?: string
        }
        Relationships: []
      }
      opt_outs: {
        Row: {
          workspace_id: string
          canal: string
          contato: string
          motivo: string | null
          created_at: string
        }
        Insert: {
          workspace_id: string
          canal: string
          contato: string
          motivo?: string | null
          created_at?: string
        }
        Update: {
          workspace_id?: string
          canal?: string
          contato?: string
          motivo?: string | null
          created_at?: string
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          id: string
          workspace_id: string
          ator: string | null
          acao: string
          entidade: string
          entidade_id: string | null
          detalhe: Json
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          ator?: string | null
          acao: string
          entidade: string
          entidade_id?: string | null
          detalhe?: Json
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          ator?: string | null
          acao?: string
          entidade?: string
          entidade_id?: string | null
          detalhe?: Json
          created_at?: string
        }
        Relationships: []
      }
      calendar_availability: {
        Row: {
          id: string
          workspace_id: string
          weekday: number
          start_time: string
          end_time: string
          slot_minutes: number
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          weekday: number
          start_time: string
          end_time: string
          slot_minutes?: number
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          weekday?: number
          start_time?: string
          end_time?: string
          slot_minutes?: number
          created_at?: string
        }
        Relationships: []
      }
      appointments: {
        Row: {
          id: string
          workspace_id: string
          lead_id: string | null
          title: string
          start_at: string
          end_at: string
          status: 'agendado' | 'confirmado' | 'concluido' | 'cancelado' | 'no_show'
          created_by: string | null
          assigned_to: string | null
          notes: string | null
          meeting_url: string | null
          confirmed_at: string | null
          reminder_sent_at: string | null
          completed_at: string | null
          updated_at: string
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          lead_id?: string | null
          title: string
          start_at: string
          end_at: string
          status?: 'agendado' | 'confirmado' | 'concluido' | 'cancelado' | 'no_show'
          created_by?: string | null
          assigned_to?: string | null
          notes?: string | null
          meeting_url?: string | null
          confirmed_at?: string | null
          reminder_sent_at?: string | null
          completed_at?: string | null
          updated_at?: string
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          lead_id?: string | null
          title?: string
          start_at?: string
          end_at?: string
          status?: 'agendado' | 'confirmado' | 'concluido' | 'cancelado' | 'no_show'
          created_by?: string | null
          assigned_to?: string | null
          notes?: string | null
          meeting_url?: string | null
          confirmed_at?: string | null
          reminder_sent_at?: string | null
          completed_at?: string | null
          updated_at?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'appointments_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
        ]
      }
      workspace_settings: {
        Row: {
          workspace_id: string
          monthly_ai_cost_usd: number
          monthly_voice_minutes: number
          monthly_messages: number
          timezone: string
          recording_retention_days: number
          disclosure_text: string
          followup_enabled: boolean
          followup_inactivity_minutes: number
          followup_interval_hours: number
          followup_max_attempts: number
          followup_business_hours_only: boolean
          followup_template: string
          ai_only_new_contacts: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          workspace_id: string
          monthly_ai_cost_usd?: number
          monthly_voice_minutes?: number
          monthly_messages?: number
          timezone?: string
          recording_retention_days?: number
          disclosure_text?: string
          followup_enabled?: boolean
          followup_inactivity_minutes?: number
          followup_interval_hours?: number
          followup_max_attempts?: number
          followup_business_hours_only?: boolean
          followup_template?: string
          ai_only_new_contacts?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          workspace_id?: string
          monthly_ai_cost_usd?: number
          monthly_voice_minutes?: number
          monthly_messages?: number
          timezone?: string
          recording_retention_days?: number
          disclosure_text?: string
          followup_enabled?: boolean
          followup_inactivity_minutes?: number
          followup_interval_hours?: number
          followup_max_attempts?: number
          followup_business_hours_only?: boolean
          followup_template?: string
          ai_only_new_contacts?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_instances: {
        Row: {
          id: string
          workspace_id: string
          instancia: string
          rotulo: string | null
          modo: 'controlled' | 'official'
          ativo: boolean
          connection_status: string
          phone_number: string | null
          webhook_configured: boolean
          connected_at: string | null
          qr_generated_at: string | null
          history_synced_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          instancia: string
          rotulo?: string | null
          modo?: 'controlled' | 'official'
          ativo?: boolean
          connection_status?: string
          phone_number?: string | null
          webhook_configured?: boolean
          connected_at?: string | null
          qr_generated_at?: string | null
          history_synced_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          instancia?: string
          rotulo?: string | null
          modo?: 'controlled' | 'official'
          ativo?: boolean
          connection_status?: string
          phone_number?: string | null
          webhook_configured?: boolean
          connected_at?: string | null
          qr_generated_at?: string | null
          history_synced_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      marketing_spend: {
        Row: {
          id: string
          workspace_id: string
          campaign_id: string | null
          campaign_name: string
          period_start: string
          period_end: string
          amount: number
          source: string
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          campaign_id?: string | null
          campaign_name?: string
          period_start: string
          period_end: string
          amount: number
          source?: string
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          campaign_id?: string | null
          campaign_name?: string
          period_start?: string
          period_end?: string
          amount?: number
          source?: string
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      lead_events: {
        Row: {
          id: string
          workspace_id: string
          lead_id: string
          event_type: string
          metadata: Json
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          lead_id: string
          event_type: string
          metadata?: Json
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          lead_id?: string
          event_type?: string
          metadata?: Json
          created_at?: string
        }
        Relationships: []
      }
      workspace_telephony_configs: {
        Row: {
          id: string
          workspace_id: string
          provider_label: string
          sip_host: string
          sip_port: number
          transport: string
          sip_username: string
          auth_username: string | null
          password_ciphertext: string
          password_hint: string | null
          caller_id: string | null
          did_number: string | null
          endpoint_name: string
          codecs: string[]
          dtmf_mode: string
          dial_strip_country: boolean
          dial_prefix: string | null
          concurrent_channels: number
          active: boolean
          registration_status: string
          last_error: string | null
          last_checked_at: string | null
          last_test_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          provider_label?: string
          sip_host: string
          sip_port?: number
          transport?: string
          sip_username: string
          auth_username?: string | null
          password_ciphertext: string
          password_hint?: string | null
          caller_id?: string | null
          did_number?: string | null
          endpoint_name: string
          codecs?: string[]
          dtmf_mode?: string
          dial_strip_country?: boolean
          dial_prefix?: string | null
          concurrent_channels?: number
          active?: boolean
          registration_status?: string
          last_error?: string | null
          last_checked_at?: string | null
          last_test_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          provider_label?: string
          sip_host?: string
          sip_port?: number
          transport?: string
          sip_username?: string
          auth_username?: string | null
          password_ciphertext?: string
          password_hint?: string | null
          caller_id?: string | null
          did_number?: string | null
          endpoint_name?: string
          codecs?: string[]
          dtmf_mode?: string
          dial_strip_country?: boolean
          dial_prefix?: string | null
          concurrent_channels?: number
          active?: boolean
          registration_status?: string
          last_error?: string | null
          last_checked_at?: string | null
          last_test_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      transfer_targets: {
        Row: {
          id: string
          workspace_id: string
          tipo: string
          rotulo: string
          destino: string
          user_id: string | null
          endpoint_name: string | null
          priority: number
          active: boolean
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          tipo: string
          rotulo: string
          destino: string
          user_id?: string | null
          endpoint_name?: string | null
          priority?: number
          active?: boolean
          metadata?: Json
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          tipo?: string
          rotulo?: string
          destino?: string
          user_id?: string | null
          endpoint_name?: string | null
          priority?: number
          active?: boolean
          metadata?: Json
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      call_campaigns: {
        Row: {
          id: string
          workspace_id: string
          nome: string
          modo: string
          agent_id: string | null
          telephony_config_id: string | null
          caller_id: string | null
          status: string
          starts_at: string | null
          ends_at: string | null
          window_start: string
          window_end: string
          timezone: string
          max_attempts: number
          concurrency: number
          pause_seconds: number
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          nome: string
          modo?: string
          agent_id?: string | null
          telephony_config_id?: string | null
          caller_id?: string | null
          status?: string
          starts_at?: string | null
          ends_at?: string | null
          window_start?: string
          window_end?: string
          timezone?: string
          max_attempts?: number
          concurrency?: number
          pause_seconds?: number
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          nome?: string
          modo?: string
          agent_id?: string | null
          telephony_config_id?: string | null
          caller_id?: string | null
          status?: string
          starts_at?: string | null
          ends_at?: string | null
          window_start?: string
          window_end?: string
          timezone?: string
          max_attempts?: number
          concurrency?: number
          pause_seconds?: number
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      call_campaign_leads: {
        Row: {
          id: string
          workspace_id: string
          campaign_id: string
          lead_id: string | null
          phone: string
          status: string
          attempts: number
          next_attempt_at: string
          priority: number
          last_call_id: string | null
          last_result: string | null
          last_error: string | null
          claimed_at: string | null
          claimed_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          campaign_id: string
          lead_id?: string | null
          phone: string
          status?: string
          attempts?: number
          next_attempt_at?: string
          priority?: number
          last_call_id?: string | null
          last_result?: string | null
          last_error?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          campaign_id?: string
          lead_id?: string | null
          phone?: string
          status?: string
          attempts?: number
          next_attempt_at?: string
          priority?: number
          last_call_id?: string | null
          last_result?: string | null
          last_error?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      landing_leads: {
        Row: {
          id: string
          nome: string
          empresa: string
          whatsapp: string
          email: string | null
          canal_principal: string | null
          volume_aproximado: string | null
          mensagem: string | null
          origem: string
          utm_source: string | null
          utm_medium: string | null
          utm_campaign: string | null
          consentimento: boolean
          consentimento_em: string | null
          status: string
          crm_lead_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          nome: string
          empresa: string
          whatsapp: string
          email?: string | null
          canal_principal?: string | null
          volume_aproximado?: string | null
          mensagem?: string | null
          origem?: string
          utm_source?: string | null
          utm_medium?: string | null
          utm_campaign?: string | null
          consentimento?: boolean
          consentimento_em?: string | null
          status?: string
          crm_lead_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          nome?: string
          empresa?: string
          whatsapp?: string
          email?: string | null
          canal_principal?: string | null
          volume_aproximado?: string | null
          mensagem?: string | null
          origem?: string
          utm_source?: string | null
          utm_medium?: string | null
          utm_campaign?: string | null
          consentimento?: boolean
          consentimento_em?: string | null
          status?: string
          crm_lead_id?: string | null
          created_at?: string
        }
        Relationships: []
      }
      landing_events: {
        Row: {
          id: string
          event_type: string
          path: string | null
          utm_source: string | null
          utm_medium: string | null
          utm_campaign: string | null
          metadata: Json
          created_at: string
        }
        Insert: {
          id?: string
          event_type: string
          path?: string | null
          utm_source?: string | null
          utm_medium?: string | null
          utm_campaign?: string | null
          metadata?: Json
          created_at?: string
        }
        Update: {
          id?: string
          event_type?: string
          path?: string | null
          utm_source?: string | null
          utm_medium?: string | null
          utm_campaign?: string | null
          metadata?: Json
          created_at?: string
        }
        Relationships: []
      }

      plan_catalog: {
        Row: {
          slug: string
          nome: string
          monthly_price_brl: number
          implantation_amount_brl: number
          users_limit: number
          workspaces_limit: number
          funnels_limit: number
          whatsapp_numbers_limit: number
          active_agents_limit: number
          ai_conversations_month: number
          supports_voice: boolean
          supports_dialer: boolean
          supports_transfer: boolean
          supports_roi: boolean
          supports_full_audit: boolean
          recording_retention_days: number
          active: boolean
          updated_at: string
        }
        Insert: {
          slug: string
          nome: string
          monthly_price_brl: number
          implantation_amount_brl?: number
          users_limit?: number
          workspaces_limit?: number
          funnels_limit?: number
          whatsapp_numbers_limit?: number
          active_agents_limit?: number
          ai_conversations_month?: number
          supports_voice?: boolean
          supports_dialer?: boolean
          supports_transfer?: boolean
          supports_roi?: boolean
          supports_full_audit?: boolean
          recording_retention_days?: number
          active?: boolean
          updated_at?: string
        }
        Update: {
          slug?: string
          nome?: string
          monthly_price_brl?: number
          implantation_amount_brl?: number
          users_limit?: number
          workspaces_limit?: number
          funnels_limit?: number
          whatsapp_numbers_limit?: number
          active_agents_limit?: number
          ai_conversations_month?: number
          supports_voice?: boolean
          supports_dialer?: boolean
          supports_transfer?: boolean
          supports_roi?: boolean
          supports_full_audit?: boolean
          recording_retention_days?: number
          active?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      workspace_subscriptions: {
        Row: {
          workspace_id: string
          plan_slug: string
          cycle: string
          annual_benefit: string
          status: string
          current_period_start: string
          current_period_end: string
          loyalty_until: string | null
          extras: Json
          implantation_amount_brl: number
          implantation_status: string
          implantation_waived_reason: string | null
          notes: string | null
          asaas_customer_id: string | null
          asaas_subscription_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          workspace_id: string
          plan_slug?: string
          cycle?: string
          annual_benefit?: string
          status?: string
          current_period_start?: string
          current_period_end?: string
          loyalty_until?: string | null
          extras?: Json
          implantation_amount_brl?: number
          implantation_status?: string
          implantation_waived_reason?: string | null
          notes?: string | null
          asaas_customer_id?: string | null
          asaas_subscription_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          workspace_id?: string
          plan_slug?: string
          cycle?: string
          annual_benefit?: string
          status?: string
          current_period_start?: string
          current_period_end?: string
          loyalty_until?: string | null
          extras?: Json
          implantation_amount_brl?: number
          implantation_status?: string
          implantation_waived_reason?: string | null
          notes?: string | null
          asaas_customer_id?: string | null
          asaas_subscription_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      workspace_limit_overrides: {
        Row: {
          id: string
          workspace_id: string
          metric: string
          limit_value: number
          reason: string | null
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          metric: string
          limit_value: number
          reason?: string | null
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          metric?: string
          limit_value?: number
          reason?: string | null
          created_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      ai_conversation_usage: {
        Row: {
          id: string
          workspace_id: string
          conversation_id: string
          contact: string
          window_start: string
          window_end: string
          counted_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          conversation_id: string
          contact: string
          window_start: string
          window_end: string
          counted_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          conversation_id?: string
          contact?: string
          window_start?: string
          window_end?: string
          counted_at?: string
        }
        Relationships: []
      }
      onboarding_progress: {
        Row: {
          workspace_id: string
          assisted: boolean
          responsible_user_id: string | null
          company_segment: string | null
          steps: Json
          status: string
          started_at: string
          completed_at: string | null
          updated_at: string
        }
        Insert: {
          workspace_id: string
          assisted?: boolean
          responsible_user_id?: string | null
          company_segment?: string | null
          steps?: Json
          status?: string
          started_at?: string
          completed_at?: string | null
          updated_at?: string
        }
        Update: {
          workspace_id?: string
          assisted?: boolean
          responsible_user_id?: string | null
          company_segment?: string | null
          steps?: Json
          status?: string
          started_at?: string
          completed_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      billing_events: {
      Row: {
        id: string
        provider: string
        event_type: string
        external_key: string
        external_id: string | null
        workspace_id: string | null
        status: string | null
        created_at: string
      }
      Insert: {
        id?: string
        provider?: string
        event_type: string
        external_key: string
        external_id?: string | null
        workspace_id?: string | null
        status?: string | null
        created_at?: string
      }
      Update: {
        id?: string
        provider?: string
        event_type?: string
        external_key?: string
        external_id?: string | null
        workspace_id?: string | null
        status?: string | null
        created_at?: string
      }
      Relationships: []
    }
    platform_settings: {
        Row: {
          id: boolean
          ai_provider: string
          ai_base_url: string
          ai_model_default: string
          ai_model_fast: string
          ai_model_reasoning: string
          ai_api_key_ciphertext: string | null
          ai_api_key_hint: string | null
          ai_global_monthly_limit_usd: number
          ai_automation_enabled: boolean
          transcription_provider: string
          transcription_model: string
          transcription_cost_per_min_usd: number
          tts_provider: string
          tts_model: string
          tts_cost_per_min_usd: number
          voice_catalog: Json
          asaas_env: string
          asaas_base_url: string | null
          asaas_api_key_ciphertext: string | null
          asaas_api_key_hint: string | null
          asaas_webhook_token_ciphertext: string | null
          whatsapp_webhook_secret_ciphertext: string | null
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          id?: boolean
          ai_provider?: string
          ai_base_url?: string
          ai_model_default?: string
          ai_model_fast?: string
          ai_model_reasoning?: string
          ai_api_key_ciphertext?: string | null
          ai_api_key_hint?: string | null
          ai_global_monthly_limit_usd?: number
          ai_automation_enabled?: boolean
          transcription_provider?: string
          transcription_model?: string
          transcription_cost_per_min_usd?: number
          tts_provider?: string
          tts_model?: string
          tts_cost_per_min_usd?: number
          voice_catalog?: Json
          asaas_env?: string
          asaas_base_url?: string | null
          asaas_api_key_ciphertext?: string | null
          asaas_api_key_hint?: string | null
          asaas_webhook_token_ciphertext?: string | null
          whatsapp_webhook_secret_ciphertext?: string | null
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          id?: boolean
          ai_provider?: string
          ai_base_url?: string
          ai_model_default?: string
          ai_model_fast?: string
          ai_model_reasoning?: string
          ai_api_key_ciphertext?: string | null
          ai_api_key_hint?: string | null
          ai_global_monthly_limit_usd?: number
          ai_automation_enabled?: boolean
          transcription_provider?: string
          transcription_model?: string
          transcription_cost_per_min_usd?: number
          tts_provider?: string
          tts_model?: string
          tts_cost_per_min_usd?: number
          voice_catalog?: Json
          asaas_env?: string
          asaas_base_url?: string | null
          asaas_api_key_ciphertext?: string | null
          asaas_api_key_hint?: string | null
          asaas_webhook_token_ciphertext?: string | null
          whatsapp_webhook_secret_ciphertext?: string | null
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      platform_admins: {
        Row: {
          user_id: string
          email: string | null
          origem: string
          created_at: string
        }
        Insert: {
          user_id: string
          email?: string | null
          origem?: string
          created_at?: string
        }
        Update: {
          user_id?: string
          email?: string | null
          origem?: string
          created_at?: string
        }
        Relationships: []
      }
      agent_audit_logs: {
        Row: {
          id: string
          workspace_id: string
          lead_id: string | null
          actor_type: 'ai' | 'human' | 'system'
          action: string
          reason: string | null
          payload: Json
          confidence_score: number | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id?: string
          lead_id?: string | null
          actor_type?: 'ai' | 'human' | 'system'
          action: string
          reason?: string | null
          payload?: Json
          confidence_score?: number | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          lead_id?: string | null
          actor_type?: 'ai' | 'human' | 'system'
          action?: string
          reason?: string | null
          payload?: Json
          confidence_score?: number | null
          created_at?: string
        }
        Relationships: []
      }
      ai_prompt_templates: {
        Row: {
          workspace_id: string
          chave: string
          conteudo: string
          created_at: string
          updated_at: string
        }
        Insert: {
          workspace_id: string
          chave: string
          conteudo?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          workspace_id?: string
          chave?: string
          conteudo?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      agent_settings: {
        Row: {
          workspace_id: string
          agent_name: string | null
          offer_description: string | null
          price_rules: string | null
          available_hours: Json
          qualification_questions: Json
          objection_handlers: Json
          forbidden_promises: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          workspace_id: string
          agent_name?: string | null
          offer_description?: string | null
          price_rules?: string | null
          available_hours?: Json
          qualification_questions?: Json
          objection_handlers?: Json
          forbidden_promises?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          workspace_id?: string
          agent_name?: string | null
          offer_description?: string | null
          price_rules?: string | null
          available_hours?: Json
          qualification_questions?: Json
          objection_handlers?: Json
          forbidden_promises?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          id: string
          workspace_id: string
          user_id: string | null
          lead_id: string | null
          type: string
          title: string
          body: string | null
          read_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id?: string
          user_id?: string | null
          lead_id?: string | null
          type?: string
          title: string
          body?: string | null
          read_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          user_id?: string | null
          lead_id?: string | null
          type?: string
          title?: string
          body?: string | null
          read_at?: string | null
          created_at?: string
        }
        Relationships: []
      }
      agent_event_dedup: {
        Row: {
          id: string
          workspace_id: string
          event_key: string
          event_type: string
          lead_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id?: string
          event_key: string
          event_type: string
          lead_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          event_key?: string
          event_type?: string
          lead_id?: string | null
          created_at?: string
        }
        Relationships: []
      }
      agent_operator_messages: {
        Row: {
          id: string
          workspace_id: string
          user_id: string
          role: 'user' | 'assistant' | 'system'
          content: string
          metadata: Json
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id?: string
          user_id: string
          role: 'user' | 'assistant' | 'system'
          content: string
          metadata?: Json
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          user_id?: string
          role?: 'user' | 'assistant' | 'system'
          content?: string
          metadata?: Json
          created_at?: string
        }
        Relationships: []
      }
      agent_operator_pending_actions: {
        Row: {
          id: string
          workspace_id: string
          user_id: string
          lead_id: string | null
          tool_name: string
          arguments: Json
          summary: string | null
          status: 'pending' | 'confirmed' | 'cancelled' | 'expired'
          expires_at: string
          resolved_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id?: string
          user_id: string
          lead_id?: string | null
          tool_name: string
          arguments?: Json
          summary?: string | null
          status?: 'pending' | 'confirmed' | 'cancelled' | 'expired'
          expires_at?: string
          resolved_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          user_id?: string
          lead_id?: string | null
          tool_name?: string
          arguments?: Json
          summary?: string | null
          status?: 'pending' | 'confirmed' | 'cancelled' | 'expired'
          expires_at?: string
          resolved_at?: string | null
          created_at?: string
        }
        Relationships: []
      }
      platform_audit_log: {
        Row: {
          id: string
          ator: string | null
          acao: string
          detalhe: Json
          created_at: string
        }
        Insert: {
          id?: string
          ator?: string | null
          acao: string
          detalhe?: Json
          created_at?: string
        }
        Update: {
          id?: string
          ator?: string | null
          acao?: string
          detalhe?: Json
          created_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      aceitar_convite: {
        Args: { token: string }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}
