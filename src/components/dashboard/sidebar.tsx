"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { LayoutDashboard, FileBarChart, Users, LogOut, MessagesSquare, Bot, Gauge, CalendarDays, PhoneCall, BarChart3, Settings2, ShieldCheck } from "lucide-react"
import { Logo } from "@/components/brand/logo"
import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/client"
import { useToast } from "@/hooks/use-toast"
import { useEquipe, ROTULOS_PAPEL } from "@/hooks/use-equipe"
import { usePlatformOwner } from "@/hooks/use-platform-owner"
import { cn } from "@/lib/utils"

const navItems = [
  { href: "/dashboard", label: "Pipeline", icon: LayoutDashboard },
  { href: "/conversao", label: "Conversão", icon: BarChart3 },
  { href: "/conversas", label: "Conversas", icon: MessagesSquare },
  { href: "/ligacoes", label: "Ligações", icon: PhoneCall },
  { href: "/calendario", label: "Calendário", icon: CalendarDays },
  { href: "/agentes", label: "Agentes IA", icon: Bot },
  { href: "/relatorios", label: "Relatórios", icon: FileBarChart },
  { href: "/uso", label: "Uso e auditoria", icon: Gauge },
  { href: "/equipe", label: "Equipe", icon: Users },
  { href: "/configuracoes", label: "Configurações", icon: Settings2 },
]

export function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const { toast } = useToast()
  const { usuario, workspace, papel } = useEquipe()
  const { data: isPlatformOwner = false } = usePlatformOwner()
  const itensNavegacao = isPlatformOwner
    ? [
        ...navItems,
        { href: "/plataforma", label: "Plataforma", icon: ShieldCheck },
      ]
    : navItems

  const iniciais = (usuario?.email ?? "?").slice(0, 2).toUpperCase()

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    toast({
      title: "Logout realizado",
      description: "Você foi desconectado com sucesso.",
    })
    router.push("/auth/login")
    router.refresh()
  }

  return (
    <aside className="hidden w-[252px] shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
      <div className="flex h-16 items-center border-b border-slate-100 px-5">
        <Logo href="/dashboard" />
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-5">
        <p className="mb-3 truncate px-3 text-[11px] font-medium text-slate-400">
          {workspace?.nome ?? "Workspace"}
        </p>
        <p className="eyebrow px-3 pb-2">CRM</p>
        <nav className="space-y-1">
          {itensNavegacao.map((item) => {
            const Icon = item.icon
            const isActive = pathname === item.href
            return (
              <Link key={item.href} href={item.href}>
                <div
                  className={cn(
                    "group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-primary text-white shadow-sm shadow-primary/20"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  )}
                >
                  {isActive && (
                    <span className="absolute -left-3 h-6 w-1 rounded-r-full bg-primary" />
                  )}
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  <span>{item.label}</span>
                </div>
              </Link>
            )
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 p-3">
        <div className="mb-2 flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2.5">
          <div className="brand-gradient flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white">
            {iniciais}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-slate-900">
              {usuario?.email ?? "Carregando..."}
            </p>
            <p className="text-[11px] text-slate-500">
              {papel ? ROTULOS_PAPEL[papel] : "—"}
            </p>
          </div>
        </div>
        <Button
          variant="ghost"
          className="w-full justify-start text-slate-500 hover:text-destructive"
          onClick={handleLogout}
        >
          <LogOut className="mr-2 h-4 w-4" />
          Sair da conta
        </Button>
      </div>
    </aside>
  )
}
