"use client"

import { useEffect, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckCircle2, Copy, CreditCard, Loader2, XCircle } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { StatusLabel } from "@/components/ui/status-dot"

interface StatusAsaas {
  configurado: boolean
  origemChave: "database" | "env" | "none"
  apiKeyHint: string | null
  webhookConfigurado: boolean
  origemWebhookToken: "database" | "env" | "none"
  env: "sandbox" | "production"
  baseUrl: string
  webhookUrl: string
  teste: { ok: boolean; detalhe: string } | null
}

export function PlatformAsaasCard() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [env, setEnv] = useState<"sandbox" | "production">("production")
  const [baseUrl, setBaseUrl] = useState("")
  const [apiKey, setApiKey] = useState("")
  const [removerChave, setRemoverChave] = useState(false)
  const [webhookToken, setWebhookToken] = useState("")
  const [removerToken, setRemoverToken] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [teste, setTeste] = useState<{ ok: boolean; detalhe: string } | null>(null)
  const [hidratado, setHidratado] = useState(false)

  const { data } = useQuery({
    queryKey: ["platform-asaas"],
    queryFn: async () => {
      const resposta = await fetch("/api/platform/integrations/asaas", {
        cache: "no-store",
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao carregar integração.")
      return corpo as StatusAsaas
    },
    retry: false,
  })

  useEffect(() => {
    if (!data || hidratado) return
    setHidratado(true)
    setEnv(data.env)
    setBaseUrl(data.baseUrl)
  }, [data, hidratado])

  async function salvar() {
    setSalvando(true)
    setTeste(null)
    try {
      const resposta = await fetch("/api/platform/integrations/asaas", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          env,
          baseUrl,
          apiKey,
          removeApiKey: removerChave && !apiKey.trim(),
          webhookToken,
          removeWebhookToken: removerToken && !webhookToken.trim(),
        }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao salvar.")
      setApiKey("")
      setWebhookToken("")
      setRemoverChave(false)
      setRemoverToken(false)
      setTeste(corpo.teste ?? null)
      await queryClient.invalidateQueries({ queryKey: ["platform-asaas"] })
      toast({
        title: corpo.teste?.ok ? "Integração Asaas salva e conectada." : "Configuração salva.",
        description: corpo.teste?.detalhe,
        variant: corpo.teste && !corpo.teste.ok ? "destructive" : "default",
      })
    } catch (erro: any) {
      toast({
        title: "Erro ao salvar integração Asaas",
        description: erro.message,
        variant: "destructive",
      })
    } finally {
      setSalvando(false)
    }
  }

  async function testar() {
    setSalvando(true)
    try {
      const resposta = await fetch(
        "/api/platform/integrations/asaas?testar=1",
        { cache: "no-store" }
      )
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao testar.")
      setTeste(corpo.teste)
      toast({
        title: corpo.teste?.ok ? "Conexão com o Asaas válida" : "Falha na conexão",
        description: corpo.teste?.detalhe,
        variant: corpo.teste?.ok ? "default" : "destructive",
      })
    } catch (erro: any) {
      toast({ title: "Erro no teste", description: erro.message, variant: "destructive" })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-primary" />
          Integração Asaas
        </CardTitle>
        <StatusLabel tone={data?.configurado ? "success" : "warning"}>
          {data?.configurado ? "Configurada" : "Pendente"}
        </StatusLabel>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">
          Credenciais de cobrança do proprietário, guardadas criptografadas no
          banco. A ativação da cobrança de cada cliente continua na página do
          cliente, mas não precisa mais de variáveis de ambiente na Vercel.
        </p>

        {data && (
          <div className="grid gap-2 rounded-lg border border-border bg-secondary/40 p-3 text-xs sm:grid-cols-2">
            <div>
              <p className="text-muted-foreground">Chave de API</p>
              <p className="font-medium text-foreground">
                {data.configurado
                  ? `Configurada${data.apiKeyHint ? ` · final ${data.apiKeyHint}` : ""}`
                  : "Não configurada"}
                {data.origemChave === "env" && " (variável de ambiente)"}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Token do webhook</p>
              <p className="font-medium text-foreground">
                {data.webhookConfigurado ? "Configurado" : "Não configurado"}
                {data.origemWebhookToken === "env" && " (variável de ambiente)"}
              </p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-muted-foreground">URL do webhook (painel do Asaas)</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded border border-border bg-card px-2 py-1 text-[11px] text-foreground">
                  {data.webhookUrl}
                </code>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(data.webhookUrl)
                      toast({ title: "URL do webhook copiada." })
                    } catch {
                      toast({ title: "Não foi possível copiar.", variant: "destructive" })
                    }
                  }}
                >
                  <Copy className="mr-1 h-3 w-3" />
                  Copiar
                </Button>
              </div>
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs">Ambiente</Label>
            <select
              value={env}
              onChange={(e) => setEnv(e.target.value as "sandbox" | "production")}
              className="flex h-10 w-full rounded-lg border border-input bg-card px-3 text-sm"
            >
              <option value="production">Produção</option>
              <option value="sandbox">Sandbox (testes)</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">URL base (opcional)</Label>
            <Input
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://www.asaas.com/api/v3"
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs">Chave de API do Asaas</Label>
            <Input
              type="password"
              autoComplete="new-password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={
                data?.configurado
                  ? "Deixe em branco para manter a chave atual"
                  : "Cole a chave ($aact_...)"
              }
            />
            {data?.origemChave === "database" && (
              <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <input
                  type="checkbox"
                  checked={removerChave}
                  onChange={(e) => setRemoverChave(e.target.checked)}
                />
                Remover chave salva do banco
              </label>
            )}
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs">Token do webhook</Label>
            <Input
              type="password"
              autoComplete="new-password"
              value={webhookToken}
              onChange={(e) => setWebhookToken(e.target.value)}
              placeholder={
                data?.webhookConfigurado
                  ? "Deixe em branco para manter o token atual"
                  : "Token enviado no header asaas-access-token"
              }
            />
            {data?.origemWebhookToken === "database" && (
              <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <input
                  type="checkbox"
                  checked={removerToken}
                  onChange={(e) => setRemoverToken(e.target.checked)}
                />
                Remover token salvo do banco
              </label>
            )}
          </div>
        </div>

        {teste && (
          <p
            className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
              teste.ok
                ? "border-success/25 bg-success-soft text-success"
                : "border-destructive/25 bg-destructive/5 text-destructive"
            }`}
          >
            {teste.ok ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <span>{teste.detalhe}</span>
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={salvar} disabled={salvando}>
            {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar e testar conexão
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={testar}
            disabled={salvando || !data?.configurado}
          >
            Testar conexão
          </Button>
          <span className="text-[11px] text-muted-foreground">
            Variáveis ASAAS_* no ambiente continuam funcionando como fallback.
          </span>
        </div>
      </CardContent>
    </Card>
  )
}
