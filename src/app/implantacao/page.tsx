"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Circle,
  KeyRound,
  MessageSquareText,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Trash2,
} from "lucide-react"
import Link from "next/link"
import { createClient } from "@/lib/supabase/client"
import { useEquipe } from "@/hooks/use-equipe"
import { useToast } from "@/hooks/use-toast"
import {
  TelephonyConfigCard,
  TransferTargetsCard,
} from "@/components/telephony/telephony-config-card"
import { PlanoCard } from "@/components/configuracoes/plano-card"
import { OnboardingCard } from "@/components/configuracoes/onboarding-card"
import { ConnectionsTestCard } from "@/components/configuracoes/connections-test-card"
import { usePlano } from "@/hooks/use-plano"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/ui/page-header"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { HelpTip } from "@/components/ui/help-tip"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface ConfigWorkspace {
  workspace_id: string
  monthly_ai_cost_usd: number
  monthly_voice_minutes: number
  monthly_messages: number
  timezone: string
  recording_retention_days: number
  disclosure_text: string
}

interface InstanciaWhatsApp {
  id: string
  workspace_id: string
  instancia: string
  rotulo: string | null
  modo: "controlled" | "official"
  ativo: boolean
  created_at: string
}

interface SaudeConfig {
  whatsapp: boolean
  webhookProtegido: boolean
  agenteIA: boolean
  keySource?: "database" | "env" | "none"
  voz: boolean
  modoWhatsapp: "controlled" | "official"
}

interface StatusIA {
  native: boolean
  configured: boolean
  keySource: "database" | "env" | "none"
  provider: string
  models: {
    default: string
    fast: string
    reasoning: string
  }
  automationEnabled: boolean
  platformOwner: boolean
}

const CONFIG_INICIAL: ConfigWorkspace = {
  workspace_id: "",
  monthly_ai_cost_usd: 25,
  monthly_voice_minutes: 60,
  monthly_messages: 500,
  timezone: "America/Sao_Paulo",
  recording_retention_days: 30,
  disclosure_text:
    "Você está falando com um assistente virtual. Esta conversa pode ser registrada para atendimento e qualidade.",
}

