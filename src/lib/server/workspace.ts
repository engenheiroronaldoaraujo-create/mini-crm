import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/supabase/database.types"

export type PapelUsuario = "owner" | "admin" | "vendedor" | "visualizador"

export interface ContextoUsuario {
  userId: string
  email: string | null
  workspaceId: string
  papel: PapelUsuario
  podeEditar: boolean
  podeGerenciar: boolean
}

interface Membro {
  workspace_id: string
  role: PapelUsuario
  active: boolean
  created_at: string
}

/**
 * Resolve o mesmo workspace ativo usado pela interface e pelos helpers do banco:
 * convite (não-owner) tem preferência sobre o workspace pessoal.
 */
export async function obterContextoUsuario(
  supabase: SupabaseClient<Database>
): Promise<ContextoUsuario | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const { data } = await supabase
    .from("workspace_members")
    .select("workspace_id, role, active, created_at")
    .eq("user_id", user.id)

  const membros = ((data ?? []) as Membro[])
    .filter((item) => item.active)
    .sort((a, b) => {
      const aPessoal = a.role === "owner" ? 1 : 0
      const bPessoal = b.role === "owner" ? 1 : 0
      if (aPessoal !== bPessoal) return aPessoal - bPessoal
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    })

  const atual = membros[0]
  if (!atual) return null

  return {
    userId: user.id,
    email: user.email ?? null,
    workspaceId: atual.workspace_id,
    papel: atual.role,
    podeEditar: atual.role !== "visualizador",
    podeGerenciar: atual.role === "owner" || atual.role === "admin",
  }
}
