"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangle, Building2, Crown, Save } from "lucide-react"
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
  aiConversationsUsed: number
}

interface WorkspaceItem {
  id: string
  nome: string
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
            Assinaturas por empresa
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
            <p className="text-sm text-slate-500">Nenhum workspace criado.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Crown className="h-4 w-4 text-primary" />
            Catálogo de planos
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-xs text-slate-500">
            Mudanças valem para novas assinaturas. Contratos vigentes só mudam
            com ação explícita na assinatura acima.
          </p>
          {data.plans.map((plano) => (
            <PlanoRow key={plano.slug} plano={plano} onSaved={invalidar} />
          ))}
        </CardContent>
      </Card>
    </div>
  )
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
  const [senha, setSenha] = useState("")
  const [planSlug, setPlanSlug] = useState("essencial")
  const [cycle, setCycle] = useState("monthly")
  const [benefit, setBenefit] = useState("none")
  const [status, setStatus] = useState("trial")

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
          cycle,
          annualBenefit: benefit,
          status,
        }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao cadastrar a empresa.")
      return corpo as { usuarioCriado?: boolean }
    },
    onSuccess: (corpo) => {
      toast({
        title: `Empresa "${nome}" cadastrada!`,
        description: corpo.usuarioCriado
          ? "O responsável já pode entrar com o e-mail e a senha temporária informados."
          : "O e-mail já tinha conta: a nova empresa foi vinculada a ele, sem trocar a senha.",
      })
      setNome(""); setEmail(""); setSenha("")
      onSaved()
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao cadastrar empresa",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-primary" />
          Cadastrar nova empresa
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-slate-500">
          Cria a conta do responsável (já confirmada), o workspace e a
          assinatura inicial no plano escolhido. Entregue a senha temporária
          em canal seguro e oriente a troca no primeiro acesso.
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          <Campo rotulo="Nome da empresa">
            <Input className="h-9 text-xs" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Clínica Sorriso" />
          </Campo>
          <Campo rotulo="E-mail do responsável">
            <Input type="email" className="h-9 text-xs" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="dono@empresa.com.br" />
          </Campo>
          <Campo rotulo="Senha temporária">
            <Input type="text" className="h-9 text-xs" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Mín. 8 caracteres" autoComplete="off" />
          </Campo>
          <Campo rotulo="Plano inicial">
            <Select value={planSlug} onValueChange={setPlanSlug}>
              <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {planos.map((plano) => (
                  <SelectItem key={plano.slug} value={plano.slug}>
                    {plano.nome} · {formatBRL(plano.monthly_price_brl)}/mês
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Campo>
          <Campo rotulo="Ciclo">
            <Select value={cycle} onValueChange={(v) => { setCycle(v); if (v === "monthly") setBenefit("none") }}>
              <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="monthly">Mensal</SelectItem>
                <SelectItem value="annual">Anual</SelectItem>
              </SelectContent>
            </Select>
          </Campo>
          <Campo rotulo="Status inicial">
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {STATUS_OPCOES.map((item) => (
                  <SelectItem key={item} value={item}>{item}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Campo>
          {cycle === "annual" && (
            <Campo rotulo="Benefício anual">
              <Select value={benefit} onValueChange={setBenefit}>
                <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum</SelectItem>
                  <SelectItem value="A">A — 10 pagas / 12 meses</SelectItem>
                  <SelectItem value="B">B — implantação grátis</SelectItem>
                </SelectContent>
              </Select>
            </Campo>
          )}
        </div>
        <Button
          size="sm"
          className="bg-[#0A1A3D] text-white hover:bg-[#12294d]"
          onClick={() => cadastrar.mutate()}
          disabled={cadastrar.isPending || !nome.trim() || !email.trim() || senha.length < 8}
        >
          <Save className="mr-1 h-3.5 w-3.5" />
          {cadastrar.isPending ? "Cadastrando..." : "Cadastrar empresa e assinatura"}
        </Button>
      </CardContent>
    </Card>
  )
}

function AssinaturaRow({
  workspace,
  planos,
  onSaved,
}: {
  workspace: WorkspaceItem
  planos: Plano[]
  onSaved: () => void
}) {
  const { toast } = useToast()
  const sub = workspace.subscription
  const [planSlug, setPlanSlug] = useState(sub?.plan_slug || "essencial")
  const [cycle, setCycle] = useState(sub?.cycle || "monthly")
  const [benefit, setBenefit] = useState(sub?.annual_benefit || "none")
  const [status, setStatus] = useState(sub?.status || "trial")
  const [implantStatus, setImplantStatus] = useState(sub?.implantation_status || "pendente")
  const [implantReason, setImplantReason] = useState(sub?.implantation_waived_reason || "")
  const [periodEnd, setPeriodEnd] = useState(() => {
    if (sub?.current_period_end) return sub.current_period_end.slice(0, 10)
    const d = new Date()
    d.setMonth(d.getMonth() + 1)
    return d.toISOString().slice(0, 10)
  })
  const [extras, setExtras] = useState<Record<string, string>>(() => {
    const inicial: Record<string, string> = {}
    for (const campo of EXTRAS_CAMPOS) {
      inicial[campo] = String(Number(sub?.extras?.[campo] ?? 0) || 0)
    }
    return inicial
  })

  const salvar = useMutation({
    mutationFn: async () => {
      const extrasNumericos: Record<string, number> = {}
      for (const campo of EXTRAS_CAMPOS) extrasNumericos[campo] = Number(extras[campo] || 0)
      const resposta = await fetch("/api/platform/subscriptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: workspace.id,
          planSlug,
          cycle,
          annualBenefit: benefit,
          status,
          extras: extrasNumericos,
          implantationStatus: implantStatus,
          implantationWaivedReason: implantStatus === "isenta" ? implantReason : "",
          currentPeriodEnd: periodEnd || undefined,
        }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao salvar assinatura.")
    },
    onSuccess: () => {
      toast({
        title: sub
          ? `Assinatura de ${workspace.nome} atualizada.`
          : `Assinatura de ${workspace.nome} criada!`,
      })
      onSaved()
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao salvar assinatura",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-sm font-bold text-slate-900">
          {workspace.nome}
        </p>
        <Badge variant="outline" className="text-[11px]">
          IA no ciclo: {sub?.aiConversationsUsed ?? 0} conversas
        </Badge>
        {!sub && (
          <Badge variant="outline" className="border-amber-300 bg-amber-50 text-[11px] text-amber-800">
            Sem assinatura
          </Badge>
        )}
        <Badge variant="secondary" className="text-[11px]">
          {planos.find((p) => p.slug === planSlug)?.nome || planSlug}
        </Badge>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <Campo rotulo="Plano">
          <Select value={planSlug} onValueChange={setPlanSlug}>
            <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              {planos.map((p) => (
                <SelectItem key={p.slug} value={p.slug}>
                  {p.nome} · {formatBRL(p.monthly_price_brl)}/mês
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Campo>
        <Campo rotulo="Ciclo">
          <Select value={cycle} onValueChange={setCycle}>
            <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="monthly">Mensal</SelectItem>
              <SelectItem value="annual">Anual</SelectItem>
            </SelectContent>
          </Select>
        </Campo>
        <Campo rotulo="Benefício anual">
          <Select value={benefit} onValueChange={setBenefit}>
            <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Nenhum</SelectItem>
              <SelectItem value="A">A — 10 pagas / 12 meses</SelectItem>
              <SelectItem value="B">B — implantação grátis</SelectItem>
            </SelectContent>
          </Select>
        </Campo>
        <Campo rotulo="Status">
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              {STATUS_OPCOES.map((item) => (
                <SelectItem key={item} value={item}>{item}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Campo>
        {EXTRAS_CAMPOS.map((campo) => (
          <Campo key={campo} rotulo={campo.replace(/_/g, " ")}>
            <Input
              type="number"
              min={0}
              value={extras[campo] ?? "0"}
              onChange={(e) => setExtras({ ...extras, [campo]: e.target.value })}
              className="h-9 text-xs"
            />
          </Campo>
        ))}
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <Campo rotulo="Implantação">
          <Select value={implantStatus} onValueChange={setImplantStatus}>
            <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pendente">Pendente</SelectItem>
              <SelectItem value="paga">Paga</SelectItem>
              <SelectItem value="isenta">Isenta</SelectItem>
              <SelectItem value="nao_aplicavel">Não aplicável</SelectItem>
            </SelectContent>
          </Select>
        </Campo>
        <Campo rotulo="Fim do ciclo atual">
          <Input
            type="date"
            className="h-9 text-xs"
            value={periodEnd}
            onChange={(e) => setPeriodEnd(e.target.value)}
          />
        </Campo>
        {implantStatus === "isenta" && (
          <Campo rotulo="Motivo da isenção">
            <Input
              className="h-9 text-xs"
              value={implantReason}
              onChange={(e) => setImplantReason(e.target.value)}
              placeholder="Ex.: benefício anual B"
            />
          </Campo>
        )}
      </div>
      <Button
        size="sm"
        variant="outline"
        className="mt-3"
        onClick={() => salvar.mutate()}
        disabled={salvar.isPending}
      >
        <Save className="mr-1 h-3.5 w-3.5" />
        {salvar.isPending ? "Salvando..." : sub ? "Salvar assinatura" : "Criar assinatura"}
      </Button>
    </div>
  )
}

function PlanoRow({ plano, onSaved }: { plano: Plano; onSaved: () => void }) {
  const { toast } = useToast()
  const [form, setForm] = useState({ ...plano })

  const salvar = useMutation({
    mutationFn: async () => {
      const resposta = await fetch("/api/platform/plans", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao salvar plano.")
    },
    onSuccess: () => {
      toast({ title: `Plano ${form.nome} atualizado no catálogo.` })
      onSaved()
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao salvar plano",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  const set = (chave: keyof Plano, valor: string | number | boolean) =>
    setForm((atual) => ({ ...atual, [chave]: valor }))

  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-bold text-slate-900">{plano.nome}</p>
        <Badge variant="outline" className="text-[10px]">{plano.slug}</Badge>
        <span className="text-xs text-slate-500">
          Implantação: {formatBRL(plano.implantation_amount_brl)}
        </span>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Campo rotulo="Nome">
          <Input className="h-9 text-xs" value={form.nome} onChange={(e) => set("nome", e.target.value)} />
        </Campo>
        <Campo rotulo="Mensalidade (R$)">
          <Input type="number" min={0} step="0.01" className="h-9 text-xs" value={form.monthly_price_brl} onChange={(e) => set("monthly_price_brl", Number(e.target.value))} />
        </Campo>
        <Campo rotulo="Implantação (R$)">
          <Input type="number" min={0} step="0.01" className="h-9 text-xs" value={form.implantation_amount_brl} onChange={(e) => set("implantation_amount_brl", Number(e.target.value))} />
        </Campo>
        <Campo rotulo="Usuários">
          <Input type="number" min={0} className="h-9 text-xs" value={form.users_limit} onChange={(e) => set("users_limit", Number(e.target.value))} />
        </Campo>
        <Campo rotulo="Workspaces">
          <Input type="number" min={0} className="h-9 text-xs" value={form.workspaces_limit} onChange={(e) => set("workspaces_limit", Number(e.target.value))} />
        </Campo>
        <Campo rotulo="Funis (-1 = ilimitado)">
          <Input type="number" min={-1} className="h-9 text-xs" value={form.funnels_limit} onChange={(e) => set("funnels_limit", Number(e.target.value))} />
        </Campo>
        <Campo rotulo="Números WhatsApp">
          <Input type="number" min={0} className="h-9 text-xs" value={form.whatsapp_numbers_limit} onChange={(e) => set("whatsapp_numbers_limit", Number(e.target.value))} />
        </Campo>
        <Campo rotulo="Agentes ativos">
          <Input type="number" min={0} className="h-9 text-xs" value={form.active_agents_limit} onChange={(e) => set("active_agents_limit", Number(e.target.value))} />
        </Campo>
        <Campo rotulo="Conversas IA/mês">
          <Input type="number" min={0} className="h-9 text-xs" value={form.ai_conversations_month} onChange={(e) => set("ai_conversations_month", Number(e.target.value))} />
        </Campo>
        <Campo rotulo="Retenção gravações (dias)">
          <Input type="number" min={0} className="h-9 text-xs" value={form.recording_retention_days} onChange={(e) => set("recording_retention_days", Number(e.target.value))} />
        </Campo>
      </div>
      <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-600">
        {(
          [
            ["supports_voice", "Módulo de voz"],
            ["supports_dialer", "Discador"],
            ["supports_transfer", "Transferência"],
            ["supports_roi", "Relatórios ROI"],
            ["supports_full_audit", "Auditoria completa"],
          ] as Array<[keyof Plano, string]>
        ).map(([campo, rotulo]) => (
          <label key={campo} className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={Boolean(form[campo])}
              onChange={(e) => set(campo, e.target.checked)}
            />
            {rotulo}
          </label>
        ))}
      </div>
      <Button
        size="sm"
        variant="outline"
        className="mt-3"
        onClick={() => salvar.mutate()}
        disabled={salvar.isPending}
      >
        <Save className="mr-1 h-3.5 w-3.5" />
        {salvar.isPending ? "Salvando..." : "Salvar no catálogo"}
      </Button>
    </div>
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
