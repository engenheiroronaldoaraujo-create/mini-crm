"use client"

import { useQuery } from "@tanstack/react-query"

export interface PlanoCatalogo {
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
}

export interface AssinaturaPlano {
  workspace_id: string
  plan_slug: string
  cycle: string
  annual_benefit: string
  status: string
  current_period_start: string
  current_period_end: string
  loyalty_until: string | null
  extras: Record<string, unknown>
  implantation_amount_brl: number
  implantation_status: string
  implantation_waived_reason: string | null
}

export interface LimitesUso {
  users: number
  funnels: number
  whatsapp_numbers: number
  active_agents: number
  ai_conversations: number
}

export interface DadosPlanoWorkspace {
  assinatura: AssinaturaPlano | null
  plano: PlanoCatalogo | null
  limites: Record<string, number> | null
  uso: LimitesUso
  vozes?: Array<{ id: string; rotulo: string }>
}

export function usePlano() {
  return useQuery({
    queryKey: ["plano-workspace"],
    queryFn: async () => {
      const resposta = await fetch("/api/subscriptions/me", { cache: "no-store" })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao carregar o plano.")
      return corpo as DadosPlanoWorkspace
    },
    staleTime: 30000,
    retry: false,
  })
}
