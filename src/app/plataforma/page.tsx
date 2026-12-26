"use client"

import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  Bot,
  Building2,
  CheckCircle2,
  KeyRound,
  LockKeyhole,
  RefreshCw,
  Save,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { PlatformSubscriptions } from "@/components/configuracoes/platform-subscriptions"
import { PlatformAsaasCard } from "@/components/configuracoes/platform-asaas-card"
import { PlatformAdminsPanel } from "@/components/configuracoes/platform-admins-panel"
import { PlatformWhatsappWebhookCard } from "@/components/configuracoes/platform-whatsapp-webhook-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { formatUSD } from "@/lib/utils"

interface PlatformSettingsData {
  settings: {
    provider: string
    baseUrl: string
    modelDefault: string
    modelFast: string
    modelReasoning: string
    apiKeyConfigured: boolean
    apiKeyHint: string | null
    keySource: "database" | "env" | "none"
    globalMonthlyLimitUsd: number
    automationEnabled: boolean
    transcriptionProvider: string
    transcriptionModel: string
    transcriptionCostPerMinUsd: number
    ttsProvider: string
    ttsModel: string
    ttsCostPerMinUsd: number
    voiceCatalog: Array<{ id: string; rotulo: string; provider_voice: string }>
    updatedAt: string | null
  }
  usage: {
    textCostMonthUsd: number
    audio: {
      minutosTranscritos: number
      custoTranscricaoUsd: number
      minutosSintetizados: number
      custoSinteseUsd: number
    }
  }
  workspaces: WorkspaceQuota[]
  audit: Array<{
    id: string
    ator: string | null
    acao: string
    detalhe: Record<string, unknown>
    created_at: string
  }>
}

interface WorkspaceQuota {
  id: string
  nome: string
  createdAt: string
  monthlyAiCostUsd: number
  monthlyVoiceMinutes: number
  monthlyMessages: number
  recordingRetentionDays: number
  timezone: string
  spentTextUsd: number
  spentVoiceMinutes: number
  spentTotalUsd: number
  transcribedMinutes: number
  transcriptionCostUsd: number
  synthesizedMinutes: number
  synthesisCostUsd: number
}

interface FormPlataforma {
  provider: string
  baseUrl: string
  modelDefault: string
  modelFast: string
  modelReasoning: string
  globalMonthlyLimitUsd: number
  automationEnabled: boolean
  transcriptionProvider: string
  transcriptionModel: string
  transcriptionCostPerMinUsd: number
  ttsProvider: string
  ttsModel: string
  ttsCostPerMinUsd: number
}

const FORM_INICIAL: FormPlataforma = {
  provider: "openrouter",
  baseUrl: "https://openrouter.ai/api/v1",
  modelDefault: "google/gemini-2.0-flash",
  modelFast: "google/gemini-2.0-flash",
  modelReasoning: "google/gemini-2.0-flash",
  globalMonthlyLimitUsd: 0,
  automationEnabled: false,
  transcriptionProvider: "openrouter",
  transcriptionModel: "",
  transcriptionCostPerMinUsd: 0.006,
  ttsProvider: "openrouter",
  ttsModel: "",
  ttsCostPerMinUsd: 0.015,
}

