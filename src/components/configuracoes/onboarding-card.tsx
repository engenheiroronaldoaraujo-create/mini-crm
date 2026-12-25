"use client"

import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import {
  CalendarCheck,
  Check,
  Circle,
  ListChecks,
  MessageCircle,
  Send,
  Users,
} from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { useEquipe } from "@/hooks/use-equipe"
import { usePlano } from "@/hooks/use-plano"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type Etapas = Record<string, boolean>

const CHAVES = ["empresa", "whatsapp", "agente", "agenda", "funil", "equipe"] as const

export function OnboardingCard() {
  const { workspaceId, usuario, podeEditar } = useEquipe()
  const { data: planoData } = usePlano()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const supabase = createClient()

  const [segmento, setSegmento] = useState("")
  const [etapas, setEtapas] = useState<Etapas>({})

  const assistido = planoData?.plano ? planoData.plano.slug !== "essencial" : false

  const { data: progresso } = useQuery({
    queryKey: ["onboarding", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("onboarding_progress")
        .select("*")
        .eq("workspace_id", workspaceId)
        .maybeSingle()
      if (error) throw error
      return data as {
        steps: Record<string, unknown>
        company_segment: string | null
        status: string
        assisted: boolean
      } | null
    },
    enabled: !!workspaceId,
  })

  const { data: auto } = useQuery({
    queryKey: ["onboarding-auto", workspaceId],
    queryFn: async () => {
      const [numeros, agentes, agenda, funis, membros] = await Promise.all([
        supabase
          .from("whatsapp_instances")
          .select("id", { count: "exact", head: true })
          .eq("workspace_id", workspaceId)
          .eq("ativo", true),
        supabase
          .from("ai_agents")
          .select("id", { count: "exact", head: true })
          .eq("workspace_id", workspaceId)
          .eq("ativo", true),
        supabase
          .from("calendar_availability")
          .select("id", { count: "exact", head: true })
          .eq("workspace_id", workspaceId),
        supabase
          .from("pipelines")
          .select("id", { count: "exact", head: true })
          .eq("workspace_id", workspaceId),
        supabase
          .from("workspace_members")
          .select("user_id", { count: "exact", head: true })
          .eq("workspace_id", workspaceId)
          .eq("active", true),
      ])
      return {
        whatsapp: (numeros.count ?? 0) > 0,
        agente: (agentes.count ?? 0) > 0,
        agenda: (agenda.count ?? 0) > 0,
        funil: (funis.count ?? 0) > 0,
        equipe: (membros.count ?? 0) > 1,
      }
    },
    enabled: !!workspaceId,
  })

  useEffect(() => {
    if (!progresso) return
    const salvas = (progresso.steps ?? {}) as Etapas
    setEtapas(salvas)
    if (progresso.company_segment) setSegmento(progresso.company_segment)
  }, [progresso?.company_segment, progresso?.steps])

  const concluidas = useMemo(() => {
    const resultado: Record<string, boolean> = {
      empresa: Boolean(segmento.trim()) || Boolean(etapas.empresa),
      whatsapp: Boolean(auto?.whatsapp || etapas.whatsapp),
      agente: Boolean(auto?.agente || etapas.agente),
      agenda: Boolean(auto?.agenda || etapas.agenda),
      funil: Boolean(auto?.funil && etapas.funil),
      equipe: Boolean(auto?.equipe || etapas.equipe),
    }
    return resultado
  }, [auto, etapas, segmento])

  const totalConcluidas = CHAVES.filter((chave) => concluidas[chave]).length
  const percentual = Math.round((totalConcluidas / CHAVES.length) * 100)
  const concluido = progresso?.status === "concluido"

  const salvar = useMutation({
    mutationFn: async (novasEtapas: Etapas) => {
      const todas = CHAVES.every((chave) => concluidas[chave] || novasEtapas[chave])
      const { error } = await supabase.from("onboarding_progress").upsert(
        {
          workspace_id: workspaceId,
          assisted: assistido,
          responsible_user_id: assistido ? usuario?.id ?? null : null,
          company_segment: segmento.trim() || null,
          steps: novasEtapas,
          status: todas ? "concluido" : "em_andamento",
          completed_at: todas ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "workspace_id" }
      )
      if (error) throw error
      return todas
    },
    onSuccess: (todas) => {
      toast({
        title: todas ? "Onboarding concluído!" : "Progresso salvo.",
      })
      queryClient.invalidateQueries({ queryKey: ["onboarding"] })
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao salvar onboarding",
        description: erro.message || "Tente novamente.",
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
        company: segmento.trim() || "Empresa de teste",
        role: "",
        source: "Onboarding Fluana",
        status: "new",
        observacao: "Lead criado pelo checklist de onboarding. Pode excluir.",
      })
      if (error) throw error
    },
    onSuccess: () => {
      toast({ title: "Lead de teste criado no funil." })
      queryClient.invalidateQueries({ queryKey: ["leads"] })
      const novas = { ...etapas, funil: true }
      setEtapas(novas)
      salvar.mutate(novas)
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao criar lead de teste",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  function alternar(chave: string) {
    const novas = { ...etapas, [chave]: !etapas[chave] }
    setEtapas(novas)
    salvar.mutate(novas)
  }

  const itens = [
    {
      chave: "empresa",
      rotulo: "Dados da empresa e segmento",
      detalhe: "Conte o que sua empresa faz para a IA falar certo.",
      acao: (
        <Input
          value={segmento}
          disabled={!podeEditar}
          onChange={(e) => setSegmento(e.target.value)}
          onBlur={() => salvar.mutate(etapas)}
          placeholder="Ex.: clínica odontológica em São Paulo"
          className="mt-2 h-9 text-xs"
        />
      ),
    },
    {
      chave: "whatsapp",
      rotulo: "Conectar o WhatsApp",
      detalhe: "Vincule o número e teste o envio/recebimento.",
      href: "#conexoes",
      icone: MessageCircle,
    },
    {
      chave: "agente",
      rotulo: "Criar o agente de IA",
      detalhe: "Nome, tom, horário e base de conhecimento (cole seus textos).",
      href: "/agentes",
      icone: Send,
    },
    {
      chave: "agenda",
      rotulo: "Agenda e especialista",
      detalhe: "Disponibilidade semanal para a IA agendar sem conflito.",
      href: "/calendario",
      icone: CalendarCheck,
    },
    {
      chave: "funil",
      rotulo: "Funil padrão e lead de teste",
      detalhe: "Crie o primeiro lead para ver o fluxo funcionando.",
      icone: ListChecks,
      acao: podeEditar ? (
        <Button
          size="sm"
          variant="outline"
          className="mt-2 h-7 text-xs"
          onClick={() => criarLeadTeste.mutate()}
          disabled={criarLeadTeste.isPending}
        >
          Criar lead de teste
        </Button>
      ) : undefined,
    },
    {
      chave: "equipe",
      rotulo: "Convidar a equipe",
      detalhe: "Respeitando o limite de usuários do seu plano.",
      href: "/equipe",
      icone: Users,
    },
  ]

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <ListChecks className="h-4 w-4 text-primary" />
          Implantação {assistido ? "assistida" : "guiada"}
        </CardTitle>
        <Badge variant={concluido ? "default" : "secondary"} className="text-[10px]">
          {concluido ? "Concluído" : `${percentual}%`}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="h-2 rounded-full bg-slate-100">
          <div
            className="h-2 rounded-full bg-gradient-to-r from-violet-600 via-pink-500 to-orange-400"
            style={{ width: `${percentual}%` }}
          />
        </div>
        <div className="space-y-1">
          {itens.map((item) => {
            const feita = Boolean(concluidas[item.chave])
            return (
              <div
                key={item.chave}
                className={`flex items-start gap-3 rounded-xl border p-3 ${
                  feita ? "border-emerald-200 bg-emerald-50/40" : "border-slate-200"
                }`}
              >
                <button
                  type="button"
                  disabled={!podeEditar}
                  onClick={() => alternar(item.chave)}
                  className="mt-0.5 shrink-0"
                  title={feita ? "Desmarcar etapa" : "Marcar como concluída"}
                >
                  {feita ? (
                    <Check className="h-5 w-5 text-emerald-600" />
                  ) : (
                    <Circle className="h-5 w-5 text-slate-300" />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900">{item.rotulo}</p>
                  <p className="text-xs text-slate-500">{item.detalhe}</p>
                  {item.href && !feita && (
                    <Link
                      href={item.href}
                      className="mt-1 inline-block text-xs font-semibold text-primary hover:underline"
                    >
                      Configurar agora
                    </Link>
                  )}
                  {item.acao}
                </div>
              </div>
            )
          })}
        </div>
        <p className="text-[11px] text-slate-400">
          {assistido
            ? "Implantação assistida: um responsável da Fluana acompanha cada etapa com você."
            : "Onboarding guiado do plano Essencial: pode parar e continuar depois — o progresso fica salvo."}
        </p>
      </CardContent>
    </Card>
  )
}
