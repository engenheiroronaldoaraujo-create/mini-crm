"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { LayoutDashboard, FileBarChart, Users, LogOut, Menu, MessagesSquare, Bot, Gauge, CalendarDays, PhoneCall, BarChart3, Settings2, ShieldCheck } from "lucide-react"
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
import { cn } from "@/lib/utils"

export function MobileNav() {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()
  const router = useRouter()
  const { toast } = useToast()
  const { data: isPlatformOwner = false } = usePlatformOwner()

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
        <SheetContent side="left" className="w-64 p-0 flex flex-col">
          <SheetHeader className="p-6 pb-4 border-b border-slate-200 text-left">
            <SheetTitle asChild>
              <Logo href="/dashboard" />
            </SheetTitle>
          </SheetHeader>
          <nav className="flex-1 p-4 space-y-2">
            <Link href="/dashboard" onClick={() => setOpen(false)}>
              <Button
                variant={pathname === "/dashboard" ? "default" : "ghost"}
                className={cn(
                  "w-full justify-start",
                  pathname === "/dashboard" &&
                    "bg-primary text-primary-foreground"
                )}
              >
                <LayoutDashboard className="mr-2 h-4 w-4" />
                Pipeline
              </Button>
            </Link>
            <Link href="/conversao" onClick={() => setOpen(false)}>
              <Button
                variant={pathname === "/conversao" ? "default" : "ghost"}
                className={cn(
                  "w-full justify-start",
                  pathname === "/conversao" && "bg-primary text-primary-foreground"
                )}
              >
                <BarChart3 className="mr-2 h-4 w-4" />
                Conversão
              </Button>
            </Link>
            <Link href="/conversas" onClick={() => setOpen(false)}>
              <Button
                variant={pathname === "/conversas" ? "default" : "ghost"}
                className={cn(
                  "w-full justify-start",
                  pathname === "/conversas" && "bg-primary text-primary-foreground"
                )}
              >
                <MessagesSquare className="mr-2 h-4 w-4" />
                Conversas
              </Button>
            </Link>
            <Link href="/ligacoes" onClick={() => setOpen(false)}>
              <Button
                variant={pathname === "/ligacoes" ? "default" : "ghost"}
                className={cn(
                  "w-full justify-start",
                  pathname === "/ligacoes" && "bg-primary text-primary-foreground"
                )}
              >
                <PhoneCall className="mr-2 h-4 w-4" />
                Ligações
              </Button>
            </Link>
            <Link href="/calendario" onClick={() => setOpen(false)}>
              <Button
                variant={pathname === "/calendario" ? "default" : "ghost"}
                className={cn(
                  "w-full justify-start",
                  pathname === "/calendario" && "bg-primary text-primary-foreground"
                )}
              >
                <CalendarDays className="mr-2 h-4 w-4" />
                Calendário
              </Button>
            </Link>
            <Link href="/agentes" onClick={() => setOpen(false)}>
              <Button
                variant={pathname === "/agentes" ? "default" : "ghost"}
                className={cn(
                  "w-full justify-start",
                  pathname === "/agentes" && "bg-primary text-primary-foreground"
                )}
              >
                <Bot className="mr-2 h-4 w-4" />
                Agentes IA
              </Button>
            </Link>
            <Link href="/uso" onClick={() => setOpen(false)}>
              <Button
                variant={pathname === "/uso" ? "default" : "ghost"}
                className={cn(
                  "w-full justify-start",
                  pathname === "/uso" && "bg-primary text-primary-foreground"
                )}
              >
                <Gauge className="mr-2 h-4 w-4" />
                Uso e auditoria
              </Button>
            </Link>
            <Link href="/relatorios" onClick={() => setOpen(false)}>
              <Button
                variant={pathname === "/relatorios" ? "default" : "ghost"}
                className={cn(
                  "w-full justify-start",
                  pathname === "/relatorios" &&
                    "bg-primary text-primary-foreground"
                )}
              >
                <FileBarChart className="mr-2 h-4 w-4" />
                Relatórios
              </Button>
            </Link>
            <Link href="/equipe" onClick={() => setOpen(false)}>
              <Button
                variant={pathname === "/equipe" ? "default" : "ghost"}
                className={cn(
                  "w-full justify-start",
                  pathname === "/equipe" && "bg-primary text-primary-foreground"
                )}
              >
                <Users className="mr-2 h-4 w-4" />
                Equipe
              </Button>
            </Link>
            <Link href="/configuracoes" onClick={() => setOpen(false)}>
              <Button
                variant={pathname === "/configuracoes" ? "default" : "ghost"}
                className={cn(
                  "w-full justify-start",
                  pathname === "/configuracoes" && "bg-primary text-primary-foreground"
                )}
              >
                <Settings2 className="mr-2 h-4 w-4" />
                Configurações
              </Button>
            </Link>
            {isPlatformOwner && (
              <Link href="/plataforma" onClick={() => setOpen(false)}>
                <Button
                  variant={pathname === "/plataforma" ? "default" : "ghost"}
                  className={cn(
                    "w-full justify-start",
                    pathname === "/plataforma" && "bg-primary text-primary-foreground"
                  )}
                >
                  <ShieldCheck className="mr-2 h-4 w-4" />
                  Plataforma
                </Button>
              </Link>
            )}
          </nav>
          <div className="p-4 border-t border-slate-200">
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