export default function PlataformaPage() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [aba, setAba] = useState<
    "clientes" | "integracoes" | "administradores" | "auditoria"
  >("clientes")

  useEffect(() => {
    const alvo = new URLSearchParams(window.location.search).get("aba")
    if (
      alvo === "integracoes" ||
      alvo === "administradores" ||
      alvo === "auditoria" ||
      alvo === "clientes"
    ) {
      setAba(alvo)
    }
  }, [])
  const [form, setForm] = useState<FormPlataforma>(FORM_INICIAL)
  const [apiKey, setApiKey] = useState("")
  const [removerChave, setRemoverChave] = useState(false)

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["platform-settings"],
    queryFn: async () => {
      const resposta = await fetch("/api/platform/settings", { cache: "no-store" })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) {
        throw new Error(corpo?.erro || "Falha ao carregar configurações da plataforma.")
      }
      return corpo as PlatformSettingsData
    },
    retry: false,
  })

  useEffect(() => {
    if (!data?.settings) return
    setForm({
      provider: data.settings.provider,
      baseUrl: data.settings.baseUrl,
      modelDefault: data.settings.modelDefault,
      modelFast: data.settings.modelFast,
      modelReasoning: data.settings.modelReasoning,
      globalMonthlyLimitUsd: Number(data.settings.globalMonthlyLimitUsd || 0),
      automationEnabled: data.settings.automationEnabled,
      transcriptionProvider: data.settings.transcriptionProvider || "openrouter",
      transcriptionModel: data.settings.transcriptionModel || "",
      transcriptionCostPerMinUsd: Number(data.settings.transcriptionCostPerMinUsd ?? 0.006),
      ttsProvider: data.settings.ttsProvider || "openrouter",
      ttsModel: data.settings.ttsModel || "",
      ttsCostPerMinUsd: Number(data.settings.ttsCostPerMinUsd ?? 0.015),
    })
  }, [data?.settings?.updatedAt, data])

  const salvar = useMutation({
    mutationFn: async () => {
      const resposta = await fetch("/api/platform/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          apiKey,
          removeApiKey: removerChave && !apiKey.trim(),
        }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao salvar.")
    },
    onSuccess: async () => {
      setApiKey("")
      setRemoverChave(false)
      toast({ title: "Configuração de IA da plataforma salva." })
      await queryClient.invalidateQueries({ queryKey: ["platform-settings"] })
      void refetch()
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao salvar configuração",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  const resumoChave = useMemo(() => {
    if (!data?.settings.apiKeyConfigured) return "Não configurada"
    if (data.settings.keySource === "database") {
      return `Criptografada no banco${data.settings.apiKeyHint ? ` · final ${data.settings.apiKeyHint}` : ""}`
    }
    if (data.settings.keySource === "env") return "Variável de ambiente da plataforma"
    return "Configurada"
  }, [data?.settings])

  if (isLoading) {
    return <div className="h-64 animate-pulse rounded-xl bg-slate-100" />
  }

  if (isError || !data) {
    return (
      <Card className="border-rose-200 bg-rose-50/40">
        <CardContent className="space-y-3 p-6">
          <p className="font-semibold text-rose-900">
            Configurações da plataforma indisponíveis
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

  const percentualTeto =
    data.settings.globalMonthlyLimitUsd > 0
      ? Math.min(
          100,
          (data.usage.textCostMonthUsd / data.settings.globalMonthlyLimitUsd) * 100
        )
      : 0

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">PROPRIETÁRIO DA PLATAFORMA</p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Configurações da plataforma
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            IA nativa, credenciais globais, automações e franquias dos workspaces.
          </p>
        </div>
        <Button variant="outline" onClick={() => refetch()}>
          <RefreshCw className="mr-2 h-4 w-4" />
          Atualizar
        </Button>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-900">
        <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Esta área é exclusiva do proprietário da plataforma. Clientes configuram apenas comportamento dos agentes, canais e
          franquias; eles nunca recebem a chave de API da IA.
        </p>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Áreas da plataforma">
        {([
          ["clientes", "Clientes e assinaturas"],
          ["integracoes", "Integrações"],
          ["administradores", "Administradores"],
          ["auditoria", "Auditoria"],
        ] as const).map(([chave, rotulo]) => (
          <button
            key={chave}
            type="button"
            role="tab"
            aria-selected={aba === chave}
            onClick={() => setAba(chave)}
            className={`rounded-full px-4 py-2 text-sm font-bold transition-colors ${
              aba === chave
                ? "bg-primary text-primary-foreground hover:bg-primary/90"
                : "border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {aba === "clientes" && (
        <>
      <div>
        <h2 className="font-display text-xl font-semibold tracking-tight text-slate-900">
          Clientes e assinaturas
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Cadastro de clientes, escolha do plano e cobrança da assinatura.
        </p>
      </div>

      <PlatformSubscriptions />


        </>
      )}

      {aba === "integracoes" && (
        <>
      <div>
        <h2 className="font-display text-xl font-semibold tracking-tight text-slate-900">
          Integrações da plataforma
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Provedores, modelos e cobrança usados pela Fluana. O cliente nunca vê
          nem configura isto.
        </p>
      </div>

      <PlatformWhatsappWebhookCard />
      <PlatformAsaasCard />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Resumo
          titulo="Provedor"
          valor={data.settings.provider}
          detalhe={data.settings.baseUrl}
          icone={Bot}
        />
        <Resumo
          titulo="Chave de IA"
          valor={data.settings.apiKeyConfigured ? "Configurada" : "Pendente"}
          detalhe={resumoChave}
          icone={KeyRound}
          ok={data.settings.apiKeyConfigured}
        />
        <Resumo
          titulo="Consumo de texto no mês"
          valor={formatUSD(data.usage.textCostMonthUsd)}
          detalhe={
            data.settings.globalMonthlyLimitUsd > 0
              ? `Teto: ${formatUSD(data.settings.globalMonthlyLimitUsd)}`
              : "Sem teto global"
          }
          icone={ShieldCheck}
        />
        <Resumo
          titulo="Clientes"
          valor={String(data.workspaces.length)}
          detalhe={`${data.workspaces.filter((item) => item.spentTextUsd > 0).length} com uso de IA no mês`}
          icone={Building2}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-primary" />
              Motor nativo de IA
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Provedor</Label>
                <select
                  value={form.provider}
                  onChange={(evento) =>
                    setForm({ ...form, provider: evento.target.value })
                  }
                  className="flex h-10 w-full rounded-lg border border-input bg-white px-3 text-sm"
                >
                  <option value="openrouter">OpenRouter</option>
                  <option value="openai">OpenAI compatível</option>
                  <option value="custom">Outro compatível</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>URL base da API</Label>
                <Input
                  value={form.baseUrl}
                  onChange={(evento) =>
                    setForm({ ...form, baseUrl: evento.target.value })
                  }
                  placeholder="https://openrouter.ai/api/v1"
                />
                <p className="text-[11px] text-slate-500">
                  Deve aceitar `POST /chat/completions` com Bearer Token.
                </p>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Chave de API da plataforma</Label>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={apiKey}
                  onChange={(evento) => setApiKey(evento.target.value)}
                  placeholder={
                    data.settings.apiKeyConfigured
                      ? "Deixe em branco para manter a chave atual"
                      : "Cole a chave do provedor"
                  }
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>Status: {resumoChave}</span>
                  {data.settings.apiKeyConfigured && (
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={removerChave}
                        onChange={(evento) => setRemoverChave(evento.target.checked)}
                      />
                      Remover chave do banco
                    </label>
                  )}
                </div>
                {data.settings.keySource === "env" && removerChave && (
                  <p className="text-[11px] text-amber-700">
                    Existe uma chave de ambiente configurada. Remover do banco não
                    desativa essa variável.
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label>Modelo padrão (atendimento)</Label>
                <Input
                  value={form.modelDefault}
                  onChange={(evento) =>
                    setForm({ ...form, modelDefault: evento.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Modelo rápido (resumos/classificação)</Label>
                <Input
                  value={form.modelFast}
                  onChange={(evento) =>
                    setForm({ ...form, modelFast: evento.target.value })
                  }
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Modelo de raciocínio (automações)</Label>
                <Input
                  value={form.modelReasoning}
                  onChange={(evento) =>
                    setForm({ ...form, modelReasoning: evento.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Teto mensal global de IA (US$)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.5"
                  value={form.globalMonthlyLimitUsd}
                  onChange={(evento) =>
                    setForm({
                      ...form,
                      globalMonthlyLimitUsd: Number(evento.target.value),
                    })
                  }
                />
                <p className="text-[11px] text-slate-500">
                  Zero desativa o teto global. Quando atingido, a IA volta a
                  responder só em texto (sem transcrição/síntese) e o dono é
                  avisado — o atendimento não para.
                </p>
              </div>
              <div className="flex items-end">
                <label className="flex w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm">
                  <input
                    type="checkbox"
                    checked={form.automationEnabled}
                    onChange={(evento) =>
                      setForm({
                        ...form,
                        automationEnabled: evento.target.checked,
                      })
                    }
                  />
                  Habilitar automações com IA
                </label>
              </div>
            </div>

            <div className="space-y-3 border-t border-slate-100 pt-4">
              <p className="text-sm font-bold text-slate-900">
                Áudio no WhatsApp (transcrição e síntese nativas)
              </p>
              <p className="text-[11px] text-slate-500">
                Invisível para o cliente: ele só vê a franquia de conversas.
                Custo por minuto é a estimativa interna somada ao teto global.
                Provedor <b>gemini</b> usa a API do Google; os demais usam o
                endpoint compatível da plataforma. Informe o ID de modelo hoje
                disponível no seu provedor (não há modelo fixo no sistema). Por
                padrão a Fluana responde em texto; áudio de saída é opcional por
                agente e OpenRouter não oferece endpoint <code>/audio/speech</code>.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Provedor de transcrição</Label>
                  <select
                    value={form.transcriptionProvider}
                    onChange={(e) => setForm({ ...form, transcriptionProvider: e.target.value })}
                    className="flex h-10 w-full rounded-lg border border-input bg-white px-3 text-sm"
                  >
                    <option value="openrouter">OpenRouter</option>
                    <option value="openai">OpenAI compatível</option>
                    <option value="gemini">Google Gemini</option>
                    <option value="custom">Outro compatível</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label>Modelo de transcrição</Label>
                  <Input
                    value={form.transcriptionModel}
                    onChange={(e) => setForm({ ...form, transcriptionModel: e.target.value })}
                    placeholder="ID do modelo de transcrição disponível no provedor"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Custo estimado transcrição (US$/min)</Label>
                  <Input
                    type="number" min="0" step="0.001"
                    value={form.transcriptionCostPerMinUsd}
                    onChange={(e) => setForm({ ...form, transcriptionCostPerMinUsd: Number(e.target.value) })}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Provedor de síntese (voz)</Label>
                  <select
                    value={form.ttsProvider}
                    onChange={(e) => setForm({ ...form, ttsProvider: e.target.value })}
                    className="flex h-10 w-full rounded-lg border border-input bg-white px-3 text-sm"
                  >
                    <option value="openrouter">OpenRouter</option>
                    <option value="openai">OpenAI compatível</option>
                    <option value="gemini">Google Gemini</option>
                    <option value="custom">Outro compatível</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label>Modelo de síntese</Label>
                  <Input
                    value={form.ttsModel}
                    onChange={(e) => setForm({ ...form, ttsModel: e.target.value })}
                    placeholder="ID do modelo de síntese disponível no provedor"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Custo estimado síntese (US$/min)</Label>
                  <Input
                    type="number" min="0" step="0.001"
                    value={form.ttsCostPerMinUsd}
                    onChange={(e) => setForm({ ...form, ttsCostPerMinUsd: Number(e.target.value) })}
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Catálogo de vozes atual: {(data.settings.voiceCatalog ?? []).map((v) => v.rotulo).join(", ") || "padrão"}.
                Voz é sintética padrão da plataforma — clonagem só com autorização registrada do titular.
              </p>
              <div className="grid gap-2 text-xs text-slate-600 sm:grid-cols-2">
                <p>Transcrito no mês: <b>{data.usage.audio.minutosTranscritos.toFixed(1)} min</b> · {formatUSD(data.usage.audio.custoTranscricaoUsd)}</p>
                <p>Sintetizado no mês: <b>{data.usage.audio.minutosSintetizados.toFixed(1)} min</b> · {formatUSD(data.usage.audio.custoSinteseUsd)}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
              <Button
                onClick={() => salvar.mutate()}
                disabled={salvar.isPending}
              >
                <Save className="mr-2 h-4 w-4" />
                {salvar.isPending ? "Salvando..." : "Salvar configuração"}
              </Button>
              <a
                href="/configuracoes"
                className="text-xs font-semibold text-primary hover:underline"
              >
                Ver visão do cliente
              </a>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Consumo global de texto</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-end justify-between">
                <p className="text-2xl font-extrabold tracking-tight text-slate-900">
                  {formatUSD(data.usage.textCostMonthUsd)}
                </p>
                <Badge variant={data.settings.globalMonthlyLimitUsd > 0 ? "secondary" : "outline"}>
                  {data.settings.globalMonthlyLimitUsd > 0
                    ? `${percentualTeto.toFixed(1)}% do teto`
                    : "Sem teto"}
                </Badge>
              </div>
              <div className="h-2 rounded-full bg-slate-100">
                <div
                  className={`h-2 rounded-full ${
                    percentualTeto >= 90
                      ? "bg-rose-500"
                      : percentualTeto >= 70
                        ? "bg-amber-500"
                        : "bg-primary"
                  }`}
                  style={{ width: `${percentualTeto}%` }}
                />
              </div>
              <p className="text-xs text-slate-500">
                Soma dos recursos `whatsapp_resposta_ia` e `resumo_conversa_ia`
                no mês corrente. Áudio: {data.usage.audio.minutosTranscritos.toFixed(1)} min
                transcritos + {data.usage.audio.minutosSintetizados.toFixed(1)} min
                sintetizados ({formatUSD(data.usage.audio.custoTranscricaoUsd + data.usage.audio.custoSinteseUsd)}),
                somados ao teto global. Custo por cliente aparece abaixo.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                Segurança da chave
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-slate-600">
              <p>
                A chave é criptografada com AES-256-GCM antes de ser gravada e
                nunca retorna ao navegador.
              </p>
              <p>
                A criptografia usa `SETTINGS_ENCRYPTION_KEY` quando definida; na
                ausência dela, usa derivação da chave service_role do servidor.
              </p>
              <p>
                O cliente só enxerga o provedor, os modelos e o
                status configurado.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

        </>
      )}

      {aba === "administradores" && <PlatformAdminsPanel />}

      {aba === "auditoria" && (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Auditoria da plataforma</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.audit.length === 0 && (
            <p className="text-sm text-slate-500">Nenhuma alteração registrada.</p>
          )}
          {data.audit.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs"
            >
              <Badge variant="outline" className="text-[10px]">
                {item.acao}
              </Badge>
              <span className="text-slate-500">
                {new Date(item.created_at).toLocaleString("pt-BR")}
              </span>
              <span className="min-w-0 flex-1 truncate text-slate-400">
                {JSON.stringify(item.detalhe)}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>
      )}
    </div>
  )
}

function Resumo({
  titulo,
  valor,
  detalhe,
  icone: Icone,
  ok,
}: {
  titulo: string
  valor: string
  detalhe: string
  icone: typeof Bot
  ok?: boolean
}) {
  return (
    <div className="surface flex items-start gap-3 p-4">
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
          ok === false ? "bg-amber-50 text-amber-600" : "bg-primary/10 text-primary"
        }`}
      >
        {ok === true ? (
          <CheckCircle2 className="h-[18px] w-[18px]" />
        ) : (
          <Icone className="h-[18px] w-[18px]" />
        )}
      </div>
      <div className="min-w-0">
        <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {titulo}
        </p>
        <p className="mt-1 truncate text-lg font-extrabold tracking-tight text-slate-900">
          {valor}
        </p>
        <p className="mt-0.5 truncate text-[11px] text-slate-500" title={detalhe}>
          {detalhe}
        </p>
      </div>
    </div>
  )
}
