"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { LogOut, Menu } from "lucide-react"
import { Logo } from "@/components/brand/logo"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { createClient } from "@/lib/supabase/client"
import { useToast } from "@/hooks/use-toast"
import { usePlatformOwner } from "@/hooks/use-platform-owner"
import { GRUPOS_NAVEGACAO, itensVisiveis } from "@/lib/navegacao"
import { cn } from "@/lib/utils"

export function MobileNav() {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()
  const router = useRouter()
  const { toast } = useToast()
  const { data: isPlatformOwner = false } = usePlatformOwner()
  const itens = itensVisiveis(isPlatformOwner)

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    setOpen(false)
    toast({
      title: "Logout realizado",
      description: "Você foi desconectado com sucesso.",
    })
    router.push("/auth/login")
    router.refresh()
  }

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="shrink-0 lg:hidden"
        aria-label="Abrir menu"
        onClick={() => setOpen(true)}
      >
        <Menu className="h-5 w-5" />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="flex w-64 flex-col p-0">
          <SheetHeader className="border-b border-slate-200 p-6 pb-4 text-left">
            <SheetTitle asChild>
              <Logo href="/dashboard" />
            </SheetTitle>
          </SheetHeader>
          <nav className="flex-1 space-y-4 overflow-y-auto p-4">
            {GRUPOS_NAVEGACAO.map((grupo) => {
              const doGrupo = itens.filter((item) => item.grupo === grupo)
              if (doGrupo.length === 0) return null
              return (
                <div key={grupo} className="space-y-1">
                  <p className="eyebrow px-2 pb-1">{grupo}</p>
                  {doGrupo.map((item) => {
                    const Icon = item.icone
                    const isActive =
                      pathname === item.href ||
                      (item.href === "/configuracoes" && pathname === "/implantacao")
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setOpen(false)}
                      >
                        <Button
                          variant={isActive ? "default" : "ghost"}
                          className={cn(
                            "w-full justify-start",
                            isActive && "bg-secondary font-semibold text-foreground"
                          )}
                        >
                          <Icon className="mr-2 h-4 w-4" />
                          {item.rotulo}
                        </Button>
                      </Link>
                    )
                  })}
                </div>
              )
            })}
          </nav>
          <div className="border-t border-slate-200 p-4">
            <Button
              variant="ghost"
              className="w-full justify-start text-destructive hover:text-destructive"
              onClick={handleLogout}
            >
              <LogOut className="mr-2 h-4 w-4" />
              Sair
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