export default function ImplantacaoPage() {
  const { workspaceId, podeGerenciar } = useEquipe()
  const { data: planoData } = usePlano()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const supabase = createClient()

  const [config, setConfig] = useState<ConfigWorkspace>(CONFIG_INICIAL)
  const hidratadoPara = useRef<string | null>(null)
  const [instancia, setInstancia] = useState("")
  const [rotulo, setRotulo] = useState("")
  const [modo, setModo] = useState<"controlled" | "official">("controlled")
  const [mostrarAvancado, setMostrarAvancado] = useState(false)
  const [aba, setAba] = useState<"visao" | "canais" | "agentes" | "limites">("visao")

  const { data: iaStatus } = useQuery({
    queryKey: ["ia-status"],
    queryFn: async () => {
      const resposta = await fetch("/api/ai/status", { cache: "no-store" })
      if (!resposta.ok) return null
      return (await resposta.json()) as StatusIA
    },
    refetchInterval: 60000,
  })

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["implantacao", workspaceId],
    queryFn: async () => {
      const inicioDia = new Date()
      inicioDia.setHours(0, 0, 0, 0)
      const [
        settings,
        instances,
        messages,
        failed,
        pending,
        inbound,
        health,
      ] = await Promise.all([
        supabase
          .from("workspace_settings")
          .select("*")
          .eq("workspace_id", workspaceId)
          .maybeSingle(),
        supabase
          .from("whatsapp_instances")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: true }),
        supabase
          .from("conversation_messages")
          .select("created_at, direcao, delivery_status")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false })
          .limit(50),
        supabase
          .from("conversation_messages")
          .select("id", { count: "exact", head: true })
          .eq("workspace_id", workspaceId)
          .eq("delivery_status", "failed")
          .gte("created_at", inicioDia.toISOString()),
        supabase
          .from("conversations")
          .select("id", { count: "exact", head: true })
          .eq("workspace_id", workspaceId)
          .eq("status", "pendente"),
        supabase
          .from("conversation_messages")
          .select("created_at")
          .eq("workspace_id", workspaceId)
          .eq("direcao", "entrada")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        fetch("/api/health/config")
          .then(async (resposta) => {
            if (!resposta.ok) return null
            return (await resposta.json()) as SaudeConfig
          })
          .catch(() => null),
      ])

      const erro =
        settings.error ||
        instances.error ||
        messages.error ||
        failed.error ||
        pending.error ||
        inbound.error
      if (erro) throw erro

      const mensagens = messages.data ?? []
      return {
        settings: (settings.data as ConfigWorkspace | null) ?? null,
        instances: (instances.data ?? []) as InstanciaWhatsApp[],
        lastMessage: mensagens[0]?.created_at ?? null,
        lastInbound: inbound.data?.created_at ?? null,
        failedCount: failed.count ?? 0,
        pendingCount: pending.count ?? 0,
        health: health as SaudeConfig | null,
      }
    },
    enabled: !!workspaceId,
    refetchInterval: 30000,
  })

  useEffect(() => {
    if (!workspaceId || !data) return
    if (hidratadoPara.current === workspaceId) return
    hidratadoPara.current = workspaceId

    if (data.settings) {
      const settings = data.settings as ConfigWorkspace
      setConfig({
        ...settings,
        monthly_ai_cost_usd: Number(settings.monthly_ai_cost_usd),
        monthly_voice_minutes: Number(settings.monthly_voice_minutes),
        monthly_messages: Number(settings.monthly_messages),
        recording_retention_days: Number(settings.recording_retention_days),
      })
    } else {
      setConfig({ ...CONFIG_INICIAL, workspace_id: workspaceId })
    }
  }, [data, workspaceId])

  const salvarConfig = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("workspace_settings").upsert(
        {
          workspace_id: workspaceId,
          monthly_ai_cost_usd: Math.max(0, Number(config.monthly_ai_cost_usd) || 0),
          monthly_voice_minutes: Math.max(0, Number(config.monthly_voice_minutes) || 0),
          monthly_messages: Math.max(0, Number(config.monthly_messages) || 0),
          timezone: config.timezone.trim() || "America/Sao_Paulo",
          recording_retention_days: (() => {
            const desejado = Math.max(
              1,
              Number(config.recording_retention_days) || 30
            )
            const teto = planoData?.plano?.recording_retention_days ?? 0
            return teto > 0 ? Math.min(desejado, teto) : desejado
          })(),
          disclosure_text: config.disclosure_text.trim(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "workspace_id" }
      )
      if (error) throw error
    },
    onSuccess: () => {
      toast({ title: "Configuração e franquias salvas." })
      queryClient.invalidateQueries({ queryKey: ["implantacao"] })
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao salvar configuração",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  const adicionarInstancia = useMutation({
    mutationFn: async () => {
      if (!instancia.trim()) throw new Error("Informe o nome da instância.")
      const { error } = await supabase.from("whatsapp_instances").insert({
        workspace_id: workspaceId,
        instancia: instancia.trim(),
        rotulo: rotulo.trim() || null,
        modo,
        ativo: true,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setInstancia("")
      setRotulo("")
      setModo("controlled")
      toast({ title: "Instância vinculada ao workspace." })
      queryClient.invalidateQueries({ queryKey: ["implantacao"] })
      queryClient.invalidateQueries({ queryKey: ["onboarding-status"] })
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao vincular instância",
        description: erro.message || "Verifique se o nome já está em uso.",
        variant: "destructive",
      }),
  })

  const alternarInstancia = useMutation({
    mutationFn: async (item: InstanciaWhatsApp) => {
      const { error } = await supabase
        .from("whatsapp_instances")
        .update({ ativo: !item.ativo, updated_at: new Date().toISOString() })
        .eq("id", item.id)
        .eq("workspace_id", workspaceId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["implantacao"] })
      queryClient.invalidateQueries({ queryKey: ["onboarding-status"] })
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao atualizar instância",
        description: erro.message,
        variant: "destructive",
      }),
  })

  const removerInstancia = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("whatsapp_instances")
        .delete()
        .eq("id", id)
        .eq("workspace_id", workspaceId)
      if (error) throw error
    },
    onSuccess: () => {
      toast({ title: "Instância removida." })
      queryClient.invalidateQueries({ queryKey: ["implantacao"] })
      queryClient.invalidateQueries({ queryKey: ["onboarding-status"] })
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao remover instância",
        description: erro.message,
        variant: "destructive",
      }),
  })

  // Saúde operacional (infra/entrega). O progresso de configuração fica apenas no OnboardingCard.
  const checklist = useMemo(() => {
    if (!data) return []
    return [
      {
        ok: Boolean(data.health?.webhookProtegido),
        titulo: "Webhook protegido",
        detalhe: "WHATSAPP_WEBHOOK_SECRET configurado no servidor.",
        href: null,
      },
      {
        ok: Boolean(data.health?.whatsapp) && data.instances.some((item) => item.ativo),
        titulo: "WhatsApp conectado e mapeado",
        detalhe: "Credenciais presentes e instância ativa vinculada a este workspace.",
        href: "/configuracoes",
      },
      {
        ok: Boolean(data.health?.agenteIA),
        titulo: "IA nativa da plataforma",
        detalhe: data.health?.agenteIA
          ? `Chave via ${data.health.keySource === "database" ? "banco criptografado" : "variável de ambiente"}.`
          : "Aguardando chave do provedor no painel da plataforma.",
        href: null,
      },
      {
        ok: data.failedCount === 0,
        titulo: "Sem falhas de entrega hoje",
        detalhe:
          data.failedCount > 0
            ? `${data.failedCount} mensagem(ns) falharam hoje.`
            : "Nenhuma falha registrada nas mensagens de hoje.",
        href: "/conversas",
      },
    ]
  }, [data])

  if (isLoading) {
    return <div className="h-64 animate-pulse rounded-xl bg-slate-100" />
  }

  if (isError) {
    return (
      <Card className="border-rose-200 bg-rose-50/40">
        <CardContent className="space-y-3 p-6">
          <p className="font-semibold text-rose-900">
            Não foi possível carregar o diagnóstico de implantação.
          </p>
          <p className="text-sm text-rose-700">
            {error instanceof Error ? error.message : "Tente novamente."}
          </p>
          <Button variant="outline" onClick={() => refetch()}>
            Tentar novamente
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Configurações"
        description="Implantação, conexões, limites e privacidade do workspace."
        action={
          <Button
            variant="outline"
            onClick={() => queryClient.invalidateQueries({ queryKey: ["implantacao"] })}
          >
            <RefreshCw className="mr-2 h-4 w-4" />
            Atualizar
          </Button>
        }
      />

      <div className="flex flex-wrap gap-1 border-b border-border" role="tablist">
        {(
          [
            ["visao", "Visão geral"],
            ["canais", "Canais"],
            ["agentes", "Agentes e agenda"],
            ["limites", "Limites e privacidade"],
          ] as const
        ).map(([chave, rotulo]) => (
          <button
            key={chave}
            type="button"
            role="tab"
            aria-selected={aba === chave}
            onClick={() => setAba(chave)}
            className={`-mb-px border-b-2 px-4 py-2.5 text-[13px] font-medium transition-colors ${
              aba === chave
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {iaStatus?.platformOwner && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-secondary/60 px-4 py-3 text-sm text-foreground">
          <Settings2 className="h-4 w-4" />
          <span className="font-semibold">
            Você é proprietário da plataforma. A chave e os modelos globais de IA
            ficam em uma área exclusiva.
          </span>
          <Button asChild size="sm" variant="outline">
            <Link href="/plataforma">Abrir painel da plataforma</Link>
          </Button>
        </div>
      )}

      {aba === "visao" && (
        <>
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <Bot className="h-4 w-4 text-primary" />
            Inteligência Artificial nativa
            <Badge
              variant={iaStatus?.configured ? "default" : "destructive"}
              className="ml-auto text-[10px]"
            >
              {iaStatus?.configured ? "Ativa na plataforma" : "Aguardando plataforma"}
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-slate-600">
            A IA de texto, resumos e automações é fornecida e configurada pelo
            Fluana. Este workspace não recebe chave de API; aqui você ajusta
            apenas comportamento dos agentes, base de conhecimento, canais,
            horários e franquias.
          </p>
          <div className="grid gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="font-semibold text-slate-900">Atendimento</p>
              <p className="mt-1 break-all text-slate-500">
                {iaStatus?.models.default || "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="font-semibold text-slate-900">Resumos e classificação</p>
              <p className="mt-1 break-all text-slate-500">
                {iaStatus?.models.fast || "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="font-semibold text-slate-900">Automações</p>
              <p className="mt-1 break-all text-slate-500">
                {iaStatus?.automationEnabled
                  ? iaStatus.models.reasoning
                  : "Habilitadas pela plataforma sob demanda"}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href="/agentes">Configurar comportamento dos agentes</Link>
            </Button>
            {iaStatus?.platformOwner && (
              <Button asChild size="sm">
                <Link href="/plataforma">Configurar IA da plataforma</Link>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {data?.pendingCount ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
          <AlertTriangle className="h-4 w-4" />
          <span className="font-semibold">
            {data.pendingCount} conversa(s) aguardando atendimento humano.
          </span>
          <Button asChild size="sm" variant="outline">
            <Link href="/conversas">Abrir fila</Link>
          </Button>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-primary" />
              Saúde operacional
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            {checklist.map((item) => (
              <div
                key={item.titulo}
                className={`rounded-lg border p-3 ${
                  item.ok ? "border-emerald-200 bg-emerald-50/40" : "border-slate-200"
                }`}
              >
                <div className="flex items-start gap-2">
                  {item.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{item.titulo}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{item.detalhe}</p>
                    {item.href && !item.ok && (
                      <Link
                        href={item.href}
                        className="mt-1 inline-block text-xs font-semibold text-primary hover:underline"
                      >
                        Configurar
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              Ambiente
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <Diagnostico rotulo="WhatsApp (Evolution)" ok={Boolean(data?.health?.whatsapp)} />
            <Diagnostico rotulo="Webhook protegido" ok={Boolean(data?.health?.webhookProtegido)} />
            <Diagnostico rotulo="OpenRouter / IA" ok={Boolean(data?.health?.agenteIA)} />
            <Diagnostico rotulo="Serviço de voz" ok={Boolean(data?.health?.voz)} />
            <div className="rounded-lg bg-slate-50 p-3 text-slate-600">
              <p>
                Modo atual:{" "}
                <strong>
                  {data?.health?.modoWhatsapp === "official"
                    ? "Cloud API oficial"
                    : "piloto controlado"}
                </strong>
              </p>
              {data?.health?.modoWhatsapp !== "official" && (
                <p className="mt-1">
                  A conexão Evolution não deve ser apresentada como API oficial.
                  Use número dedicado, baixo volume e mantenha a migração para
                  Cloud API no plano.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 text-slate-600">
              <div className="rounded-lg border border-slate-200 p-2">
                <p className="font-semibold text-slate-900">Última mensagem</p>
                <p>
                  {data?.lastMessage
                    ? new Date(data.lastMessage).toLocaleString("pt-BR")
                    : "Nenhuma"}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-2">
                <p className="font-semibold text-slate-900">Último inbound</p>
                <p>
                  {data?.lastInbound
                    ? new Date(data.lastInbound).toLocaleString("pt-BR")
                    : "Nenhum"}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <ConnectionsTestCard />

      <OnboardingCard />
        </>
      )}

      {aba === "agentes" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-primary" />
              Agentes e agenda
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <p className="min-w-0 flex-1">
              Configure o comportamento, a base de conhecimento e o simulador dos
              agentes, além da disponibilidade para agendamento.
            </p>
            <Button asChild variant="outline" size="sm">
              <Link href="/agentes">Abrir agentes de IA</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/calendario">Abrir agenda</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {aba === "canais" && (
        <>
      <div className="grid gap-4 lg:grid-cols-2">
        <TelephonyConfigCard />
        <TransferTargetsCard />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquareText className="h-4 w-4 text-primary" />
            Instâncias de WhatsApp
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {(data?.instances ?? []).length === 0 && (
              <p className="text-xs text-slate-500">
                Nenhuma instância vinculada. Sem vínculo explícito o webhook não
                identifica o workspace com segurança.
              </p>
            )}
            {(data?.instances ?? []).map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {item.rotulo || item.instancia}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {item.instancia} ·{" "}
                    {item.modo === "official" ? "Cloud API oficial" : "piloto controlado"}
                  </p>
                </div>
                <Badge variant={item.ativo ? "default" : "secondary"}>
                  {item.ativo ? "Ativa" : "Inativa"}
                </Badge>
                {podeGerenciar && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => alternarInstancia.mutate(item)}
                      disabled={alternarInstancia.isPending}
                    >
                      {item.ativo ? "Pausar" : "Ativar"}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive"
                      onClick={() => removerInstancia.mutate(item.id)}
                      disabled={removerInstancia.isPending}
                      title="Remover instância"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </>
                )}
              </div>
            ))}

            {podeGerenciar && (
              <div className="space-y-3 rounded-lg border border-dashed border-slate-300 p-3">
                <p className="text-xs font-bold text-slate-600">Vincular instância</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Nome na Evolution *</Label>
                    <Input
                      value={instancia}
                      onChange={(evento) => setInstancia(evento.target.value)}
                      placeholder="ex.: cliente-acme"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Rótulo interno</Label>
                    <Input
                      value={rotulo}
                      onChange={(evento) => setRotulo(evento.target.value)}
                      placeholder="ex.: Comercial principal"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[190px] flex-1 space-y-1">
                    <Label className="text-xs">Modo de conexão</Label>
                    <Select
                      value={modo}
                      onValueChange={(valor) =>
                        setModo(valor as "controlled" | "official")
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="controlled">Piloto controlado (Evolution)</SelectItem>
                        <SelectItem value="official">Cloud API oficial</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    onClick={() => adicionarInstancia.mutate()}
                    disabled={adicionarInstancia.isPending || !instancia.trim()}
                  >
                    <Plus className="mr-1 h-4 w-4" />
                    Vincular
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
        </>
      )}

      {aba === "limites" && (
        <>
        <PlanoCard />
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings2 className="h-4 w-4 text-primary" />
              Privacidade e limites
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">
                  Aviso de IA e gravação{" "}
                  <HelpTip texto="Exibido ao contato antes do atendimento com IA e/ou gravação. Mantenha um texto claro e em português." />
                </Label>
                <Textarea
                  value={config.disclosure_text}
                  onChange={(evento) =>
                    setConfig({ ...config, disclosure_text: evento.target.value })
                  }
                  disabled={!podeGerenciar}
                  rows={3}
                />
              </div>
              {mostrarAvancado && (
                <>
                  <CampoNumero
                    rotulo="Franquia mensal de IA (US$)"
                    valor={config.monthly_ai_cost_usd}
                    onChange={(valor) => setConfig({ ...config, monthly_ai_cost_usd: valor })}
                    disabled={!podeGerenciar}
                    step="0.5"
                  />
                  <CampoNumero
                    rotulo="Franquia mensal de voz (min)"
                    valor={config.monthly_voice_minutes}
                    onChange={(valor) => setConfig({ ...config, monthly_voice_minutes: valor })}
                    disabled={!podeGerenciar}
                  />
                  <CampoNumero
                    rotulo="Franquia mensal de mensagens"
                    valor={config.monthly_messages}
                    onChange={(valor) => setConfig({ ...config, monthly_messages: valor })}
                    disabled={!podeGerenciar}
                  />
                  <CampoNumero
                    rotulo="Retenção de gravações e áudios (dias)"
                    valor={config.recording_retention_days}
                    onChange={(valor) =>
                      setConfig({ ...config, recording_retention_days: valor })
                    }
                    disabled={!podeGerenciar}
                  />
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-xs">Fuso horário</Label>
                    <Input
                      value={config.timezone}
                      onChange={(evento) =>
                        setConfig({ ...config, timezone: evento.target.value })
                      }
                      disabled={!podeGerenciar}
                      placeholder="America/Sao_Paulo"
                    />
                    <p className="text-[11px] text-slate-500">
                      Zero desativa o bloqueio daquela franquia. Limites de voz e IA
                      são aplicados no servidor.
                    </p>
                  </div>
                </>
              )}
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-0 text-xs text-slate-500"
              onClick={() => setMostrarAvancado((atual) => !atual)}
            >
              {mostrarAvancado ? "Ocultar" : "Mostrar"} franquias, retenção e fuso horário
            </Button>
            {podeGerenciar ? (
              <Button
                onClick={() => salvarConfig.mutate()}
                disabled={salvarConfig.isPending}
              >
                <Save className="mr-2 h-4 w-4" />
                {salvarConfig.isPending ? "Salvando..." : "Salvar configuração"}
              </Button>
            ) : (
              <p className="text-xs text-slate-500">
                Somente proprietário ou administrador pode alterar estas configurações.
              </p>
            )}
          </CardContent>
        </Card>
        </>
      )}
    </div>
  )
}

function Diagnostico({ rotulo, ok }: { rotulo: string; ok: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-slate-600">{rotulo}</span>
      <Badge variant={ok ? "default" : "destructive"} className="text-[10px]">
        {ok ? "Configurado" : "Pendente"}
      </Badge>
    </div>
  )
}

function CampoNumero({
  rotulo,
  valor,
  onChange,
  disabled,
  step = "1",
}: {
  rotulo: string
  valor: number
  onChange: (valor: number) => void
  disabled?: boolean
  step?: string
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{rotulo}</Label>
      <Input
        type="number"
        min={0}
        step={step}
        value={valor}
        onChange={(evento) => onChange(Number(evento.target.value))}
        disabled={disabled}
      />
    </div>
  )
}
