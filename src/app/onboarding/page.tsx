"use client"

import { useEffect, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowRight,
  CalendarCheck,
  Check,
  CheckCircle2,
  Circle,
  MessageCircle,
  Send,
  Sparkles,
} from "lucide-react"
import { useEquipe } from "@/hooks/use-equipe"
import { useToast } from "@/hooks/use-toast"
import type { StatusOnboarding } from "@/lib/onboarding"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

const ORDEM = ["empresa", "whatsapp", "agente", "agenda"] as const
type EtapaWizard = (typeof ORDEM)[number]

const ROTULOS: Record<EtapaWizard, string> = {
  empresa: "Sua empresa",
  whatsapp: "WhatsApp",
  agente: "Agente de IA",
  agenda: "Agenda e teste",
}

const ICONES: Record<EtapaWizard, typeof Sparkles> = {
  empresa: Sparkles,
  whatsapp: MessageCircle,
  agente: Send,
  agenda: CalendarCheck,
}

async function buscarStatus(): Promise<StatusOnboarding> {
  const resposta = await fetch("/api/onboarding/status", { cache: "no-store" })
  const corpo = await resposta.json().catch(() => null)
  if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao carregar o progresso.")
  return corpo as StatusOnboarding
}

export default function OnboardingPage() {
  const router = useRouter()
  const { workspaceId, podeEditar } = useEquipe()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [etapa, setEtapa] = useState<EtapaWizard>("empresa")
  const [segmento, setSegmento] = useState("")
  const [salvando, setSalvando] = useState(false)

  const { data: status } = useQuery({
    queryKey: ["onboarding-status", workspaceId],
    queryFn: buscarStatus,
    enabled: !!workspaceId,
  })

  useEffect(() => {
    if (!status) return
    setSegmento(status.companySegment ?? "")
    const proxima = status.proximaEtapa
    if (proxima && (ORDEM as readonly string[]).includes(proxima)) {
      setEtapa(proxima as EtapaWizard)
    } else {
      setEtapa("agenda")
    }
  }, [status?.proximaEtapa, status?.companySegment])

  async function salvarSegmento() {
    if (!segmento.trim()) {
      toast({ title: "Conte o que sua empresa faz para continuar.", variant: "destructive" })
      return
    }
    setSalvando(true)
    try {
      const resposta = await fetch("/api/onboarding/status", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companySegment: segmento }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao salvar.")
      toast({ title: "Segmento salvo!" })
      await queryClient.invalidateQueries({ queryKey: ["onboarding-status"] })
      avancar()
    } catch (erro: any) {
      toast({
        title: "Erro ao salvar",
        description: erro.message,
        variant: "destructive",
      })
    } finally {
      setSalvando(false)
    }
  }

  function avancar() {
    const indice = ORDEM.indexOf(etapa)
    if (indice < ORDEM.length - 1) setEtapa(ORDEM[indice + 1])
    else router.push("/dashboard")
  }

  const porChave = new Map((status?.etapas ?? []).map((item) => [item.chave, item]))
  const indiceAtual = ORDEM.indexOf(etapa)
  const concluidasWizard = ORDEM.filter(
    (chave) => porChave.get(chave)?.concluida
  ).length

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">PRIMEIROS PASSOS</p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Vamos colocar sua Fluana no ar
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Quatro passos para sua equipe e sua IA atenderem sem perder nenhum lead.
          </p>
        </div>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/dashboard">Ir para o pipeline</Link>
        </Button>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
          <span>
            Etapa {indiceAtual + 1} de {ORDEM.length} · {concluidasWizard}/{ORDEM.length} prontas
          </span>
          <span>{status?.percentual ?? 0}% da implantação</span>
        </div>
        <div className="h-2 rounded-full bg-slate-200">
          <div
            className="h-2 rounded-full bg-gradient-to-r from-violet-600 via-pink-500 to-orange-400 transition-all"
            style={{ width: `${status?.percentual ?? 0}%` }}
          />
        </div>
        <div className="flex flex-wrap gap-2 pt-2">
          {ORDEM.map((chave, indice) => {
            const feita = porChave.get(chave)?.concluida
            const Icone = ICONES[chave]
            return (
              <button
                key={chave}
                type="button"
                onClick={() => setEtapa(chave)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  chave === etapa
                    ? "border-primary bg-primary text-white"
                    : feita
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                }`}
              >
                {feita ? <Check className="h-3.5 w-3.5" /> : <Icone className="h-3.5 w-3.5" />}
                {indice + 1}. {ROTULOS[chave]}
              </button>
            )
          })}
        </div>
      </div>

      {status?.assistido && status.responsavelNome && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-900">
          <strong>{status.responsavelNome}</strong> da Fluana está acompanhando sua
          implantação. Se travar em alguma etapa, é só nos avisar.
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            {(() => {
              const Icone = ICONES[etapa]
              return <Icone className="h-5 w-5 text-primary" />
            })()}
            {ROTULOS[etapa]}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {etapa === "empresa" && (
            <>
              <p className="text-sm text-slate-600">
                Conte em uma frase o que sua empresa faz, onde atende e o que oferece.
                Usamos isso para a IA responder com o tom e o contexto certos.
              </p>
              <div className="space-y-1">
                <Label htmlFor="segmento-onboarding">Descrição da empresa</Label>
                <Input
                  id="segmento-onboarding"
                  value={segmento}
                  onChange={(e) => setSegmento(e.target.value)}
                  disabled={!podeEditar}
                  placeholder="Ex.: clínica odontológica em São Paulo, implantes e ortodontia"
                  className="h-11"
                />
              </div>
              {porChave.get("empresa")?.concluida && (
                <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" /> Já preenchido
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <Button onClick={salvarSegmento} disabled={salvando || !podeEditar}>
                  {salvando ? "Salvando..." : "Salvar e continuar"}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </>
          )}

          {etapa === "whatsapp" && (
            <>
              <p className="text-sm text-slate-600">
                Vincule o número de WhatsApp que vai atender seus clientes e valide a
                conexão. Sem vínculo explícito, as mensagens não chegam ao workspace.
              </p>
              <EstadoEtapa etapa={porChave.get("whatsapp")} />
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={avancar}>
                  Pular por agora
                </Button>
                <Button asChild>
                  <Link href="/configuracoes">
                    Configurar WhatsApp
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </>
          )}

          {etapa === "agente" && (
            <>
              <p className="text-sm text-slate-600">
                Crie o agente que responde no WhatsApp e faz ligações, com a personalidade,
                horário e base de conhecimento da sua empresa.
              </p>
              <EstadoEtapa etapa={porChave.get("agente")} />
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={avancar}>
                  Pular por agora
                </Button>
                <Button variant="outline" asChild>
                  <Link href="/agentes?modelo=clinica">
                    Usar modelo pronto
                  </Link>
                </Button>
                <Button asChild>
                  <Link href="/agentes">
                    Configurar agente
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </>
          )}

          {etapa === "agenda" && (
            <>
              <p className="text-sm text-slate-600">
                Defina quando a IA pode agendar reuniões e faça um teste no funil para
                conferir o fluxo completo.
              </p>
              <EstadoEtapa etapa={porChave.get("agenda")} />
              <EstadoEtapa etapa={porChave.get("funil")} />
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" asChild>
                  <Link href="/calendario">Abrir agenda</Link>
                </Button>
                <Button onClick={() => router.push("/dashboard")}>
                  Concluir e ir ao pipeline
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <p className="text-center text-xs text-slate-400">
        Você pode voltar a qualquer etapa em Configurações → Implantação e saúde.
      </p>
    </div>
  )
}

function EstadoEtapa({ etapa }: { etapa?: { concluida: boolean; rotulo: string; detalhe: string } }) {
  if (!etapa) return null
  return (
    <div
      className={`flex items-start gap-3 rounded-xl border p-3 ${
        etapa.concluida
          ? "border-emerald-200 bg-emerald-50/40"
          : "border-slate-200 bg-slate-50/60"
      }`}
    >
      {etapa.concluida ? (
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
      ) : (
        <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300" />
      )}
      <div>
        <p className="text-sm font-bold text-slate-900">{etapa.rotulo}</p>
        <p className="text-xs text-slate-500">{etapa.detalhe}</p>
      </div>
      <Badge
        variant={etapa.concluida ? "default" : "secondary"}
        className="ml-auto shrink-0 text-[10px]"
      >
        {etapa.concluida ? "Pronto" : "Pendente"}
      </Badge>
    </div>
  )
}
