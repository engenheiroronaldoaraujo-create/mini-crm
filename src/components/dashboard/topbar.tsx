"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { Bell, ChevronRight, Search } from "lucide-react"
import { UserProfile } from "./user-profile"
import { MobileNav } from "./mobile-nav"
import { CommandPalette } from "./command-palette"
import { useEquipe } from "@/hooks/use-equipe"
import { createClient } from "@/lib/supabase/client"

const TITULOS: Record<string, string> = {
  "/dashboard": "Pipeline de vendas",
  "/conversao": "Conversão de campanhas",
  "/conversas": "Central de conversas",
  "/ligacoes": "Ligações",
  "/calendario": "Calendário",
  "/agentes": "Agentes de IA",
  "/relatorios": "Relatórios",
  "/uso": "Uso e auditoria",
  "/equipe": "Equipe",
  "/onboarding": "Primeiros passos",
  "/configuracoes": "Configurações",
  "/implantacao": "Configurações",
  "/plataforma": "Configurações da plataforma",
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
      className="flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
      title="Conversas aguardando atendimento humano"
    >
      <Bell className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">{pendentes} aguardando</span>
      <span className="sm:hidden">{pendentes}</span>
    </Link>
  )
}

export function Topbar() {
  const pathname = usePathname()
  const titulo =
    TITULOS[pathname] ??
    (pathname.startsWith("/plataforma/clientes/")
      ? "Configurações da plataforma"
      : "CRM")
  const [paletaAberta, setPaletaAberta] = useState(false)

  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b border-slate-200 bg-white/90 px-3 backdrop-blur sm:gap-3 sm:px-6">
      <MobileNav />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
          <span>Fluana</span>
          <ChevronRight className="h-3 w-3" />
          <span className="text-primary">{titulo}</span>
        </div>
        <h2 className="truncate text-base font-bold text-slate-900 sm:text-lg">
          {titulo}
        </h2>
      </div>
      <button
        type="button"
        onClick={() => setPaletaAberta(true)}
        className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-500 transition hover:border-slate-300 hover:text-slate-700 sm:flex"
        title="Buscar telas e ações rápidas (Ctrl+K)"
      >
        <Search className="h-3.5 w-3.5" />
        <span>Buscar</span>
        <kbd className="rounded border border-slate-200 px-1 text-[10px]">⌘K</kbd>
      </button>
      <AlertaHandoffs />
      <UserProfile />
      <CommandPalette open={paletaAberta} onOpenChange={setPaletaAberta} />
    </header>
  )
}
