"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createClient } from "@/lib/supabase/client"

export type Papel = "owner" | "admin" | "vendedor" | "visualizador"
export type PapelConvite = Exclude<Papel, "owner">

export const ROTULOS_PAPEL: Record<Papel, string> = {
  owner: "Proprietário",
  admin: "Administrador",
  vendedor: "Vendedor",
  visualizador: "Visualizador",
}

export interface Membro {
  workspace_id: string
  user_id: string
  role: Papel
  email: string | null
  active: boolean
  created_at: string
}

function podeEscrever(papel: Papel | undefined): boolean {
  return papel !== undefined && papel !== "visualizador"
}

export function useEquipe() {
  const supabase = createClient()
  const queryClient = useQueryClient()

  const { data: usuario } = useQuery({
    queryKey: ["usuario-atual"],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      return user
    },
  })

  const { data: vinculos = [] } = useQuery({
    queryKey: ["meus-workspaces"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("workspace_members")
        .select("*")
        .eq("user_id", usuario?.id ?? "")
      if (error) throw error
      return (data || []) as Membro[]
    },
    enabled: !!usuario?.id,
  })

  const vinculo = vinculos
    .filter((item) => item.active)
    .sort((a, b) => {
      const aPessoal = a.role === "owner" ? 1 : 0
      const bPessoal = b.role === "owner" ? 1 : 0
      if (aPessoal !== bPessoal) return aPessoal - bPessoal
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    })[0]
  const workspaceId = vinculo?.workspace_id ?? ""
  const papel = vinculo?.role

  const { data: workspace } = useQuery({
    queryKey: ["workspace", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("workspaces")
        .select("*")
        .eq("id", workspaceId)
        .single()
      if (error) throw error
      return data as { id: string; nome: string; owner_id: string }
    },
    enabled: !!workspaceId,
  })

  const { data: membros = [] } = useQuery({
    queryKey: ["membros", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("workspace_members")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: true })
      if (error) throw error
      return (data || []) as Membro[]
    },
    enabled: !!workspaceId,
  })

  const convidar = useMutation({
    mutationFn: async ({ email, role }: { email: string; role: PapelConvite }) => {
      const userId = usuario?.id
      if (!userId) throw new Error("Usuário não autenticado")
      const bytes = new Uint8Array(32)
      crypto.getRandomValues(bytes)
      const token = Array.from(bytes)
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("")
      const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(token)
      )
      const tokenHash = Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("")

      const { error } = await supabase.from("workspace_invites").insert({
        workspace_id: workspaceId,
        email: email.trim() || null,
        role,
        token_hash: tokenHash,
        created_by: userId,
      })
      if (error) throw error

      return `${window.location.origin}/convite/${token}`
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["convites"] }),
  })

  const alterarPapel = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: Papel }) => {
      const { error } = await supabase.from("workspace_members")
        .update({ role })
        .eq("workspace_id", workspaceId)
        .eq("user_id", userId)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["membros"] }),
  })

  const desativar = useMutation({
    mutationFn: async (userId: string) => {
      const { error } = await supabase.from("workspace_members")
        .update({ active: false })
        .eq("workspace_id", workspaceId)
        .eq("user_id", userId)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["membros"] }),
  })

  return {
    usuario,
    workspaceId,
    workspace,
    papel,
    membros,
    podeEditar: podeEscrever(papel),
    podeGerenciar: papel === "owner" || papel === "admin",
    convidar,
    alterarPapel,
    desativar,
  }
}
