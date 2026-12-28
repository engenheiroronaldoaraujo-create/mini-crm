"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { Bell, Search } from "lucide-react"
import { UserProfile } from "./user-profile"
import { MobileNav } from "./mobile-nav"
import { CommandPalette } from "./command-palette"
import { useEquipe } from "@/hooks/use-equipe"
import { createClient } from "@/lib/supabase/client"

const TITULOS: Record<string, string> = {
  "/dashboard": "Pipeline de vendas",
  "/onboarding": "Primeiros passos",
  "/conversao": "Conversão de campanhas",
  "/conversas": "Central de conversas",
  "/ligacoes": "Ligações",
  "/calendario": "Calendário",
  "/agentes": "Agentes de IA",
  "/operador": "Copiloto IA",
  "/relatorios": "Relatórios",
  "/uso": "Uso e auditoria",
  "/equipe": "Equipe",
  "/configuracoes": "Configurações",
  "/implantacao": "Configurações",
  "/plataforma": "Configurações da plataforma",
  "/setup-plataforma": "Administradores da plataforma",
  "/design-system": "Design System",
}

function AlertaHandoffs() {
  const { workspaceId } = useEquipe()
  const supabase = createClient()
  const { data: pendentes = 0 } = useQuery({
    queryKey: ["handoffs-pendentes", workspaceId],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("conversations")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId)
        .eq("status", "pendente")
      if (error) throw error
      return count ?? 0
    },
    enabled: !!workspaceId,
    refetchInterval: 20000,
  })

  if (!pendentes) return null

  return (
    <Link
      href="/conversas"
      className="inline-flex items-center gap-1.5 rounded-md border border-warning/30 bg-warning-soft px-2.5 py-1.5 text-xs font-medium text-warning transition hover:bg-warning/15"
      title="Conversas aguardando atendimento humano"
    >
      <Bell className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">{pendentes} aguardando</span>
      <span className="num sm:hidden">{pendentes}</span>
    </Link>
  )
}

export function Topbar() {
  const pathname = usePathname()
  const titulo =
    TITULOS[pathname] ??
    (pathname.startsWith("/plataforma/clientes/")
      ? "Configurações da plataforma"
      : "Fluana")
  const [paletaAberta, setPaletaAberta] = useState(false)

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-card px-3 sm:px-6">
      <MobileNav />
      <p className="font-display text-[15px] font-semibold tracking-tight text-foreground">
        {titulo}
      </p>
      <div className="flex-1" />
      <button
        type="button"
        onClick={() => setPaletaAberta(true)}
        className="hidden items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-muted-foreground transition hover:border-foreground/20 hover:text-foreground sm:flex"
        title="Buscar telas e ações rápidas (Ctrl+K)"
      >
        <Search className="h-3.5 w-3.5" />
        <span>Buscar</span>
        <kbd className="rounded border border-border px-1 text-[10px]">⌘K</kbd>
      </button>
      <AlertaHandoffs />
      <UserProfile />
      <CommandPalette open={paletaAberta} onOpenChange={setPaletaAberta} />
    </header>
  )
}
