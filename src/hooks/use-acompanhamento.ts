"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createClient } from "@/lib/supabase/client"
import type { FollowUp, StageHistory } from "@/types/database"

export function useFollowUps(leadId?: string) {
  const supabase = createClient()
  const queryClient = useQueryClient()

  const { data: followUps = [] } = useQuery({
    queryKey: ["follow-ups", leadId ?? "todos"],
    queryFn: async () => {
      let query = supabase.from("follow_ups").select("*") as any
      if (leadId) query = query.eq("lead_id", leadId)
      const { data, error } = await query.order("due_date", { ascending: true })
      if (error) throw error
      return (data || []) as FollowUp[]
    },
  })

  const criar = useMutation({
    mutationFn: async (dados: {
      leadId: string
      descricao: string
      dueDate: string
    }) => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) throw new Error("Usuário não autenticado")

      const { error } = await (supabase.from("follow_ups") as any).insert({
        user_id: user.id,
        lead_id: dados.leadId,
        descricao: dados.descricao,
        due_date: dados.dueDate,
      })
      if (error) throw error
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["follow-ups"] }),
  })

  const alternar = useMutation({
    mutationFn: async ({ id, done }: { id: string; done: boolean }) => {
      const { error } = await (supabase
        .from("follow_ups") as any)
        .update({ done })
        .eq("id", id)
      if (error) throw error
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["follow-ups"] }),
  })

  return { followUps, criar, alternar }
}

export function useStageHistory() {
  const supabase = createClient()

  const { data: historico = [] } = useQuery({
    queryKey: ["stage-history"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stage_history")
        .select("*")
        .order("created_at", { ascending: true })
      if (error) throw error
      return (data || []) as StageHistory[]
    },
  })

  // Última entrada por lead — usada para "há X dias neste estágio".
  const ultimoPorLead = historico.reduce<Record<string, StageHistory>>(
    (mapa, item) => {
      mapa[item.lead_id] = item
      return mapa
    },
    {}
  )

  return { historico, ultimoPorLead }
}
