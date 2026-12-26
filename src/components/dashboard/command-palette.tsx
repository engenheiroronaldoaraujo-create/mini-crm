"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowRight, Search, Sparkles } from "lucide-react"
import { usePlatformOwner } from "@/hooks/use-platform-owner"
import { itensVisiveis } from "@/lib/navegacao"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"

interface Acao {
  href: string
  rotulo: string
  descricao: string
  atalho?: string
}

const ACOES_RAPIDAS: Acao[] = [
  {
    href: "/dashboard?novo=1",
    rotulo: "Novo lead",
    descricao: "Abre o cadastro de lead direto no funil",
  },
  {
    href: "/onboarding",
    rotulo: "Primeiros passos",
    descricao: "Retomar a implantação guiada",
  },
  {
    href: "/configuracoes",
    rotulo: "Testar conexões",
    descricao: "Validar WhatsApp, IA, voz e SIP",
  },
  {
    href: "/agentes?modelo=clinica",
    rotulo: "Criar agente com modelo pronto",
    descricao: "Começar a partir de um template de segmento",
  },
]

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (valor: boolean) => void
}) {
  const router = useRouter()
  const { data: isPlatformOwner = false } = usePlatformOwner()
  const [busca, setBusca] = useState("")

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent) {
      if ((evento.metaKey || evento.ctrlKey) && evento.key.toLowerCase() === "k") {
        evento.preventDefault()
        onOpenChange(!open)
      }
    }
    window.addEventListener("keydown", aoTeclar)
    return () => window.removeEventListener("keydown", aoTeclar)
  }, [open, onOpenChange])

  useEffect(() => {
    if (!open) setBusca("")
  }, [open])

  const opcoes = useMemo(() => {
    const navegacao: Acao[] = itensVisiveis(isPlatformOwner).map((item) => ({
      href: item.href,
      rotulo: item.rotulo,
      descricao: item.descricao,
    }))
    const todas = [...ACOES_RAPIDAS, ...navegacao]
    const termo = busca.trim().toLowerCase()
    if (!termo) return todas.slice(0, 10)
    return todas.filter((item) =>
      `${item.rotulo} ${item.descricao}`.toLowerCase().includes(termo)
    )
  }, [busca, isPlatformOwner])

  function ir(href: string) {
    onOpenChange(false)
    router.push(href)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-0 p-0">
        <DialogTitle className="sr-only">Buscar e ações rápidas</DialogTitle>
        <DialogDescription className="sr-only">
          Digite para navegar entre telas ou executar uma ação rápida.
        </DialogDescription>
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            autoFocus
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && opcoes[0]) ir(opcoes[0].href)
            }}
            placeholder="Ir para uma tela ou ação rápida..."
            className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
          />
          <kbd className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-400">
            ESC
          </kbd>
        </div>
        <div className="max-h-[55vh] overflow-y-auto p-2">
          {opcoes.length === 0 && (
            <p className="p-4 text-center text-sm text-slate-500">
              Nenhum resultado para &ldquo;{busca}&rdquo;.
            </p>
          )}
          {opcoes.map((item, indice) => (
            <button
              key={`${item.href}-${indice}`}
              type="button"
              onClick={() => ir(item.href)}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition hover:bg-slate-100"
            >
              <Sparkles className="h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">{item.rotulo}</p>
                <p className="truncate text-xs text-slate-500">{item.descricao}</p>
              </div>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
