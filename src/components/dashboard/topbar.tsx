"use client"

import { usePathname } from "next/navigation"
import { ChevronRight } from "lucide-react"
import { UserProfile } from "./user-profile"
import { MobileNav } from "./mobile-nav"

const TITULOS: Record<string, string> = {
  "/dashboard": "Pipeline de vendas",
  "/conversas": "Central de conversas",
  "/ligacoes": "Ligações",
  "/calendario": "Calendário",
  "/agentes": "Agentes de IA",
  "/relatorios": "Relatórios",
  "/uso": "Uso e auditoria",
  "/equipe": "Equipe",
}

export function Topbar() {
  const pathname = usePathname()
  const titulo = TITULOS[pathname] ?? "CRM"

  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b border-slate-200 bg-white/90 px-3 backdrop-blur sm:gap-3 sm:px-6">
      <MobileNav />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
          <span>AtendaTop</span>
          <ChevronRight className="h-3 w-3" />
          <span className="text-primary">{titulo}</span>
        </div>
        <h2 className="truncate text-base font-bold text-slate-900 sm:text-lg">
          {titulo}
        </h2>
      </div>
      <UserProfile />
    </header>
  )
}
