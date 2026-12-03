"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createClient } from "@/lib/supabase/client"

export interface Pipeline {
  id: string
  user_id: string
  nome: string
  ordem: number
  created_at: string
}

export function usePipelines() {
  const supabase = createClient()
  const queryClient = useQueryClient()

  const { data: pipelines = [] } = useQuery({
    queryKey: ["pipelines"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pipelines")
        .select("*")
        .order("ordem", { ascending: true })
      if (error) throw error
      return (data || []) as Pipeline[]
    },
  })

  const criar = useMutation({
    mutationFn: async (nome: string) => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) throw new Error("Usuário não autenticado")

      const { error } = await (supabase.from("pipelines") as any).insert({
        user_id: user.id,
        nome: nome.trim(),
        ordem: pipelines.length,
      })
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["pipelines"] }),
  })

  return { pipelines, criar }
}
