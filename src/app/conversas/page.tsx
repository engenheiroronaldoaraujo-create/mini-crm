"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { formatDistanceToNow } from "date-fns"
import { ptBR } from "date-fns/locale"
import {
  ArrowLeft,
  Bot,
  Copy,
  MessageSquarePlus,
  Search,
  Send,
  UserRound,
} from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { useEquipe } from "@/hooks/use-equipe"
import { useConversas, useMensagens } from "@/hooks/use-conversas"
import {
  CANAL_LABEL,
  STATUS_CONVERSA_LABEL,
  type CanalConversa,
  type Conversa,
  type StatusConversa,
} from "@/types/conversas"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useToast } from "@/hooks/use-toast"
import { formatBRL, formatPhone } from "@/lib/utils"

type FiltroResponsavel = "todos" | "meus" | "ia"

export default function ConversasPage() {
  const { toast } = useToast()
  const { workspaceId, usuario, podeEditar } = useEquipe()
  const { conversas, isLoading, criar, assumir, alterarStatus, reativarIA } = useConversas()
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null)
  const [busca, setBusca] = useState("")
  const [canalFiltro, setCanalFiltro] = useState<string>("todos")
  const [instanciaFiltro, setInstanciaFiltro] = useState<string>("todas")
  const [statusFiltro, setStatusFiltro] = useState<string>("todas")
  const [responsavelFiltro, setResponsavelFiltro] =
    useState<FiltroResponsavel>("todos")
  const [novaAberta, setNovaAberta] = useState(false)
  const [novaCanal, setNovaCanal] = useState<CanalConversa>("whatsapp")
  const [novaContato, setNovaContato] = useState("")
  const [novaLead, setNovaLead] = useState("nenhum")

  const { mensagens, enviar } = useMensagens(selecionadaId, workspaceId)
  const [texto, setTexto] = useState("")
  const mensagensRef = useRef<HTMLDivElement>(null)
  const pertoDoFimRef = useRef(true)
  const conversaAtualRef = useRef<string | null>(null)

  useEffect(() => {
    const elemento = mensagensRef.current
    if (!elemento) return
    if (conversaAtualRef.current !== selecionadaId) {
      conversaAtualRef.current = selecionadaId
      pertoDoFimRef.current = true
    }
    if (!pertoDoFimRef.current) return
    const frame = requestAnimationFrame(() => {
      elemento.scrollTop = elemento.scrollHeight
    })
    return () => cancelAnimationFrame(frame)
  }, [mensagens, selecionadaId])

  const supabase = createClient()
  const { data: instancias = [] } = useQuery({
    queryKey: ["whatsapp-instances-conversas", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("whatsapp_instances")
        .select("instancia, rotulo, ativo")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: true })
      if (error) throw error
      return (data || []) as {
        instancia: string
        rotulo: string | null
        ativo: boolean
      }[]
    },
    enabled: !!workspaceId,
  })
  const rotuloInstancia = (instancia: string | null | undefined) => {
    if (!instancia) return instancia ?? ""
    const encontrada = instancias.find((item) => item.instancia === instancia)
    return encontrada?.rotulo || instancia
  }
  const { data: leads = [] } = useQuery({
    queryKey: ["leads-opcoes-conversa", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leads")
        .select("id, name, company, phone")
        .eq("workspace_id", workspaceId)
        .order("name")
        .limit(500)
      if (error) throw error
      return (data || []) as { id: string; name: string; company: string; phone: string }[]
    },
    enabled: !!workspaceId,
  })

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    return conversas.filter((conversa) => {
      const nome = conversa.leads?.name ?? conversa.contato
      if (termo && !`${nome} ${conversa.contato} ${conversa.leads?.company ?? ""}`
        .toLowerCase()
        .includes(termo)) {
        return false
      }
      if (canalFiltro !== "todos" && conversa.canal !== canalFiltro) return false
      if (instanciaFiltro === "sem") {
        if (conversa.instancia) return false
      } else if (
        instanciaFiltro !== "todas" &&
        conversa.instancia !== instanciaFiltro
      ) {
        return false
      }
      if (statusFiltro !== "todas" && conversa.status !== statusFiltro) return false
      if (responsavelFiltro === "meus" && conversa.responsavel !== usuario?.id) return false
      if (responsavelFiltro === "ia" && conversa.responsavel !== "ai") return false
      return true
    })
  }, [
    conversas,
    busca,
    canalFiltro,
    instanciaFiltro,
    statusFiltro,
    responsavelFiltro,
    usuario?.id,
  ])

  const contatoExibicao = (conversa: Conversa) => {
    const lead = conversa.leads
    if (lead?.whatsapp_lid && lead.whatsapp_lid === conversa.contato) {
      const telefone = lead.phone?.replace(/\D/g, "") ?? ""
      return telefone.length >= 10
        ? formatPhone(telefone)
        : "Número não visível (WhatsApp)"
    }
    return conversa.contato
  }

  const nomeExibicao = (conversa: Conversa) =>
    conversa.leads?.name ??
    (conversa.contato.length >= 14 ? "Contato WhatsApp" : conversa.contato)

  const selecionada = conversas.find((conversa) => conversa.id === selecionadaId) ?? null
  const minhaConversa = selecionada?.responsavel === usuario?.id
  const daIa = selecionada?.responsavel === "ai"
  const modoIA = selecionada?.leads?.ai_mode ?? "active"
  const iaBloqueada = modoIA === "paused" || modoIA === "human_only"

  function abrirNova() {
    setNovaCanal("whatsapp")
    setNovaContato("")
    setNovaLead("nenhum")
    setNovaAberta(true)
  }

  function confirmarNova() {
    const lead = leads.find((item) => item.id === novaLead)
    const contato = novaContato.trim() || lead?.phone || ""
    if (!contato) {
      toast({ title: "Informe o contato", variant: "destructive" })
      return
    }
    criar.mutate(
      {
        leadId: novaLead === "nenhum" ? undefined : novaLead,
        canal: novaCanal,
        contato,
      },
      {
        onSuccess: (conversa) => {
          setSelecionadaId(conversa.id)
          setNovaAberta(false)
        },
        onError: (erro: any) =>
          toast({
            title: "Erro ao criar conversa",
            description: erro.message,
            variant: "destructive",
          }),
      }
    )
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)_300px]">
      {/* COLUNA 1 — lista */}
      <section
        className={`surface flex min-h-0 flex-col ${selecionada ? "hidden lg:flex" : "flex"}`}
      >
        <div className="space-y-3 border-b border-slate-100 p-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-sm font-bold text-slate-900">Conversas</h1>
            {podeEditar && (
              <Button size="sm" onClick={abrirNova}>
                <MessageSquarePlus className="mr-1 h-4 w-4" />
                Nova
              </Button>
            )}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={busca}
              onChange={(evento) => setBusca(evento.target.value)}
              placeholder="Buscar contato ou empresa"
              className="h-9 pl-8 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Select value={canalFiltro} onValueChange={setCanalFiltro}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Canal</SelectItem>
                <SelectItem value="whatsapp">WhatsApp</SelectItem>
                <SelectItem value="telefone">Telefone</SelectItem>
                <SelectItem value="manual">Manual</SelectItem>
              </SelectContent>
            </Select>
            <Select value={instanciaFiltro} onValueChange={setInstanciaFiltro}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Instância</SelectItem>
                {instancias.map((item) => (
                  <SelectItem key={item.instancia} value={item.instancia}>
                    {item.rotulo || item.instancia}
                  </SelectItem>
                ))}
                <SelectItem value="sem">Sem instância</SelectItem>
              </SelectContent>
            </Select>
            <Select value={statusFiltro} onValueChange={setStatusFiltro}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Status</SelectItem>
                <SelectItem value="aberta">Aberta</SelectItem>
                <SelectItem value="pendente">Pendente</SelectItem>
                <SelectItem value="encerrada">Encerrada</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={responsavelFiltro}
              onValueChange={(valor) => setResponsavelFiltro(valor as FiltroResponsavel)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                <SelectItem value="meus">Meus</SelectItem>
                <SelectItem value="ia">IA</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {isLoading && (
            <div className="space-y-2 p-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-16 animate-pulse rounded-lg bg-slate-100" />
              ))}
            </div>
          )}
          {!isLoading && filtradas.length === 0 && (
            <p className="p-6 text-center text-sm text-slate-500">
              Nenhuma conversa. Crie a primeira em “Nova”.
            </p>
          )}
          {filtradas.map((conversa) => {
            const nome = nomeExibicao(conversa)
            const ativa = conversa.id === selecionadaId
            const esperando = conversa.status === "pendente"
            return (
              <button
                key={conversa.id}
                type="button"
                onClick={() => setSelecionadaId(conversa.id)}
                className={`flex w-full flex-col gap-1 border-b border-slate-100 px-3 py-3 text-left transition ${
                  ativa ? "bg-primary/5" : "hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-semibold text-slate-900">
                    {nome}
                  </span>
                  <span className="ml-auto shrink-0 text-[10px] text-slate-400">
                    {formatDistanceToNow(new Date(conversa.updated_at), {
                      addSuffix: true,
                      locale: ptBR,
                    })}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                    {CANAL_LABEL[conversa.canal]}
                  </Badge>
                  {conversa.leads?.source?.includes("Ads") && (
                    <Badge className="px-1.5 py-0 text-[10px]">Anúncio</Badge>
                  )}
                  {conversa.leads?.ai_mode === "paused" && (
                    <Badge
                      variant="outline"
                      className="border-amber-200 bg-amber-50 px-1.5 py-0 text-[10px] text-amber-700"
                    >
                      IA pausada
                    </Badge>
                  )}
                  {conversa.leads?.ai_mode === "human_only" && (
                    <Badge
                      variant="outline"
                      className="border-violet-200 bg-violet-50 px-1.5 py-0 text-[10px] text-violet-700"
                    >
                      Humano
                    </Badge>
                  )}
                  <span className="truncate">{contatoExibicao(conversa)}</span>
                  {esperando && (
                    <span className="ml-auto shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
                      Aguardando
                    </span>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      </section>

      {/* COLUNA 2 — mensagens */}
      <section
        className={`surface flex min-h-0 flex-col ${selecionada ? "flex" : "hidden lg:flex"}`}
      >
        {!selecionada ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
            <Bot className="h-10 w-10 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">
              Selecione uma conversa
            </p>
            <p className="max-w-sm text-xs text-slate-500">
              Histórico de WhatsApp, telefone e atendimento manual em um só lugar.
            </p>
          </div>
        ) : (
          <>
            <header className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
              <Button
                variant="ghost"
                size="icon"
                className="lg:hidden"
                onClick={() => setSelecionadaId(null)}
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-900">
                  {nomeExibicao(selecionada)}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {contatoExibicao(selecionada)} · {CANAL_LABEL[selecionada.canal]}
                  {selecionada.instancia
                    ? ` · ${rotuloInstancia(selecionada.instancia)}`
                    : ""}
                </p>
              </div>
              {modoIA !== "active" && (
                <Badge
                  variant="outline"
                  className={
                    modoIA === "paused"
                      ? "border-amber-200 bg-amber-50 text-amber-700"
                      : "border-violet-200 bg-violet-50 text-violet-700"
                  }
                >
                  {modoIA === "paused" ? "IA pausada" : "Atendimento humano"}
                </Badge>
              )}
              <Select
                value={selecionada.status}
                disabled={!podeEditar}
                onValueChange={(valor) =>
                  alterarStatus.mutate({
                    id: selecionada.id,
                    status: valor as StatusConversa,
                  })
                }
              >
                <SelectTrigger className="h-8 w-[120px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="aberta">Aberta</SelectItem>
                  <SelectItem value="pendente">Pendente</SelectItem>
                  <SelectItem value="encerrada">Encerrada</SelectItem>
                </SelectContent>
              </Select>
              {podeEditar && (
                iaBloqueada && selecionada.lead_id ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={reativarIA.isPending}
                    onClick={() =>
                      reativarIA.mutate(
                        { leadId: selecionada.lead_id as string },
                        {
                          onSuccess: () =>
                            toast({
                              title: "IA reativada",
                              description:
                                "O controle da IA do lead voltou para Ativa.",
                            }),
                          onError: (erro: any) =>
                            toast({
                              title: "Erro ao reativar IA",
                              description:
                                erro?.message || "Tente novamente.",
                              variant: "destructive",
                            }),
                        }
                      )
                    }
                  >
                    <Bot className="mr-1 h-4 w-4" />
                    Reativar IA
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant={daIa ? "default" : "outline"}
                    onClick={() =>
                      assumir.mutate({
                        id: selecionada.id,
                        para: daIa ? "humano" : "ai",
                      })
                    }
                  >
                    {daIa ? (
                      <>
                        <UserRound className="mr-1 h-4 w-4" />
                        Assumir
                      </>
                    ) : (
                      <>
                        <Bot className="mr-1 h-4 w-4" />
                        Devolver à IA
                      </>
                    )}
                  </Button>
                )
              )}
            </header>

            <div
              ref={mensagensRef}
              onScroll={(evento) => {
                const elemento = evento.currentTarget
                pertoDoFimRef.current =
                  elemento.scrollHeight - elemento.scrollTop - elemento.clientHeight < 80
              }}
              className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50/60 p-4"
            >
              {mensagens.length === 0 && (
                <p className="py-10 text-center text-xs text-slate-500">
                  Nenhuma mensagem ainda. As próximas mensagens desta conversa
                  aparecerão aqui.
                </p>
              )}
              {mensagens.map((mensagem) => {
                const minha = mensagem.direcao === "saida"
                const dataMensagem = new Date(mensagem.created_at)
                const mesmoDia =
                  dataMensagem.toDateString() === new Date().toDateString()
                return (
                  <div
                    key={mensagem.id}
                    className={`flex ${minha ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm shadow-sm ${
                        minha
                          ? "rounded-br-md bg-primary text-white"
                          : "rounded-bl-md border border-slate-200 bg-white text-slate-800"
                      }`}
                    >
                      {mensagem.tipo === "audio" && (
                        <AudioPlayer messageId={mensagem.id} minha={minha} />
                      )}
                      <p className="whitespace-pre-line break-words">
                        {mensagem.conteudo ?? mensagem.transcricao ?? `[${mensagem.tipo}]`}
                      </p>
                      {mensagem.tipo === "audio" && mensagem.transcription_status === "transcrevendo" && (
                        <span className="mt-1 block text-[10px] italic opacity-70">
                          Transcrevendo áudio…
                        </span>
                      )}
                      {mensagem.tipo === "audio" && mensagem.transcription_status === "falhou" && (
                        <span className="mt-1 block text-[10px] italic text-amber-600">
                          Transcrição indisponível — conversa com a equipe.
                        </span>
                      )}
                      {mensagem.tipo === "audio" &&
                        (mensagem.transcricao || mensagem.conteudo) && (
                          <button
                            type="button"
                            className={`mt-1 inline-flex items-center gap-1 text-[10px] font-semibold ${minha ? "text-white/80 hover:text-white" : "text-slate-400 hover:text-slate-600"}`}
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(
                                  mensagem.transcricao || mensagem.conteudo || ""
                                )
                                toast({ title: "Transcrição copiada." })
                              } catch {
                                toast({ title: "Não foi possível copiar.", variant: "destructive" })
                              }
                            }}
                          >
                            <Copy className="h-3 w-3" /> Copiar transcrição
                          </button>
                        )}
                      <span
                        className={`mt-1 block text-right text-[10px] ${
                          minha ? "text-white/70" : "text-slate-400"
                        }`}
                      >
                        {!mesmoDia &&
                          `${dataMensagem.toLocaleDateString("pt-BR", {
                            day: "2-digit",
                            month: "2-digit",
                          })} `}
                        {dataMensagem.toLocaleTimeString("pt-BR", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        {minha && mensagem.delivery_status === "pending" && " · enviando"}
                        {minha && mensagem.delivery_status === "failed" && " · falhou"}
                        {minha && mensagem.delivery_status === "delivered" && " · entregue"}
                        {minha && mensagem.delivery_status === "read" && " · lida"}
                      </span>
                      {mensagem.delivery_status === "failed" && mensagem.delivery_error && (
                        <span className="mt-1 block max-w-xs text-[10px] text-red-200">
                          {mensagem.delivery_error}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>

            <form
              className="flex items-center gap-2 border-t border-slate-100 p-3"
              onSubmit={(evento) => {
                evento.preventDefault()
                if (!texto.trim()) return
                enviar.mutate(texto.trim(), {
                  onSuccess: () => setTexto(""),
                  onError: (erro: any) =>
                    toast({
                      title: "Erro ao enviar",
                      description: erro.message,
                      variant: "destructive",
                    }),
                })
              }}
            >
              <Input
                value={texto}
                onChange={(evento) => setTexto(evento.target.value)}
                placeholder={
                  selecionada.canal !== "whatsapp"
                    ? "Canal sem envio integrado"
                    : "Escreva uma mensagem..."
                }
                disabled={
                  !podeEditar ||
                  selecionada.status === "encerrada" ||
                  selecionada.canal !== "whatsapp"
                }
              />
              <Button
                type="submit"
                disabled={
                  !podeEditar ||
                  !texto.trim() ||
                  enviar.isPending ||
                  selecionada.canal !== "whatsapp" ||
                  selecionada.status === "encerrada"
                }
              >
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </>
        )}
      </section>

      {/* COLUNA 3 — contexto do lead */}
      <section className="surface hidden min-h-0 flex-col overflow-y-auto p-4 xl:flex">
        {!selecionada ? (
          <p className="text-xs text-slate-500">Selecione uma conversa.</p>
        ) : (
          <div className="space-y-4">
            <div>
              <p className="eyebrow">CONTEXTO</p>
              <h2 className="mt-1 text-base font-bold text-slate-900">
                {selecionada.leads?.name ?? selecionada.contato}
              </h2>
              <p className="text-xs text-slate-500">
                {selecionada.leads?.company ?? "Sem empresa"}
              </p>
            </div>

            <div className="space-y-2 text-sm">
              <Linha rotulo="Telefone" valor={selecionada.contato} />
              <Linha
                rotulo="Canal"
                valor={CANAL_LABEL[selecionada.canal]}
              />
              <Linha
                rotulo="Status"
                valor={STATUS_CONVERSA_LABEL[selecionada.status]}
              />
              <Linha
                rotulo="Responsável"
                valor={
                  selecionada.responsavel === "ai"
                    ? "Agente IA"
                    : selecionada.responsavel === usuario?.id
                      ? "Você"
                      : "Outro humano"
                }
              />
              {selecionada.leads && (
                <>
                  <Linha
                    rotulo="Valor"
                    valor={formatBRL(Number(selecionada.leads.value) || 0)}
                  />
                  <Linha rotulo="Etapa" valor={selecionada.leads.status} />
                  {selecionada.leads.source && (
                    <Linha rotulo="Origem" valor={selecionada.leads.source} />
                  )}
                  {selecionada.leads.campaign_name && (
                    <Linha rotulo="Campanha" valor={selecionada.leads.campaign_name} />
                  )}
                  {selecionada.leads.qualified != null && (
                    <Linha
                      rotulo="Qualificação"
                      valor={selecionada.leads.qualified ? "Qualificado" : "Em aberto"}
                    />
                  )}
                </>
              )}
            </div>

            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                Resumo inteligente
              </p>
              {selecionada.leads?.last_ai_summary ||
              selecionada.leads?.ai_summary ||
              (selecionada.leads?.qualification_data &&
                Object.keys(selecionada.leads.qualification_data).length > 0) ||
              (selecionada.leads?.ai_data &&
                Object.keys(selecionada.leads.ai_data).length > 0) ? (
                <>
                  <p className="mt-1 whitespace-pre-line text-xs text-slate-700">
                    {selecionada.leads?.last_ai_summary ||
                      selecionada.leads?.ai_summary}
                  </p>
                  {selecionada.leads?.ai_next_action && (
                    <p className="mt-2 rounded-md bg-white/70 px-2 py-1.5 text-xs font-medium text-emerald-900">
                      Próxima ação: {selecionada.leads.ai_next_action}
                    </p>
                  )}
                  {(() => {
                    const qualificacao =
                      selecionada.leads?.qualification_data &&
                      Object.keys(selecionada.leads.qualification_data).length > 0
                        ? selecionada.leads.qualification_data
                        : selecionada.leads?.ai_data
                    if (!qualificacao || Object.keys(qualificacao).length === 0) {
                      return null
                    }
                    return (
                      <dl className="mt-2 space-y-1 text-[11px]">
                        {Object.entries(qualificacao).map(([chave, valor]) => (
                          <div key={chave} className="flex gap-1">
                            <dt className="font-semibold capitalize text-slate-500">
                              {chave.replace(/_/g, " ")}:
                            </dt>
                            <dd className="min-w-0 break-words text-slate-700">
                              {typeof valor === "object"
                                ? JSON.stringify(valor)
                                : String(valor)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    )
                  })()}
                </>
              ) : (
                <p className="mt-1 text-xs text-slate-500">
                  O resumo aparece automaticamente após as primeiras trocas de
                  mensagens.
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      <Dialog open={novaAberta} onOpenChange={setNovaAberta}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nova conversa</DialogTitle>
            <DialogDescription>
              A conversa será vinculada ao número de WhatsApp do workspace.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Lead</Label>
              <Select
                value={novaLead}
                onValueChange={(valor) => {
                  setNovaLead(valor)
                  const lead = leads.find((item) => item.id === valor)
                  if (lead?.phone) setNovaContato(lead.phone)
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sem lead" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="nenhum">Sem lead</SelectItem>
                  {leads.map((lead) => (
                    <SelectItem key={lead.id} value={lead.id}>
                      {lead.name} {lead.company ? `· ${lead.company}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Canal</Label>
              <Select
                value={novaCanal}
                onValueChange={(valor) => setNovaCanal(valor as CanalConversa)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="whatsapp">WhatsApp</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Contato (telefone)</Label>
              <Input
                value={novaContato}
                onChange={(evento) => setNovaContato(evento.target.value)}
                placeholder="Ex.: 5551999999999"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNovaAberta(false)}>
              Cancelar
            </Button>
            <Button onClick={confirmarNova} disabled={criar.isPending}>
              Criar conversa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-1.5">
      <span className="text-xs text-slate-500">{rotulo}</span>
      <span className="text-right text-xs font-semibold text-slate-800">{valor}</span>
    </div>
  )
}


function AudioPlayer({ messageId, minha }: { messageId: string; minha: boolean }) {
  const [url, setUrl] = useState<string | null>(null)
  const [erro, setErro] = useState(false)

  useEffect(() => {
    let ativo = true
    fetch(`/api/whatsapp/audio?messageId=${encodeURIComponent(messageId)}`)
      .then(async (resposta) => {
        if (!resposta.ok) throw new Error("audio")
        const corpo = await resposta.json().catch(() => null)
        if (ativo && corpo?.url) setUrl(corpo.url)
        else if (ativo) setErro(true)
      })
      .catch(() => {
        if (ativo) setErro(true)
      })
    return () => {
      ativo = false
    }
  }, [messageId])

  if (erro) {
    return (
      <span className={`mb-1 block text-[10px] ${minha ? "text-white/70" : "text-slate-400"}`}>
        Áudio indisponível (expirado ou removido)
      </span>
    )
  }
  if (!url) {
    return (
      <span className={`mb-1 block text-[10px] ${minha ? "text-white/70" : "text-slate-400"}`}>
        Carregando áudio…
      </span>
    )
  }
  return (
    <audio controls preload="none" src={url} className="mb-1.5 h-8 w-52 max-w-full" />
  )
}
