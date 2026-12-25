"use client"

import { useMutation } from "@tanstack/react-query"
import { Building2, Crown, Plus } from "lucide-react"
import { usePlano } from "@/hooks/use-plano"
import { useEquipe } from "@/hooks/use-equipe"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { formatBRL } from "@/lib/utils"

const EXTRAS = [
  { tipo: "pacote_conversas", rotulo: "+500 conversas de IA", preco: "R$ 99/mês" },
  { tipo: "whatsapp_adicional", rotulo: "+1 número de WhatsApp", preco: "R$ 99,90/mês" },
  { tipo: "usuario_adicional", rotulo: "+1 usuário", preco: "R$ 29,90/mês" },
  { tipo: "agente_adicional", rotulo: "+1 agente ativo", preco: "R$ 49/mês" },
  { tipo: "workspace_adicional", rotulo: "+1 workspace", preco: "R$ 149/mês" },
] as const

function BarraUso({
  rotulo,
  usado,
  limite,
  sufixo = "",
}: {
  rotulo: string
  usado: number
  limite: number
  sufixo?: string
}) {
  const ilimitado = limite < 0
  const percentual = ilimitado || limite === 0 ? 0 : Math.min(100, (usado / limite) * 100)
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-600">{rotulo}</span>
        <span className="font-semibold text-slate-900">
          {usado}{sufixo} / {ilimitado ? "ilimitado" : `${limite}${sufixo}`}
        </span>
      </div>
      <div className="mt-1 h-2 rounded-full bg-slate-100">
        <div
          className={`h-2 rounded-full ${
            percentual >= 100
              ? "bg-rose-500"
              : percentual >= 80
                ? "bg-amber-500"
                : "bg-primary"
          }`}
          style={{ width: `${ilimitado ? 100 : percentual}%` }}
        />
      </div>
    </div>
  )
}

export function PlanoCard() {
  const { data, isLoading } = usePlano()
  const { podeGerenciar } = useEquipe()
  const { toast } = useToast()

  const solicitar = useMutation({
    mutationFn: async (tipo: string) => {
      const resposta = await fetch("/api/subscriptions/request-extra", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo, quantidade: 1 }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao solicitar extra.")
    },
    onSuccess: () =>
      toast({
        title: "Solicitação registrada!",
        description:
          "Nossa equipe ativa o extra manualmente e confirma por aqui. Nada é cobrado automaticamente.",
      }),
    onError: (erro: any) =>
      toast({
        title: "Não foi possível solicitar",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  if (isLoading) {
    return <div className="h-64 animate-pulse rounded-xl bg-slate-100" />
  }
  if (!data?.plano || !data.assinatura) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-slate-500">
          Nenhum plano ativo para este workspace. Fale com a Fluana para ativar.
        </CardContent>
      </Card>
    )
  }

  const { plano, assinatura, limites, uso } = data
  const fimCiclo = new Date(assinatura.current_period_end).toLocaleDateString("pt-BR")

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <Crown className="h-4 w-4 text-primary" />
          Plano {plano.nome}
        </CardTitle>
        <Badge variant="secondary" className="text-[11px]">
          {assinatura.cycle === "annual" ? "Anual" : "Mensal"} · {assinatura.status}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Mensalidade</p>
            <p className="mt-1 font-extrabold text-slate-900">{formatBRL(plano.monthly_price_brl)}/mês</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Próximo vencimento</p>
            <p className="mt-1 font-extrabold text-slate-900">{fimCiclo}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Benefício anual</p>
            <p className="mt-1 font-extrabold text-slate-900">
              {assinatura.cycle !== "annual"
                ? "— (plano mensal)"
                : assinatura.annual_benefit === "A"
                  ? "A: 10 pagas / 12 meses"
                  : assinatura.annual_benefit === "B"
                    ? "B: implantação grátis"
                    : "Nenhum"}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Implantação</p>
            <p className="mt-1 font-extrabold text-slate-900">
              {assinatura.implantation_status === "isenta"
                ? "Isenta"
                : assinatura.implantation_status === "paga"
                  ? "Paga"
                  : assinatura.implantation_amount_brl > 0
                    ? `${formatBRL(assinatura.implantation_amount_brl)} (${assinatura.implantation_status})`
                    : "Inclusa"}
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <BarraUso rotulo="Usuários" usado={uso.users} limite={limites?.users ?? plano.users_limit} />
          <BarraUso rotulo="Funis" usado={uso.funnels} limite={limites?.funnels ?? plano.funnels_limit} />
          <BarraUso rotulo="Números de WhatsApp" usado={uso.whatsapp_numbers} limite={limites?.whatsapp_numbers ?? plano.whatsapp_numbers_limit} />
          <BarraUso rotulo="Agentes ativos" usado={uso.active_agents} limite={limites?.active_agents ?? plano.active_agents_limit} />
          <BarraUso
            rotulo="Conversas de IA no ciclo"
            usado={uso.ai_conversations}
            limite={limites?.ai_conversations ?? plano.ai_conversations_month}
          />
          <p className="text-[11px] text-slate-400">
            Conversa de IA = janela de 24h por contato em que a IA respondeu.
            Mensagem de humano não consome a franquia. Ao atingir 100%, a IA para
            de responder e as conversas aguardam sua equipe na fila.
          </p>
        </div>

        <div>
          <p className="flex items-center gap-1 text-xs font-bold text-slate-700">
            <Building2 className="h-3.5 w-3.5" /> Extras contratados
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {Object.entries(assinatura.extras ?? {}).filter(([, v]) => Number(v) > 0).length === 0 ? (
              <span className="text-xs text-slate-500">Nenhum extra ativo.</span>
            ) : (
              Object.entries(assinatura.extras ?? {})
                .filter(([, v]) => Number(v) > 0)
                .map(([chave, valor]) => (
                  <Badge key={chave} variant="outline" className="text-[11px]">
                    {chave}: {String(valor)}
                  </Badge>
                ))
            )}
          </div>
        </div>

        {podeGerenciar && (
          <div>
            <p className="text-xs font-bold text-slate-700">Solicitar extra</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {EXTRAS.map((extra) => (
                <Button
                  key={extra.tipo}
                  size="sm"
                  variant="outline"
                  className="text-xs"
                  onClick={() => solicitar.mutate(extra.tipo)}
                  disabled={solicitar.isPending}
                >
                  <Plus className="mr-1 h-3 w-3" />
                  {extra.rotulo} · {extra.preco}
                </Button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-slate-400">
              A ativação é manual pela Fluana nesta fase — nada é cobrado
              automaticamente.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
