"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Bot, Send, Sparkles, UserRound, X } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { useEquipe } from "@/hooks/use-equipe"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent } from "@/components/ui/card"
import { formatDistanceToNow } from "date-fns"
import { ptBR } from "date-fns/locale"

interface MensagemOperador {
  id: string
  role: "user" | "assistant" | "system"
  content: string
  metadata: {
    tools_executed?: Array<{ name: string; ok: boolean; erro?: string }>
    pending_actions?: Array<{ id: string; tool: string; summary: string | null }>
    cancelled_actions?: number
    confirmed_actions?: number
  } | null
  created_at: string
}

interface PendenciaOperador {
  id: string
  lead_id: string | null
  tool_name: string
  summary: string | null
  expires_at: string
  created_at: string
}

const SUGESTOES = [
  "Mostre os leads em negociação",
  "Busque o lead pelo telefone e me diga a etapa dele",
  "Quais leads estão com a IA pausada?",
]

export function OperatorChat({
  leadIdInicial,
}: {
  leadIdInicial?: string | null
}) {
  const { workspaceId, usuario, podeEditar } = useEquipe()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const supabase = createClient()
  const [texto, setTexto] = useState("")
  const [leadIdContexto, setLeadIdContexto] = useState<string | null>(
    leadIdInicial ?? null
  )
  const fimRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setLeadIdContexto(leadIdInicial ?? null)
  }, [leadIdInicial])

  const { data, isLoading } = useQuery({
    queryKey: ["operator-chat", workspaceId, usuario?.id],
    queryFn: async () => {
      const resposta = await fetch("/api/agent/chat")
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) {
        throw new Error(corpo?.erro || "Falha ao carregar o chat.")
      }
      return {
        messages: (corpo?.messages ?? []) as MensagemOperador[],
        pendingActions: (corpo?.pendingActions ?? []) as PendenciaOperador[],
      }
    },
    enabled: !!workspaceId && !!usuario?.id,
  })

  const { data: leadContexto } = useQuery({
    queryKey: ["lead-contexto-copiloto", leadIdContexto],
    queryFn: async () => {
      if (!leadIdContexto) return null
      const { data: lead } = await supabase
        .from("leads")
        .select("id, name, company, phone, status, ai_mode")
        .eq("id", leadIdContexto)
        .eq("workspace_id", workspaceId)
        .maybeSingle()
      return lead ?? null
    },
    enabled: !!leadIdContexto && !!workspaceId,
  })

  const messages = data?.messages ?? []
  const pendingActions = data?.pendingActions ?? []

  useEffect(() => {
    fimRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages.length, pendingActions.length])

  const enviar = useMutation({
    mutationFn: async (mensagem: string) => {
      const resposta = await fetch("/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: mensagem,
          leadId: leadIdContexto,
        }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) {
        throw new Error(corpo?.erro || "Falha ao enviar mensagem.")
      }
      return corpo
    },
    onSuccess: () => {
      setTexto("")
      queryClient.invalidateQueries({
        queryKey: ["operator-chat", workspaceId, usuario?.id],
      })
      queryClient.invalidateQueries({ queryKey: ["leads"] })
      queryClient.invalidateQueries({ queryKey: ["lead"] })
      queryClient.invalidateQueries({ queryKey: ["lead-timeline"] })
      queryClient.invalidateQueries({ queryKey: ["conversas"] })
    },
    onError: (erro: unknown) => {
      toast({
        title: "Erro no copiloto",
        description:
          erro instanceof Error ? erro.message : "Tente novamente.",
        variant: "destructive",
      })
    },
  })

  function submeter(conteudo?: string) {
    const mensagem = (conteudo ?? texto).trim()
    if (!mensagem || enviar.isPending || !podeEditar) return
    enviar.mutate(mensagem)
  }

  return (
    <div className="mx-auto flex h-[calc(100vh-120px)] max-w-4xl flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Sparkles className="h-5 w-5 text-primary" />
            Copiloto IA
          </h1>
          <p className="text-xs text-slate-500">
            Converse em linguagem natural para consultar ou agir em qualquer
            lead do workspace. Ações de alto impacto pedem confirmação.
          </p>
        </div>
        {leadIdContexto && (
          <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs text-sky-900">
            <span>
              Contexto padrão:{" "}
              <strong>
                {leadContexto?.name ?? "carregando lead..."}
              </strong>
              {leadContexto?.status ? ` (${leadContexto.status})` : ""}
            </span>
            <button
              type="button"
              onClick={() => setLeadIdContexto(null)}
              title="Remover contexto padrão"
              className="rounded p-0.5 text-sky-700 hover:bg-sky-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <CardContent className="flex min-h-0 flex-1 flex-col gap-3 p-4">
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
            {isLoading && (
              <p className="py-8 text-center text-xs text-slate-500">
                Carregando histórico...
              </p>
            )}
            {!isLoading && messages.length === 0 && (
              <div className="space-y-3 py-8 text-center">
                <p className="text-sm text-slate-600">
                  Comece dizendo ao copiloto o que você precisa. Exemplos:
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {SUGESTOES.map((sugestao) => (
                    <button
                      key={sugestao}
                      type="button"
                      onClick={() => setTexto(sugestao)}
                      className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                    >
                      {sugestao}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((mensagem) => {
              const ehUsuario = mensagem.role === "user"
              const tools = mensagem.metadata?.tools_executed ?? []
              return (
                <div
                  key={mensagem.id}
                  className={`flex gap-2 ${ehUsuario ? "justify-end" : "justify-start"}`}
                >
                  {!ehUsuario && (
                    <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10">
                      <Bot className="h-4 w-4 text-primary" />
                    </div>
                  )}
                  <div
                    className={`max-w-[85%] rounded-xl px-3 py-2 text-sm shadow-sm ${
                      ehUsuario
                        ? "bg-primary text-primary-foreground"
                        : "border border-slate-200 bg-white text-slate-800"
                    }`}
                  >
                    <p className="whitespace-pre-line break-words">
                      {mensagem.content}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[10px] ${
                          ehUsuario ? "text-primary-foreground/70" : "text-slate-400"
                        }`}
                      >
                        {formatDistanceToNow(new Date(mensagem.created_at), {
                          addSuffix: true,
                          locale: ptBR,
                        })}
                      </span>
                      {tools.map((tool, indice) => (
                        <Badge
                          key={`${tool.name}-${indice}`}
                          variant="outline"
                          className={`px-1.5 py-0 text-[10px] ${
                            tool.ok
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-rose-200 bg-rose-50 text-rose-700"
                          }`}
                        >
                          {tool.name}: {tool.ok ? "ok" : "erro"}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  {ehUsuario && (
                    <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200">
                      <UserRound className="h-4 w-4 text-slate-600" />
                    </div>
                  )}
                </div>
              )
            })}

            {enviar.isPending && (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Bot className="h-4 w-4 animate-pulse text-primary" />
                Copiloto analisando...
              </div>
            )}

            {pendingActions.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold">
                  Aguardando confirmação do operador:
                </p>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  {pendingActions.map((item) => (
                    <li key={item.id}>
                      {item.summary || item.tool_name}
                    </li>
                  ))}
                </ul>
                <p className="mt-2">
                  Responda <strong>confirmo</strong> para executar ou{" "}
                  <strong>cancelar</strong> para descartar.
                </p>
              </div>
            )}
            <div ref={fimRef} />
          </div>

          {!podeEditar && (
            <p className="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
              Seu papel permite visualizar o histórico, mas não executar ações
              pelo copiloto.
            </p>
          )}

          <div className="flex items-end gap-2 border-t border-slate-100 pt-3">
            <Textarea
              value={texto}
              onChange={(evento) => setTexto(evento.target.value)}
              onKeyDown={(evento) => {
                if (evento.key === "Enter" && !evento.shiftKey) {
                  evento.preventDefault()
                  submeter()
                }
              }}
              placeholder={
                podeEditar
                  ? "Ex.: liste os leads em negociação, pause a IA do lead João..."
                  : "Sem permissão para executar ações"
              }
              disabled={!podeEditar || enviar.isPending}
              rows={2}
              maxLength={4000}
              className="min-h-[54px] resize-none"
            />
            <Button
              type="button"
              onClick={() => submeter()}
              disabled={!podeEditar || enviar.isPending || !texto.trim()}
              title="Enviar (Enter)"
            >
              <Send className="h-4 w-4" />
              Enviar
            </Button>
          </div>
        </CardContent>
      </Card>

      <p className="text-center text-[11px] text-slate-400">
        Histórico salvo por workspace e operador.{" "}
        <Link href="/dashboard" className="underline hover:text-slate-600">
          Voltar ao pipeline
        </Link>
      </p>
    </div>
  )
}
