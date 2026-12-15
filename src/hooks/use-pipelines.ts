"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createClient } from "@/lib/supabase/client"
import { useEquipe } from "@/hooks/use-equipe"

export interface Pipeline {
  id: string
  user_id: string
  workspace_id: string | null
  nome: string
  ordem: number
  created_at: string
}

export function usePipelines() {
  const supabase = createClient()
  const queryClient = useQueryClient()
  const { workspaceId } = useEquipe()

  const { data: pipelines = [] } = useQuery({
    queryKey: ["pipelines", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pipelines")
        .select("*")
        .eq("workspace_id" as any, workspaceId as any)
        .order("ordem", { ascending: true })
        .order("created_at", { ascending: true })
      if (error) throw error
      return (data || []) as Pipeline[]
    },
    enabled: !!workspaceId,
  })

  const criar = useMutation({
    mutationFn: async (nome: string) => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) throw new Error("Usuário não autenticado")

      const { error } = await (supabase.from("pipelines") as any).insert({
        user_id: user.id,
        workspace_id: workspaceId,
        nome: nome.trim(),
        ordem: pipelines.length,
      })
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["pipelines"] }),
  })

  return { pipelines, criar }
}
