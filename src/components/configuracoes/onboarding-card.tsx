"use client"

import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import {
  CalendarCheck,
  Check,
  ListChecks,
  MessageCircle,
  Send,
  Users,
} from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { useEquipe } from "@/hooks/use-equipe"
import { useToast } from "@/hooks/use-toast"
import type { EtapaOnboarding, StatusOnboarding } from "@/lib/onboarding"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

const ICONES: Record<EtapaOnboarding, typeof MessageCircle> = {
  empresa: MessageCircle,
  whatsapp: MessageCircle,
  agente: Send,
  agenda: CalendarCheck,
  funil: ListChecks,
  equipe: Users,
}

async function buscarStatus(): Promise<StatusOnboarding> {
  const resposta = await fetch("/api/onboarding/status", { cache: "no-store" })
  const corpo = await resposta.json().catch(() => null)
  if (!resposta.ok) {
    throw new Error(corpo?.erro || "Falha ao carregar o progresso.")
  }
  return corpo as StatusOnboarding
}

export function OnboardingCard() {
  const { workspaceId, usuario, podeEditar } = useEquipe()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const supabase = createClient()
  const [segmento, setSegmento] = useState("")
  const [segmentoSalvo, setSegmentoSalvo] = useState<string | null>(null)

  const { data: status, isLoading } = useQuery({
    queryKey: ["onboarding-status", workspaceId],
    queryFn: buscarStatus,
    enabled: !!workspaceId,
    refetchInterval: 60000,
  })

  // Hidrata o campo só quando o valor do servidor muda (ou ao trocar de workspace).
  const segmentoAtual = status?.companySegment ?? null
  useEffect(() => {
    if (segmentoSalvo !== segmentoAtual) {
      setSegmentoSalvo(segmentoAtual)
      setSegmento(segmentoAtual ?? "")
    }
  }, [segmentoAtual, segmentoSalvo])

  const salvarSegmento = useMutation({
    mutationFn: async (valor: string) => {
      const resposta = await fetch("/api/onboarding/status", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companySegment: valor }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao salvar.")
      return corpo as { companySegment: string | null }
    },
    onSuccess: (corpo) => {
      setSegmentoSalvo(corpo.companySegment)
      toast({ title: "Segmento salvo." })
      void queryClient.invalidateQueries({ queryKey: ["onboarding-status"] })
    },
    onError: (erro: Error) =>
      toast({
        title: "Erro ao salvar segmento",
        description: erro.message,
        variant: "destructive",
      }),
  })

  const criarLeadTeste = useMutation({
    mutationFn: async () => {
      if (!usuario) throw new Error("Usuário não autenticado")
      const { data: pipeline } = await supabase
        .from("pipelines")
        .select("id")
        .eq("workspace_id", workspaceId)
        .order("ordem")
        .limit(1)
        .maybeSingle()
      if (!pipeline) throw new Error("Crie um funil primeiro em Pipeline.")
      const { error } = await supabase.from("leads").insert({
        user_id: usuario.id,
        workspace_id: workspaceId,
        pipeline_id: pipeline.id,
        name: "Lead de teste (onboarding)",
        email: "teste@onboarding.local",
        phone: "5511999999999",
        company: segmento.trim() || status?.companySegment?.trim() || "Empresa de teste",
        role: "",
        source: "Onboarding Fluana",
        status: "new",
        observacao: "Lead criado pelo checklist de onboarding. Pode excluir.",
      })
      if (error) throw error
    },
    onSuccess: () => {
      toast({ title: "Lead de teste criado no funil." })
      void queryClient.invalidateQueries({ queryKey: ["leads"] })
      void queryClient.invalidateQueries({ queryKey: ["onboarding-status"] })
    },
    onError: (erro: Error) =>
      toast({
        title: "Erro ao criar lead de teste",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  const concluido = status?.status === "concluido"
  const percentual = status?.percentual ?? 0

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <ListChecks className="h-4 w-4 text-primary" />
          Implantação {status?.assistido ? "assistida" : "guiada"}
        </CardTitle>
        <Badge variant={concluido ? "default" : "secondary"} className="text-[10px]">
          {concluido ? "Concluído" : `${percentual}%`}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        {status?.assistido && status.responsavelNome && (
          <p className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
            <strong>{status.responsavelNome}</strong> da Fluana está acompanhando
            esta implantação com você.
          </p>
        )}
        <div className="h-2 rounded-full bg-slate-100">
          <div
            className="h-2 rounded-full bg-gradient-to-r from-violet-600 via-pink-500 to-orange-400 transition-all"
            style={{ width: `${percentual}%` }}
          />
        </div>
        {isLoading ? (
          <div className="h-40 animate-pulse rounded-xl bg-slate-100" />
        ) : (
          <div className="space-y-1">
            {(status?.etapas ?? []).map((item) => {
              const Icone = ICONES[item.chave]
              return (
                <div
                  key={item.chave}
                  className={`flex items-start gap-3 rounded-xl border p-3 ${
                    item.concluida
                      ? "border-emerald-200 bg-emerald-50/40"
                      : "border-slate-200"
                  }`}
                >
                  <div className="mt-0.5 shrink-0">
                    {item.concluida ? (
                      <Check className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <Icone className="h-5 w-5 text-slate-300" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900">{item.rotulo}</p>
                    <p className="text-xs text-slate-500">{item.detalhe}</p>
                    {item.chave === "empresa" && !item.concluida && podeEditar && (
                      <div className="mt-2 space-y-1">
                        <Label className="text-[11px] text-slate-600">
                          O que sua empresa faz?
                        </Label>
                        <Input
                          value={segmento}
                          onChange={(e) => setSegmento(e.target.value)}
                          onBlur={() => {
                            if (segmento.trim() !== (segmentoAtual ?? "")) {
                              salvarSegmento.mutate(segmento)
                            }
                          }}
                          placeholder="Ex.: clínica odontológica em São Paulo"
                          className="h-9 text-xs"
                        />
                      </div>
                    )}
                    {item.acao === "lead_teste" &&
                      !item.concluida &&
                      podeEditar && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="mt-2 h-7 text-xs"
                          onClick={() => criarLeadTeste.mutate()}
                          disabled={criarLeadTeste.isPending}
                        >
                          Criar lead de teste
                        </Button>
                      )}
                    {item.href && !item.concluida && item.chave !== "empresa" && (
                      <Link
                        href={item.href}
                        className="mt-1 inline-block text-xs font-semibold text-primary hover:underline"
                      >
                        Configurar agora
                      </Link>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
        <p className="text-[11px] text-slate-400">
          {status?.assistido
            ? "Cada etapa é validada automaticamente pelo que já está configurado."
            : "Onboarding guiado: o progresso é calculado automaticamente e fica salvo — pode parar e continuar depois."}
        </p>
      </CardContent>
    </Card>
  )
}
