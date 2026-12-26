"use client"

import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangle, Building2, Copy, Eye, EyeOff, RefreshCw, Save } from "lucide-react"
import { HelpTip } from "@/components/ui/help-tip"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { formatBRL } from "@/lib/utils"

interface Plano {
  slug: string
  nome: string
  monthly_price_brl: number
  implantation_amount_brl: number
  users_limit: number
  workspaces_limit: number
  funnels_limit: number
  whatsapp_numbers_limit: number
  active_agents_limit: number
  ai_conversations_month: number
  supports_voice: boolean
  supports_dialer: boolean
  supports_transfer: boolean
  supports_roi: boolean
  supports_full_audit: boolean
  recording_retention_days: number
  active: boolean
}

interface Assinatura {
  workspace_id: string
  plan_slug: string
  cycle: string
  annual_benefit: string
  status: string
  current_period_end: string
  loyalty_until: string | null
  extras: Record<string, unknown>
  implantation_amount_brl: number
  implantation_status: string
  implantation_waived_reason: string | null
  asaas_customer_id: string | null
  asaas_subscription_id: string | null
  aiConversationsUsed: number
}

interface WorkspaceItem {
  id: string
  nome: string
  ownerEmail?: string | null
  subscription: Assinatura | null
}

interface AlertaOnboarding {
  workspace_id: string
  workspace: string
  started_at: string
  company_segment: string | null
  assisted: boolean
}

interface DadosPlataforma {
  plans: Plano[]
  workspaces: WorkspaceItem[]
  onboardingAlerts: AlertaOnboarding[]
}

const STATUS_OPCOES = ["trial", "piloto", "ativa", "inadimplente", "cancelada", "suspensa"]
const STATUS_ROTULO: Record<string, string> = {
  trial: "Teste inicial",
  piloto: "Piloto",
  ativa: "Ativa",
  inadimplente: "Inadimplente",
  cancelada: "Cancelada",
  suspensa: "Suspensa",
}
const EXTRAS_CAMPOS = [
  "pacote_conversas",
  "whatsapp_adicional",
  "usuario_adicional",
  "agente_adicional",
  "workspace_adicional",
] as const

