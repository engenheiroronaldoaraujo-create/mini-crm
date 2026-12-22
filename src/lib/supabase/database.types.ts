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
          status: 'new' | 'contacted' | 'negotiation' | 'closed' | 'lost'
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
          contact_name: string | null
          contact_phone: string | null
          contact_role: string | null
          contact_sector: string | null
          contact_notes: string | null
          contact_saved_at: string | null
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
          status?: 'new' | 'contacted' | 'negotiation' | 'closed' | 'lost'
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
          contact_name?: string | null
          contact_phone?: string | null
          contact_role?: string | null
          contact_sector?: string | null
          contact_notes?: string | null
          contact_saved_at?: string | null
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
          status?: 'new' | 'contacted' | 'negotiation' | 'closed' | 'lost'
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
          contact_name?: string | null
          contact_phone?: string | null
          contact_role?: string | null
          contact_sector?: string | null
          contact_notes?: string | null
          contact_saved_at?: string | null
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
          status: 'agendado' | 'concluido' | 'cancelado'
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          lead_id?: string | null
          title: string
          start_at: string
          end_at: string
          status?: 'agendado' | 'concluido' | 'cancelado'
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          lead_id?: string | null
          title?: string
          start_at?: string
          end_at?: string
          status?: 'agendado' | 'concluido' | 'cancelado'
          created_by?: string | null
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
