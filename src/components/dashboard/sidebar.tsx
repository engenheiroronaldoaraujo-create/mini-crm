"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { LogOut } from "lucide-react"
import { Logo } from "@/components/brand/logo"
import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/client"
import { useToast } from "@/hooks/use-toast"
import { useEquipe, ROTULOS_PAPEL } from "@/hooks/use-equipe"
import { usePlatformOwner } from "@/hooks/use-platform-owner"
import { GRUPOS_NAVEGACAO, itensVisiveis } from "@/lib/navegacao"
import { cn } from "@/lib/utils"

export function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const { toast } = useToast()
  const { usuario, workspace, papel } = useEquipe()
  const { data: isPlatformOwner = false } = usePlatformOwner()
  const itens = itensVisiveis(isPlatformOwner)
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
        <p className="mb-4 truncate px-3 text-[11px] font-medium text-slate-400">
          {workspace?.nome ?? "Workspace"}
        </p>
        {GRUPOS_NAVEGACAO.map((grupo) => {
          const doGrupo = itens.filter((item) => item.grupo === grupo)
          if (doGrupo.length === 0) return null
          return (
            <div key={grupo} className="mb-4">
              <p className="eyebrow px-3 pb-2">{grupo}</p>
              <nav className="space-y-1">
                {doGrupo.map((item) => {
                  const Icon = item.icone
                  const isActive =
                    pathname === item.href ||
                    (item.href === "/configuracoes" && pathname === "/implantacao")
                  return (
                    <Link key={item.href} href={item.href} title={item.descricao}>
                      <div
                        className={cn(
                          "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                          isActive
                            ? "bg-secondary font-semibold text-foreground"
                            : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                        )}
                      >
                        {isActive && (
                          <span className="absolute -left-3 h-5 w-[3px] rounded-r-full bg-primary" />
                        )}
                        <Icon className="h-[18px] w-[18px] shrink-0" />
                        <span>{item.rotulo}</span>
                      </div>
                    </Link>
                  )
                })}
              </nav>
            </div>
          )
        })}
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