export function PlatformSubscriptions() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const { data } = useQuery({
    queryKey: ["platform-settings"],
    queryFn: async () => {
      const resposta = await fetch("/api/platform/settings", { cache: "no-store" })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao carregar assinaturas.")
      return corpo as DadosPlataforma
    },
  })

  const invalidar = () => queryClient.invalidateQueries({ queryKey: ["platform-settings"] })

  if (!data) return null

  return (
    <div className="space-y-4">
      {data.onboardingAlerts.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/60">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-amber-900">
              <AlertTriangle className="h-4 w-4" />
              Onboarding travado há mais de 48h
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.onboardingAlerts.map((alerta) => (
              <div key={alerta.workspace_id} className="flex flex-wrap items-center gap-2 text-sm text-amber-900">
                <span className="font-bold">{alerta.workspace}</span>
                <span>
                  desde {new Date(alerta.started_at).toLocaleString("pt-BR")}
                </span>
                {alerta.company_segment && <span>· {alerta.company_segment}</span>}
                <Badge variant="outline" className="text-[10px]">
                  {alerta.assisted ? "assistida" : "guiada"}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <NovaEmpresaForm planos={data.plans} onSaved={invalidar} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" />
            Clientes cadastrados
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {data.workspaces.map((workspace) => (
            <AssinaturaRow
              key={workspace.id}
              workspace={workspace}
              planos={data.plans}
              onSaved={invalidar}
            />
          ))}
          {data.workspaces.length === 0 && (
            <p className="text-sm text-slate-500">Nenhum cliente cadastrado ainda. Quando você cadastrar um cliente acima, ele aparece aqui.</p>
          )}
        </CardContent>
      </Card>

    </div>
  )
}


function gerarSenhaTemporaria() {
  const alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#"
  let senha = ""
  for (let k = 0; k < 12; k++) {
    senha += alfabeto[Math.floor(Math.random() * alfabeto.length)]
  }
  return senha
}

function NovaEmpresaForm({
  planos,
  onSaved,
}: {
  planos: Plano[]
  onSaved: () => void
}) {
  const { toast } = useToast()
  const [nome, setNome] = useState("")
  const [email, setEmail] = useState("")
  const [senha, setSenha] = useState(gerarSenhaTemporaria)
  const [mostrarSenha, setMostrarSenha] = useState(false)
  const [planSlug, setPlanSlug] = useState("essencial")

  const cadastrar = useMutation({
    mutationFn: async () => {
      const resposta = await fetch("/api/platform/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nomeEmpresa: nome,
          emailResponsavel: email,
          senhaTemporaria: senha,
          planSlug,
        }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao cadastrar o cliente.")
      return corpo as { usuarioCriado?: boolean; empresaReaproveitada?: boolean }
    },
    onSuccess: (corpo) => {
      toast({
        title: `Cliente "${nome}" cadastrado!`,
        description: corpo.usuarioCriado
          ? "Ele já pode entrar com o e-mail e a senha mostrados no formulário. Envie a senha para ele em canal seguro."
          : "O e-mail já tinha conta: a empresa foi vinculada a ele, sem trocar a senha.",
      })
      setNome("")
      setEmail("")
      setSenha(gerarSenhaTemporaria())
      onSaved()
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao cadastrar cliente",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-primary" />
          Cadastrar novo cliente
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <ol className="space-y-1 text-sm text-slate-600">
          <li><b>1.</b> Escreva o nome da empresa e o e-mail de quem vai entrar.</li>
          <li><b>2.</b> A senha já vem gerada — você pode trocar se quiser.</li>
          <li><b>3.</b> Escolha o plano dele e clique em cadastrar. O acesso dele fica pronto na hora.</li>
        </ol>
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo rotulo="Nome da empresa do cliente">
            <Input
              className="h-10 text-sm"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Clínica Sorriso"
            />
          </Campo>
          <Campo rotulo="E-mail de quem vai entrar">
            <Input
              type="email"
              className="h-10 text-sm"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="dono@empresa.com.br"
            />
          </Campo>
          <Campo rotulo="Senha de acesso dele">
            <div className="flex gap-1.5">
              <Input
                type={mostrarSenha ? "text" : "password"}
                className="h-10 text-sm"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                autoComplete="off"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-10 shrink-0"
                title={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
                onClick={() => setMostrarSenha((atual) => !atual)}
              >
                {mostrarSenha ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-10 shrink-0"
                title="Gerar outra senha"
                onClick={() => setSenha(gerarSenhaTemporaria())}
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          </Campo>
        </div>

        <div>
          <p className="text-xs font-bold text-slate-700">Plano dele</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {planos.map((plano) => (
              <button
                key={plano.slug}
                type="button"
                onClick={() => setPlanSlug(plano.slug)}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  planSlug === plano.slug
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-slate-300 bg-white hover:border-slate-400"
                }`}
              >
                <span className="block text-sm font-extrabold">{plano.nome}</span>
                <span
                  className={`mt-0.5 block text-xs ${
                    planSlug === plano.slug ? "text-slate-300" : "text-slate-500"
                  }`}
                >
                  {formatBRL(plano.monthly_price_brl)}/mês · até{" "}
                  {plano.ai_conversations_month.toLocaleString("pt-BR")} conversas de IA
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            className="h-11 w-full bg-primary text-sm font-semibold text-primary-foreground hover:bg-primary/90 sm:w-auto sm:px-8"
            onClick={() => cadastrar.mutate()}
            disabled={cadastrar.isPending || !nome.trim() || !email.trim() || senha.length < 8}
          >
            {cadastrar.isPending ? "Cadastrando..." : "Cadastrar cliente"}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 text-xs"
            disabled={!nome.trim() || !email.trim()}
            onClick={async () => {
              const texto = [
                `Fluana — acesso de ${nome.trim()}`,
                `E-mail: ${email.trim()}`,
                `Senha temporária: ${senha}`,
                `Entrar: ${window.location.origin}/auth/login`,
              ].join("\n")
              try {
                await navigator.clipboard.writeText(texto)
                toast({
                  title: "Dados de acesso copiados",
                  description: "Envie em canal seguro e oriente a trocar a senha no primeiro login.",
                })
              } catch {
                toast({ title: "Não foi possível copiar", variant: "destructive" })
              }
            }}
          >
            <Copy className="mr-1.5 h-3.5 w-3.5" />
            Copiar dados de acesso
          </Button>
          <HelpTip texto="A senha fica oculta por padrão. Copie os dados e envie ao cliente por canal seguro (não compartilhe em grupo aberto)." />
        </div>
        <p className="text-[11px] text-slate-400">
          Começa no plano mensal em período de teste. Ciclo anual, status e
          implantação você ajusta depois, na linha da assinatura dele abaixo.
        </p>
      </CardContent>
    </Card>
  )
}

function AssinaturaRow({
  workspace,
  planos,
}: {
  workspace: WorkspaceItem
  planos: Plano[]
  onSaved: () => void
}) {
  const sub = workspace.subscription
  return (
    <Link
      href={`/plataforma/clientes/${workspace.id}`}
      className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-3 transition-colors hover:border-slate-300 hover:bg-slate-50"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-slate-900">{workspace.nome}</p>
        {workspace.ownerEmail && (
          <p className="truncate text-xs text-slate-500">{workspace.ownerEmail}</p>
        )}
      </div>
      {!sub && (
        <Badge variant="outline" className="border-amber-300 bg-amber-50 text-[11px] text-amber-800">
          Sem assinatura
        </Badge>
      )}
      <Badge variant="secondary" className="text-[11px]">
        {planos.find((p) => p.slug === sub?.plan_slug)?.nome || sub?.plan_slug || "Sem plano"}
      </Badge>
      {sub && (
        <Badge variant="outline" className="text-[11px]">
          {STATUS_ROTULO[sub.status] || sub.status}
        </Badge>
      )}
      <span className="text-xs text-slate-500">
        {sub?.asaas_subscription_id ? "Cobrança Asaas ativa" : "Cobrança Asaas não ativada"}
      </span>
      <span className="text-xs font-medium text-foreground">Editar ›</span>
    </Link>
  )
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-[11px] capitalize">{rotulo}</Label>
      {children}
    </div>
  )
}
