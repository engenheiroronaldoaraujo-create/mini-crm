"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { ArrowLeft, Check, Circle, ListChecks, Save } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import type { StatusOnboarding } from "@/lib/onboarding"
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
import { Progress } from "@/components/ui/progress"

interface Plano {
  slug: string
  nome: string
  monthly_price_brl: number
}

interface Assinatura {
  plan_slug: string
  cycle: string
  annual_benefit: string
  status: string
  current_period_end: string
  extras: Record<string, unknown>
  implantation_status: string
  implantation_waived_reason: string | null
  asaas_subscription_id: string | null
}

interface WorkspaceItem {
  id: string
  nome: string
  subscription: Assinatura | null
}

const STATUS_ROTULO: Record<string, string> = {
  trial: "Teste inicial",
  piloto: "Piloto",
  ativa: "Ativa",
  inadimplente: "Inadimplente",
  cancelada: "Cancelada",
  suspensa: "Suspensa",
}

export default function ClientePage() {
  const { workspaceId } = useParams<{ workspaceId: string }>()
  const { data, isLoading, isError } = useQuery({
    queryKey: ["platform-settings"],
    queryFn: async () => {
      const resposta = await fetch("/api/platform/settings", { cache: "no-store" })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Sem acesso ao painel do dono.")
      return corpo as { plans: Plano[]; workspaces: WorkspaceItem[] }
    },
    retry: false,
  })

  if (isLoading) {
    return <div className="h-64 animate-pulse rounded-xl bg-slate-100" />
  }
  if (isError || !data) {
    return (
      <Card className="border-rose-200 bg-rose-50/40">
        <CardContent className="p-6 text-sm font-semibold text-rose-900">
          Acesso restrito ao proprietário da plataforma.
        </CardContent>
      </Card>
    )
  }

  const workspace = data.workspaces.find((item) => item.id === workspaceId)
  if (!workspace) {
    return (
      <Card>
        <CardContent className="space-y-3 p-6 text-sm text-slate-600">
          <p>Cliente não encontrado.</p>
          <Link href="/plataforma" className="font-semibold text-foreground underline underline-offset-2">
            Voltar para a lista de clientes
          </Link>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <Link
        href="/plataforma"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Voltar para a lista de clientes
      </Link>
      <EditarCliente key={workspace.id} workspace={workspace} planos={data.plans} />
      <AcompanhamentoImplantacao workspaceId={workspace.id} />
    </div>
  )
}

function AcompanhamentoImplantacao({ workspaceId }: { workspaceId: string }) {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const { data: status } = useQuery({
    queryKey: ["platform-onboarding", workspaceId],
    queryFn: async () => {
      const resposta = await fetch(`/api/platform/onboarding/${workspaceId}`, {
        cache: "no-store",
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao carregar.")
      return corpo as StatusOnboarding
    },
  })

  const assumir = useMutation({
    mutationFn: async (assistido: boolean) => {
      const resposta = await fetch(`/api/platform/onboarding/${workspaceId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assistido }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao atualizar.")
      return corpo as StatusOnboarding
    },
    onSuccess: (novo, assistido) => {
      toast({
        title: assistido
          ? "Você assumiu o acompanhamento deste cliente."
          : "Acompanhamento encerrado; volta ao modo guiado.",
      })
      queryClient.setQueryData(["platform-onboarding", workspaceId], novo)
      void queryClient.invalidateQueries({ queryKey: ["platform-settings"] })
    },
    onError: (erro: Error) =>
      toast({ title: "Erro", description: erro.message, variant: "destructive" }),
  })

  if (!status) return null

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <ListChecks className="h-4 w-4 text-primary" />
          Implantação do cliente · {status.percentual}%
        </CardTitle>
        <Button
          size="sm"
          variant={status.assistido ? "outline" : "default"}
          disabled={assumir.isPending}
          onClick={() => assumir.mutate(!status.assistido)}
        >
          {status.assistido
            ? "Encerrar acompanhamento"
            : "Assumir implantação assistida"}
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <Progress value={status.percentual} />
        {status.assistido && status.responsavelNome && (
          <p className="text-xs text-slate-600">
            Responsável: <strong>{status.responsavelNome}</strong> · o cliente vê
            esse acompanhamento na tela dele.
          </p>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          {status.etapas.map((etapa) => (
            <div
              key={etapa.chave}
              className={`flex items-start gap-2 rounded-lg border p-2.5 text-xs ${
                etapa.concluida
                  ? "border-emerald-200 bg-emerald-50/40"
                  : "border-slate-200"
              }`}
            >
              {etapa.concluida ? (
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
              )}
              <div>
                <p className="font-semibold text-slate-900">{etapa.rotulo}</p>
                <p className="text-slate-500">{etapa.detalhe}</p>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

function EditarCliente({
  workspace,
  planos,
}: {
  workspace: WorkspaceItem
  planos: Plano[]
}) {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const sub = workspace.subscription

  const [planSlug, setPlanSlug] = useState(sub?.plan_slug || "essencial")
  const [status, setStatus] = useState(sub?.status || "trial")
  const [cycle, setCycle] = useState(sub?.cycle || "monthly")
  const [benefit, setBenefit] = useState(sub?.annual_benefit || "none")
  const [implantStatus, setImplantStatus] = useState(sub?.implantation_status || "pendente")
  const [implantReason, setImplantReason] = useState(sub?.implantation_waived_reason || "")
  const [periodEnd, setPeriodEnd] = useState(() => {
    if (sub?.current_period_end) return sub.current_period_end.slice(0, 10)
    const d = new Date()
    d.setMonth(d.getMonth() + 1)
    return d.toISOString().slice(0, 10)
  })
  const [extras, setExtras] = useState<Record<string, string>>({
    pacote_conversas: String(Number(sub?.extras?.pacote_conversas ?? 0) || 0),
    whatsapp_adicional: String(Number(sub?.extras?.whatsapp_adicional ?? 0) || 0),
    usuario_adicional: String(Number(sub?.extras?.usuario_adicional ?? 0) || 0),
    agente_adicional: String(Number(sub?.extras?.agente_adicional ?? 0) || 0),
    workspace_adicional: String(Number(sub?.extras?.workspace_adicional ?? 0) || 0),
  })

  const invalidar = () =>
    queryClient.invalidateQueries({ queryKey: ["platform-settings"] })

  const salvar = useMutation({
    mutationFn: async () => {
      const extrasNumericos: Record<string, number> = {}
      for (const [chave, valor] of Object.entries(extras)) {
        extrasNumericos[chave] = Number(valor || 0)
      }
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
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao salvar.")
    },
    onSuccess: () => {
      toast({ title: sub ? "Cliente atualizado." : "Assinatura criada!" })
      invalidar()
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao salvar",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  const cobrar = useMutation({
    mutationFn: async (acao: "ativar" | "cancelar") => {
      const resposta = await fetch("/api/platform/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao, workspaceId: workspace.id }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha na cobrança Asaas.")
      return corpo as { jaAtivo?: boolean }
    },
    onSuccess: (corpo, acao) => {
      toast({
        title:
          acao === "ativar"
            ? corpo.jaAtivo
              ? "Cobrança Asaas já estava ativa."
              : "Cobrança Asaas ativada!"
            : "Cobrança Asaas cancelada.",
      })
      invalidar()
    },
    onError: (erro: any) =>
      toast({
        title: "Erro na cobrança",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {workspace.nome}
          {!sub && (
            <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800">
              Sem assinatura
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Plano dele">
            <Select value={planSlug} onValueChange={setPlanSlug}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {planos.map((plano) => (
                  <SelectItem key={plano.slug} value={plano.slug}>
                    {plano.nome} · {formatBRL(plano.monthly_price_brl)}/mês
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Campo>
          <Campo rotulo="Situação dele">
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(STATUS_ROTULO).map(([valor, rotulo]) => (
                  <SelectItem key={valor} value={valor}>{rotulo}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Campo>
          <Campo rotulo="Ciclo">
            <Select value={cycle} onValueChange={setCycle}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="monthly">Mensal</SelectItem>
                <SelectItem value="annual">Anual</SelectItem>
              </SelectContent>
            </Select>
          </Campo>
          <Campo rotulo="Benefício anual">
            <Select value={benefit} onValueChange={setBenefit}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Nenhum</SelectItem>
                <SelectItem value="A">A — 10 pagas / 12 meses</SelectItem>
                <SelectItem value="B">B — implantação grátis</SelectItem>
              </SelectContent>
            </Select>
          </Campo>
          <Campo rotulo="Fim do ciclo atual">
            <Input type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
          </Campo>
          <Campo rotulo="Implantação">
            <Select value={implantStatus} onValueChange={setImplantStatus}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="pendente">Pendente</SelectItem>
                <SelectItem value="paga">Paga</SelectItem>
                <SelectItem value="isenta">Isenta</SelectItem>
                <SelectItem value="nao_aplicavel">Não aplicável</SelectItem>
              </SelectContent>
            </Select>
          </Campo>
          {implantStatus === "isenta" && (
            <Campo rotulo="Motivo da isenção">
              <Input value={implantReason} onChange={(e) => setImplantReason(e.target.value)} placeholder="Ex.: benefício anual B" />
            </Campo>
          )}
        </div>

        <div>
          <p className="text-xs font-bold text-slate-700">Extras pagos dele (use 0 se não tiver)</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            {([
              ["pacote_conversas", "Pacotes de +500 conversas"],
              ["whatsapp_adicional", "WhatsApp extras"],
              ["usuario_adicional", "Usuários extras"],
              ["agente_adicional", "Agentes extras"],
              ["workspace_adicional", "Unidades extras"],
            ] as const).map(([chave, rotulo]) => (
              <Campo key={chave} rotulo={rotulo}>
                <Input
                  type="number"
                  min={0}
                  value={extras[chave] ?? "0"}
                  onChange={(e) => setExtras({ ...extras, [chave]: e.target.value })}
                />
              </Campo>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
          <Button
            className="bg-primary text-primary-foreground hover:bg-primary/90"
            onClick={() => salvar.mutate()}
            disabled={salvar.isPending}
          >
            <Save className="mr-1 h-3.5 w-3.5" />
            {salvar.isPending ? "Salvando..." : sub ? "Salvar alterações" : "Criar assinatura"}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          <span className="text-sm font-semibold text-slate-700">Cobrança (Asaas):</span>
          {sub?.asaas_subscription_id ? (
            <>
              <Badge variant="outline" className="text-emerald-700">ativa</Badge>
              <Button
                size="sm"
                variant="outline"
                className="text-rose-600"
                disabled={cobrar.isPending}
                onClick={() => {
                  if (window.confirm("Cancelar a cobrança recorrente deste cliente no Asaas?")) {
                    cobrar.mutate("cancelar")
                  }
                }}
              >
                Cancelar cobrança
              </Button>
            </>
          ) : (
            <>
              <span className="text-sm text-slate-400">não ativada</span>
              <Link
                href="/plataforma?aba=integracoes"
                className="text-xs font-medium text-foreground underline underline-offset-2"
              >
                Configurar integração Asaas
              </Link>
              <Button
                size="sm"
                variant="outline"
                disabled={cobrar.isPending || !sub}
                title={!sub ? "Salve a assinatura primeiro" : undefined}
                onClick={() => {
                  if (window.confirm("Ativar a cobrança recorrente deste cliente no Asaas, no plano escolhido?")) {
                    cobrar.mutate("ativar")
                  }
                }}
              >
                Ativar cobrança no Asaas
              </Button>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-[11px]">{rotulo}</Label>
      {children}
    </div>
  )
}
