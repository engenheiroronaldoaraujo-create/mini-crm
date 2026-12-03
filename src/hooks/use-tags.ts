"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createClient } from "@/lib/supabase/client"

export interface Tag {
  id: string
  user_id: string
  nome: string
  cor: string
  created_at: string
}

export interface TagDoLead {
  lead_id: string
  tag_id: string
  user_id: string
}

export const CORES_ETIQUETA = [
  "#0E7C7B",
  "#2563EB",
  "#7C3AED",
  "#DB2777",
  "#DC2626",
  "#EA580C",
  "#16A34A",
  "#0891B2",
]

export function useTags() {
  const supabase = createClient()
  const queryClient = useQueryClient()

  const { data: tags = [], isLoading } = useQuery({
    queryKey: ["tags"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tags")
        .select("*")
        .order("nome", { ascending: true })

      if (error) throw error
      return (data || []) as unknown as Tag[]
    },
  })

  const criar = useMutation({
    mutationFn: async ({ nome, cor }: { nome: string; cor: string }) => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) throw new Error("Usuário não autenticado")

      const { data, error } = await (supabase
        .from("tags") as any)
        .insert({ nome: nome.trim(), cor, user_id: user.id })
        .select("*")
        .single()

      if (error) throw error
      return data as unknown as Tag
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tags"] }),
  })

  const renomear = useMutation({
    mutationFn: async ({ id, nome }: { id: string; nome: string }) => {
      const { error } = await (supabase
        .from("tags") as any)
        .update({ nome: nome.trim() })
        .eq("id", id)

      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tags"] }),
  })

  const excluir = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("tags").delete().eq("id", id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tags"] })
      queryClient.invalidateQueries({ queryKey: ["lead-tags"] })
    },
  })

  return { tags, isLoading, criar, renomear, excluir }
}

export function useTagsDosLeads() {
  const supabase = createClient()
  const queryClient = useQueryClient()

  const { data: rows = [] } = useQuery({
    queryKey: ["lead-tags"],
    queryFn: async () => {
      const { data, error } = await supabase.from("lead_tags").select("*")
      if (error) throw error
      return (data || []) as unknown as TagDoLead[]
    },
  })

  const atribuir = useMutation({
    mutationFn: async ({
      leadId,
      ids,
    }: {
      leadId: string
      ids: string[]
    }) => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) throw new Error("Usuário não autenticado")

      const atuais = rows
        .filter((row) => row.lead_id === leadId)
        .map((row) => row.tag_id)

      const remover = atuais.filter((id) => !ids.includes(id))
      const adicionar = ids.filter((id) => !atuais.includes(id))

      if (remover.length) {
        const { error } = await supabase
          .from("lead_tags")
          .delete()
          .eq("lead_id", leadId)
          .in("tag_id", remover)
        if (error) throw error
      }

      if (adicionar.length) {
        const { error } = await (supabase.from("lead_tags") as any).insert(
          adicionar.map((tag_id) => ({
            lead_id: leadId,
            tag_id,
            user_id: user.id,
          }))
        )
        if (error) throw error
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["lead-tags"] }),
  })

  return { rows, atribuir }
}
