"use client"

import { useEffect, useState } from "react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { createClient } from "@/lib/supabase/client"
import { Lead, Interaction, InteractionType, LeadStatus } from "@/types/database"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useToast } from "@/hooks/use-toast"
import { formatDistanceToNow } from "date-fns"
import { ptBR } from "date-fns/locale"
import {
  Phone,
  Mail,
  Calendar,
  FileText,
  ExternalLink,
  Pencil,
  Trash2,
  Copy,
  PhoneCall,
  MessageCircle,
  CheckCircle2,
} from "lucide-react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  interactionSchema,
  type InteractionFormData,
} from "@/lib/validations/interaction"
import {
  leadSchema,
  type LeadFormData,
} from "@/lib/validations/lead"
import { STATUS_LABELS } from "@/lib/labels"
import { formatBRL, formatPhone } from "@/lib/utils"
import { TagPicker } from "@/components/crm/tag-picker"
import { useTagsDosLeads } from "@/hooks/use-tags"
import { FollowUpsDoLead } from "@/components/crm/follow-ups"
import { LeadCalls } from "@/components/crm/lead-calls"
import { useStageHistory } from "@/hooks/use-acompanhamento"
import { useEquipe } from "@/hooks/use-equipe"
import { usePlano } from "@/hooks/use-plano"
import {
  MOTIVOS_PERDA,
  labelMotivoPerda,
} from "@/lib/labels"

interface LeadDetailsSheetProps {
  leadId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

const interactionIcons = {
  call: Phone,
  email: Mail,
  meeting: Calendar,
  note: FileText,
}

const interactionLabels = {
  call: "Ligação",
  email: "Email",
  meeting: "Reunião",
  note: "Nota",
}

const STATUS_OPTIONS: LeadStatus[] = [
  "new",
  "contacted",
  "negotiation",
  "closed",
  "lost",
]

function siteUrl(site: string): string {
  return site.startsWith("http://") || site.startsWith("https://")
    ? site
    : `https://${site}`
}

export function LeadDetailsSheet({
  leadId,
  open,
  onOpenChange,
}: LeadDetailsSheetProps) {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const supabase = createClient()
  const [editando, setEditando] = useState(false)
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false)
  const [ligandoIA, setLigandoIA] = useState(false)
  const [chamandoWhats, setChamandoWhats] = useState(false)
  const [formatoWhatsLead, setFormatoWhatsLead] = useState<"texto" | "audio">("texto")
  const { rows: tagsDosLeads, atribuir } = useTagsDosLeads()
  const { ultimoPorLead } = useStageHistory()
  const { membros, podeEditar, podeGerenciar, usuario } = useEquipe()
  const { data: planoData } = usePlano()
  const vozBloqueadaPorPlano = Boolean(planoData?.plano && !planoData.plano.supports_voice)

  const { data: lead, isLoading } = useQuery({
    queryKey: ["lead", leadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leads")
        .select("*")
        .eq("id", leadId)
        .single()

      if (error) throw error
      return data as unknown as Lead
    },
    enabled: open && !!leadId,
  })

  const { data: interactions = [] } = useQuery({
    queryKey: ["interactions", leadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("interactions")
        .select("*")
        .eq("lead_id", leadId)
        .order("created_at", { ascending: false })

      if (error) throw error
      return (data || []) as unknown as Interaction[]
    },
    enabled: open && !!leadId,
  })

  // Formulário de interações
  const {
    register: registerInteraction,
    handleSubmit: submitInteraction,
    formState: { errors: errosInteracao, isSubmitting: enviandoInteracao },
    reset: resetInteraction,
    setValue: setInteractionValue,
    watch: watchInteraction,
  } = useForm<InteractionFormData>({
    resolver: zodResolver(interactionSchema),
    defaultValues: {
      lead_id: leadId,
      type: "note",
    },
  })

  const interactionType = watchInteraction("type")

  // Formulário de edição do lead
  const {
    register: registerLead,
    handleSubmit: submitLead,
    formState: { errors: errosLead, isSubmitting: salvandoLead },
    reset: resetLead,
    setValue: setLeadValue,
    watch: watchLead,
  } = useForm<LeadFormData>({
    resolver: zodResolver(leadSchema),
    defaultValues: {
      name: "",
      email: "",
      phone: "",
      company: "",
      role: "",
      source: "",
      status: "new",
      value: 0,
      observacao: "",
      cidade: "",
      segmento: "",
      site: "",
      lost_reason: "",
      expected_close_date: "",
      assigned_to: "",
      campaign_id: "",
      campaign_name: "",
      ad_id: "",
      ad_title: "",
    },
  })

  const statusSelecionado = watchLead("status")

  useEffect(() => {
    setEditando(false)
    setConfirmandoExclusao(false)
  }, [leadId, open])

  useEffect(() => {
    if (!lead) return
    resetLead({
      name: lead.name,
      email: lead.email || "",
      phone: lead.phone || "",
      company: lead.company,
      role: lead.role || "",
      source: lead.source,
      status: lead.status,
      value: Number(lead.value) || 0,
      observacao: lead.observacao || "",
      cidade: lead.cidade || "",
      segmento: lead.segmento || "",
      site: lead.site || "",
      lost_reason: lead.lost_reason || "",
      expected_close_date: lead.expected_close_date || "",
      assigned_to: lead.assigned_to || "",
      campaign_id: lead.campaign_id || "",
      campaign_name: lead.campaign_name || "",
      ad_id: lead.ad_id || "",
      ad_title: lead.ad_title || "",
    })
  }, [lead, resetLead])

  const criarInteracaoMutation = useMutation({
    mutationFn: async (data: InteractionFormData) => {
      const { error } = await supabase.from("interactions").insert(data)
      if (error) throw error
    },
    onSuccess: () => {
      toast({
        title: "Sucesso!",
        description: "Interação adicionada com sucesso.",
      })
      queryClient.invalidateQueries({ queryKey: ["interactions", leadId] })
      queryClient.invalidateQueries({ queryKey: ["interaction-counts"] })
      resetInteraction()
    },
    onError: (error: any) => {
      toast({
        title: "Erro",
        description: error.message || "Erro ao adicionar interação",
        variant: "destructive",
      })
    },
  })

  const salvarLeadMutation = useMutation({
    mutationFn: async (data: LeadFormData) => {
      const { error } = await supabase.from("leads")
        .update({
          ...data,
          value: Number(data.value) || 0,
        })
        .eq("id", leadId)

      if (error) throw error
    },
    onSuccess: () => {
      toast({ title: "Lead atualizado com sucesso." })
      queryClient.invalidateQueries({ queryKey: ["leads"] })
      queryClient.invalidateQueries({ queryKey: ["lead", leadId] })
      setEditando(false)
    },
    onError: (error: any) => {
      toast({
        title: "Erro ao salvar",
        description: error.message || "Tente novamente.",
        variant: "destructive",
      })
    },
  })

  const alternarQualificacaoMutation = useMutation({
    mutationFn: async (qualificado: boolean) => {
      const { error } = await supabase
        .from("leads")
        .update({ qualified: qualificado })
        .eq("id", leadId)
      if (error) throw error
    },
    onSuccess: (_dados, qualificado) => {
      toast({
        title: qualificado ? "Lead marcado como qualificado." : "Qualificação removida.",
      })
      queryClient.invalidateQueries({ queryKey: ["leads"] })
      queryClient.invalidateQueries({ queryKey: ["lead", leadId] })
      queryClient.invalidateQueries({ queryKey: ["lead-events", leadId] })
    },
    onError: (error: any) =>
      toast({
        title: "Erro ao atualizar qualificação",
        description: error.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  const duplicarLeadMutation = useMutation({
    mutationFn: async () => {
      if (!lead) throw new Error("Lead não carregado")
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) throw new Error("Usuário não autenticado")

      const { data: novo, error } = await supabase.from("leads")
        .insert({
          user_id: user.id,
          name: `${lead.name} (cópia)`,
          email: lead.email || "",
          phone: lead.phone || "",
          company: lead.company,
          role: lead.role || "",
          source: lead.source,
          status: "new",
          value: Number(lead.value) || 0,
          cidade: lead.cidade || null,
          segmento: lead.segmento || null,
          site: lead.site || null,
          observacao: lead.observacao || null,
          pipeline_id: lead.pipeline_id || null,
          assigned_to: lead.assigned_to || null,
          expected_close_date: lead.expected_close_date || null,
          campaign_id: lead.campaign_id || null,
          campaign_name: lead.campaign_name || null,
          adset_id: lead.adset_id || null,
          adset_name: lead.adset_name || null,
          ad_id: lead.ad_id || null,
          ad_name: lead.ad_name || null,
          ad_title: lead.ad_title || null,
          ad_description: lead.ad_description || null,
          ad_source: lead.ad_source || null,
        })
        .select("id")
        .single()

      if (error) throw error

      if (idsTagsLead.length) {
        const { error: erroTags } = await supabase.from("lead_tags").insert(
          idsTagsLead.map((tag_id) => ({
            lead_id: novo.id,
            tag_id,
            user_id: user.id,
          }))
        )
        if (erroTags) throw erroTags
      }
    },
    onSuccess: () => {
      toast({ title: "Lead duplicado." })
      queryClient.invalidateQueries({ queryKey: ["leads"] })
      queryClient.invalidateQueries({ queryKey: ["lead-tags"] })
    },
    onError: (error: any) =>
      toast({
        title: "Erro ao duplicar",
        description: error.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  const excluirLeadMutation = useMutation({
    mutationFn: async () => {
      const resposta = await fetch(`/api/leads/${encodeURIComponent(leadId)}`, {
        method: "DELETE",
      })
      const dados = await resposta.json().catch(() => null)
      if (!resposta.ok) {
        throw new Error(dados?.erro || "Não foi possível excluir o lead.")
      }
    },
    onSuccess: () => {
      toast({
        title: "Lead excluído.",
        description: "Registros vinculados e gravações foram eliminados.",
      })
      queryClient.invalidateQueries({ queryKey: ["leads"] })
      queryClient.invalidateQueries({ queryKey: ["interaction-counts"] })
      queryClient.invalidateQueries({ queryKey: ["conversas"] })
      queryClient.invalidateQueries({ queryKey: ["agendamentos"] })
      queryClient.invalidateQueries({ queryKey: ["leads-opcoes-conversa"] })
      queryClient.invalidateQueries({ queryKey: ["leads-opcoes-agenda"] })
      queryClient.invalidateQueries({ queryKey: ["conversao"] })
      queryClient.removeQueries({ queryKey: ["lead", leadId] })
      setConfirmandoExclusao(false)
      onOpenChange(false)
    },
    onError: (error: any) => {
      toast({
        title: "Erro ao excluir",
        description: error.message || "Tente novamente.",
        variant: "destructive",
      })
    },
  })

  if (isLoading) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent>
          <div className="flex items-center justify-center h-full">
            <p className="text-slate-500">Carregando...</p>
          </div>
        </SheetContent>
      </Sheet>
    )
  }

  if (!lead) return null

  async function ligarComIA() {
    if (!lead?.phone || ligandoIA) return
    setLigandoIA(true)
    try {
      const resposta = await fetch("/api/voice/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: [leadId], formato: formatoWhatsLead }),
      })
      const dados = await resposta.json().catch(() => null)
      if (!resposta.ok || !dados?.ok || Number(dados?.enviados) === 0) {
        throw new Error(dados?.erro || "Nenhuma ligação foi enfileirada")
      }
      toast({
        title: "Ligação com IA enfileirada",
        description: `A Sofia vai ligar para ${lead.phone} em instantes.`,
      })
      queryClient.invalidateQueries({ queryKey: ["lead-calls", leadId] })
    } catch (erro) {
      toast({
        title: "Erro ao ligar",
        description: erro instanceof Error ? erro.message : "Tente novamente.",
        variant: "destructive",
      })
    } finally {
      setLigandoIA(false)
    }
  }

  async function chamarNoWhatsApp() {
    if (!lead?.phone || chamandoWhats) return
    setChamandoWhats(true)
    try {
      const resposta = await fetch("/api/whatsapp/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: [leadId], formato: formatoWhatsLead }),
      })
      const dados = await resposta.json().catch(() => null)
      if (!resposta.ok || !dados?.ok || Number(dados?.enviados) === 0) {
        throw new Error(dados?.erro || "Nenhuma mensagem foi enviada")
      }
      toast({
        title: "Conversa iniciada no WhatsApp",
        description: `A Sofia vai falar com ${lead.name} agora. Acompanhe em Conversas.`,
      })
      queryClient.invalidateQueries({ queryKey: ["leads"] })
      queryClient.invalidateQueries({ queryKey: ["lead", leadId] })
      queryClient.invalidateQueries({ queryKey: ["conversas"] })
      queryClient.invalidateQueries({ queryKey: ["interactions", leadId] })
    } catch (erro) {
      toast({
        title: "Erro ao chamar no WhatsApp",
        description: erro instanceof Error ? erro.message : "Tente novamente.",
        variant: "destructive",
      })
    } finally {
      setChamandoWhats(false)
    }
  }

  const idsTagsLead = tagsDosLeads
    .filter((row) => row.lead_id === leadId)
    .map((row) => row.tag_id)

  const referenciaEstagio = ultimoPorLead[leadId]?.created_at ?? lead.created_at
  const diasNoEstagio = Math.max(
    0,
    Math.floor((Date.now() - new Date(referenciaEstagio).getTime()) / 86_400_000)
  )

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{lead.name}</SheetTitle>
          <SheetDescription>
            Detalhes do lead e histórico de interações
          </SheetDescription>
          <div className="flex flex-wrap gap-2 pt-2">
            {!editando && podeEditar && (
              <>
                {lead.phone && (
                  <Button
                    size="sm"
                    onClick={ligarComIA}
                    disabled={ligandoIA || vozBloqueadaPorPlano}
                    title={vozBloqueadaPorPlano ? "Módulo de voz no plano Profissional" : undefined}
                  >
                    <PhoneCall className="mr-1 h-4 w-4" />
                    {vozBloqueadaPorPlano ? "Voz no plano Profissional" : ligandoIA ? "Ligando..." : "Ligar com IA"}
                  </Button>
                )}
                {lead.phone && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={chamarNoWhatsApp}
                    disabled={chamandoWhats}
                  >
                    <MessageCircle className="mr-1 h-4 w-4 text-emerald-600" />
                    {chamandoWhats ? "Enviando..." : "Chamar no WhatsApp"}
                  </Button>
                )}
                {lead.phone && (
                  <Select value={formatoWhatsLead} onValueChange={(v) => setFormatoWhatsLead(v as "texto" | "audio")}>
                    <SelectTrigger className="w-[104px]" aria-label="Formato da mensagem">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="texto">Texto</SelectItem>
                      <SelectItem value="audio">Áudio</SelectItem>
                    </SelectContent>
                  </Select>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setEditando(true)}
                >
                  <Pencil className="mr-1 h-4 w-4" />
                  Editar
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => duplicarLeadMutation.mutate()}
                  disabled={duplicarLeadMutation.isPending}
                >
                  <Copy className="mr-1 h-4 w-4" />
                  Duplicar
                </Button>
                <Button
                  variant={lead.qualified ? "outline" : "secondary"}
                  size="sm"
                  onClick={() =>
                    alternarQualificacaoMutation.mutate(!lead.qualified)
                  }
                  disabled={alternarQualificacaoMutation.isPending}
                >
                  <CheckCircle2 className="mr-1 h-4 w-4" />
                  {lead.qualified ? "Remover qualificação" : "Marcar qualificado"}
                </Button>
              </>
            )}
            {podeGerenciar && (
              !confirmandoExclusao ? (
                <Button
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={() => setConfirmandoExclusao(true)}
              >
                <Trash2 className="mr-1 h-4 w-4" />
                Excluir
              </Button>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={excluirLeadMutation.isPending}
                  onClick={() => excluirLeadMutation.mutate()}
                >
                  {excluirLeadMutation.isPending ? "Excluindo..." : "Confirmar exclusão"}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmandoExclusao(false)}
                >
                  Cancelar
                </Button>
              </div>
              )
            )}
          </div>
        </SheetHeader>

        <ScrollArea className="h-[calc(100vh-160px)] mt-6">
          <div className="space-y-6 pr-4">
            {/* Lead Info — leitura */}
            {!editando && (
              <Card>
                <CardContent className="pt-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Label className="text-xs text-slate-500">Email</Label>
                      {lead.email ? (
                        <a
                          href={`mailto:${lead.email}`}
                          className="flex items-center gap-1 text-sm font-medium text-primary break-all hover:underline"
                        >
                          <Mail className="h-3 w-3 shrink-0" />
                          {lead.email}
                        </a>
                      ) : (
                        <p className="text-sm font-medium">—</p>
                      )}
                    </div>
                    <div>
                      <Label className="text-xs text-slate-500">Telefone</Label>
                      {lead.phone ? (
                        <a
                          href={`tel:${lead.phone}`}
                          className="flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                        >
                          <Phone className="h-3 w-3 shrink-0" />
                          {lead.phone}
                        </a>
                      ) : (
                        <p className="text-sm font-medium">—</p>
                      )}
                    </div>
                    <div>
                      <Label className="text-xs text-slate-500">Empresa</Label>
                      <p className="text-sm font-medium break-words">{lead.company}</p>
                    </div>
                    <div>
                      <Label className="text-xs text-slate-500">Cargo</Label>
                      <p className="text-sm font-medium break-words">{lead.role || "—"}</p>
                    </div>
                    <div>
                      <Label className="text-xs text-slate-500">Status</Label>
                      <Badge className="mt-1">{STATUS_LABELS[lead.status]}</Badge>
                    </div>
                    <div>
                      <Label className="text-xs text-slate-500">Valor</Label>
                      <p className="text-sm font-semibold text-slate-900">
                        {formatBRL(lead.value)}
                      </p>
                    </div>
                    <div>
                      <Label className="text-xs text-slate-500">Neste estágio</Label>
                      <p className="text-sm font-medium">
                        {diasNoEstagio} dia(s)
                      </p>
                    </div>
                    <div>
                      <Label className="text-xs text-slate-500">Previsão de fechamento</Label>
                      <p className="text-sm font-medium">
                        {lead.expected_close_date
                          ? new Date(lead.expected_close_date).toLocaleDateString("pt-BR")
                          : "—"}
                      </p>
                    </div>
                    {lead.status === "lost" && (
                      <div>
                        <Label className="text-xs text-slate-500">Motivo da perda</Label>
                        <p className="text-sm font-medium">
                          {labelMotivoPerda(lead.lost_reason)}
                        </p>
                      </div>
                    )}
                    <div>
                      <Label className="text-xs text-slate-500">Origem</Label>
                      <p className="text-sm font-medium break-words">{lead.source}</p>
                    </div>
                    <div>
                      <Label className="text-xs text-slate-500">Qualificação</Label>
                      <p className="mt-1">
                        <Badge
                          variant={lead.qualified ? "default" : "outline"}
                          className="text-xs"
                        >
                          {lead.qualified ? "Qualificado" : "Não qualificado"}
                        </Badge>
                      </p>
                    </div>
                    {(lead.campaign_name || lead.campaign_id) && (
                      <div>
                        <Label className="text-xs text-slate-500">Campanha</Label>
                        <p className="text-sm font-medium break-words">
                          {lead.campaign_name || lead.campaign_id}
                        </p>
                      </div>
                    )}
                    {(lead.ad_title || lead.ad_id) && (
                      <div>
                        <Label className="text-xs text-slate-500">Anúncio</Label>
                        <p className="text-sm font-medium break-words">
                          {lead.ad_title || lead.ad_id}
                        </p>
                      </div>
                    )}
                    <div>
                      <Label className="text-xs text-slate-500">Responsável</Label>
                      <p className="text-sm font-medium break-words">
                        {membros.find((membro) => membro.user_id === lead.assigned_to)?.email ||
                          (lead.assigned_to === usuario?.id
                            ? (usuario?.email ?? "—")
                            : "—")}
                      </p>
                    </div>
                    <div>
                      <Label className="text-xs text-slate-500">Cidade/UF</Label>
                      <p className="text-sm font-medium break-words">{lead.cidade || "—"}</p>
                    </div>
                    <div>
                      <Label className="text-xs text-slate-500">Segmento</Label>
                      <p className="text-sm font-medium break-words">{lead.segmento || "—"}</p>
                    </div>
                    <div className="sm:col-span-2">
                      <Label className="text-xs text-slate-500">Site</Label>
                      {lead.site ? (
                        <a
                          href={siteUrl(lead.site)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 text-sm font-medium text-primary break-all hover:underline"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" />
                          {lead.site}
                        </a>
                      ) : (
                        <p className="text-sm font-medium">—</p>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Lead Info — edição */}
            {editando && (
              <Card>
                <CardContent className="pt-6">
                  <form
                    onSubmit={submitLead((dados) => salvarLeadMutation.mutate(dados))}
                    className="space-y-4"
                  >
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="edit-name">Nome *</Label>
                        <Input id="edit-name" {...registerLead("name")} />
                        {errosLead.name && (
                          <p className="text-sm text-destructive">{errosLead.name.message}</p>
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="edit-company">Empresa *</Label>
                        <Input id="edit-company" {...registerLead("company")} />
                        {errosLead.company && (
                          <p className="text-sm text-destructive">{errosLead.company.message}</p>
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="edit-email">Email</Label>
                        <Input id="edit-email" type="email" {...registerLead("email")} />
                        {errosLead.email && (
                          <p className="text-sm text-destructive">{errosLead.email.message}</p>
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="edit-phone">Telefone</Label>
                        <Input id="edit-phone" {...registerLead("phone")} placeholder="Somente dígitos" />
                        {errosLead.phone && (
                          <p className="text-sm text-destructive">{errosLead.phone.message}</p>
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="edit-role">Cargo</Label>
                        <Input id="edit-role" {...registerLead("role")} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="edit-source">Origem *</Label>
                        <Input id="edit-source" {...registerLead("source")} />
                        {errosLead.source && (
                          <p className="text-sm text-destructive">{errosLead.source.message}</p>
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="edit-responsavel">Responsável</Label>
                        <Select
                          value={watchLead("assigned_to") || "nenhum"}
                          onValueChange={(v) =>
                            setLeadValue("assigned_to", v === "nenhum" ? "" : v)
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Sem responsável" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="nenhum">Sem responsável</SelectItem>
                            {membros
                              .filter((membro) => membro.active)
                              .map((membro) => (
                                <SelectItem key={membro.user_id} value={membro.user_id}>
                                  {membro.email || "Sem e-mail"}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="edit-status">Status</Label>
                        <Select
                          value={statusSelecionado}
                          onValueChange={(v) =>
                            setLeadValue("status", v as LeadStatus)
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {STATUS_OPTIONS.map((status) => (
                              <SelectItem key={status} value={status}>
                                {STATUS_LABELS[status]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="edit-value">Valor (R$)</Label>
                        <Input
                          id="edit-value"
                          type="number"
                          step="0.01"
                          {...registerLead("value", { valueAsNumber: true })}
                        />
                        {errosLead.value && (
                          <p className="text-sm text-destructive">{errosLead.value.message}</p>
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="edit-previsao">Previsão de fechamento</Label>
                        <Input
                          id="edit-previsao"
                          type="date"
                          {...registerLead("expected_close_date")}
                        />
                      </div>
                      {statusSelecionado === "lost" && (
                        <div className="space-y-2 sm:col-span-2">
                          <Label htmlFor="edit-motivo">Motivo da perda</Label>
                          <Select
                            value={watchLead("lost_reason") ?? ""}
                            onValueChange={(v) =>
                              setLeadValue("lost_reason", v)
                            }
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Selecione" />
                            </SelectTrigger>
                            <SelectContent>
                              {MOTIVOS_PERDA.map((motivo) => (
                                <SelectItem key={motivo.value} value={motivo.value}>
                                  {motivo.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      <div className="space-y-2">
                        <Label htmlFor="edit-campaign-name">Campanha (atribuição)</Label>
                        <Input
                          id="edit-campaign-name"
                          {...registerLead("campaign_name")}
                          placeholder="Nome da campanha no anúncio"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="edit-campaign-id">ID da campanha</Label>
                        <Input
                          id="edit-campaign-id"
                          {...registerLead("campaign_id")}
                          placeholder="Opcional"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="edit-ad-title">Título do anúncio</Label>
                        <Input id="edit-ad-title" {...registerLead("ad_title")} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="edit-ad-id">ID do anúncio</Label>
                        <Input id="edit-ad-id" {...registerLead("ad_id")} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="edit-cidade">Cidade/UF</Label>
                        <Input id="edit-cidade" {...registerLead("cidade")} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="edit-segmento">Segmento</Label>
                        <Input id="edit-segmento" {...registerLead("segmento")} />
                      </div>
                      <div className="space-y-2 sm:col-span-2">
                        <Label htmlFor="edit-site">Site</Label>
                        <Input id="edit-site" {...registerLead("site")} />
                      </div>
                      <div className="space-y-2 sm:col-span-2">
                        <Label htmlFor="edit-obs">Observação</Label>
                        <Textarea id="edit-obs" {...registerLead("observacao")} />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" disabled={salvandoLead}>
                        {salvandoLead ? "Salvando..." : "Salvar alterações"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setEditando(false)}
                      >
                        Cancelar
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}

            {/* Etiquetas */}
            <Card>
              <CardContent className="pt-6 space-y-3">
                <h4 className="font-semibold">Etiquetas</h4>
                <TagPicker
                  readOnly={!podeEditar}
                  value={idsTagsLead}
                  onChange={(ids) =>
                    atribuir.mutate(
                      { leadId, ids },
                      {
                        onError: (error: any) =>
                          toast({
                            title: "Erro ao atualizar etiquetas",
                            description: error.message || "Tente novamente.",
                            variant: "destructive",
                          }),
                      }
                    )
                  }
                />
              </CardContent>
            </Card>

            {/* Resumo da IA */}
            {(lead.ai_summary || (lead.ai_data && Object.keys(lead.ai_data).length > 0)) && (
              <Card className="border-emerald-200 bg-emerald-50/40">
                <CardContent className="space-y-2 pt-6">
                  <h4 className="font-semibold text-emerald-900">Resumo da IA</h4>
                  {lead.ai_summary && (
                    <p className="text-sm text-slate-700 whitespace-pre-line">
                      {lead.ai_summary}
                    </p>
                  )}
                  {lead.ai_data && Object.keys(lead.ai_data).length > 0 && (
                    <dl className="grid grid-cols-1 gap-1 text-xs sm:grid-cols-2">
                      {Object.entries(lead.ai_data).map(([chave, valor]) => (
                        <div
                          key={chave}
                          className="flex gap-2 rounded-md bg-white/70 px-2 py-1"
                        >
                          <dt className="font-semibold capitalize text-slate-500">
                            {chave.replace(/_/g, " ")}:
                          </dt>
                          <dd className="min-w-0 break-words text-slate-800">
                            {typeof valor === "object"
                              ? JSON.stringify(valor)
                              : String(valor)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Contato do responsável */}
            {(lead.contact_name ||
              lead.contact_phone ||
              lead.contact_role ||
              lead.contact_notes) && (
              <Card className="border-amber-200 bg-amber-50/40">
                <CardContent className="space-y-2 pt-6">
                  <h4 className="font-semibold text-amber-900">
                    Contato do responsável
                  </h4>
                  <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                    <div>
                      <p className="text-xs text-slate-500">Nome</p>
                      <p className="font-medium">{lead.contact_name || "—"}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Telefone</p>
                      <p className="font-medium">
                        {lead.contact_phone
                          ? formatPhone(lead.contact_phone)
                          : "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Cargo</p>
                      <p className="font-medium">{lead.contact_role || "—"}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Setor</p>
                      <p className="font-medium">{lead.contact_sector || "—"}</p>
                    </div>
                    {lead.contact_notes && (
                      <div className="sm:col-span-2">
                        <p className="text-xs text-slate-500">Observação</p>
                        <p className="whitespace-pre-line font-medium">
                          {lead.contact_notes}
                        </p>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Ligações IA */}
            <LeadCalls leadId={leadId} />

            {/* Follow-ups */}
            <Card>
              <CardContent className="pt-6 space-y-3">
                <h4 className="font-semibold">Follow-ups</h4>
                <FollowUpsDoLead leadId={leadId} readOnly={!podeEditar} />
              </CardContent>
            </Card>

            {/* Observação */}
            {!editando && lead.observacao && (
              <Card>
                <CardContent className="pt-6">
                  <Label className="text-xs text-slate-500">Observação</Label>
                  <p className="text-sm text-slate-700 mt-1 whitespace-pre-line break-words">
                    {lead.observacao}
                  </p>
                </CardContent>
              </Card>
            )}

            {/* Interactions Timeline */}
            <div>
              <h3 className="text-lg font-semibold mb-4">
                Histórico de Interações ({interactions.length})
              </h3>
              <div className="space-y-4">
                {interactions.map((interaction) => {
                  const Icon = interactionIcons[interaction.type]
                  const timeAgo = formatDistanceToNow(
                    new Date(interaction.created_at),
                    { addSuffix: true, locale: ptBR }
                  )

                  return (
                    <div key={interaction.id} className="flex gap-4">
                      <div className="flex-shrink-0">
                        <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                          <Icon className="h-5 w-5 text-primary" />
                        </div>
                      </div>
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm">
                            {interactionLabels[interaction.type]}
                          </span>
                          <span className="text-xs text-slate-500">{timeAgo}</span>
                        </div>
                        <p className="text-sm text-slate-700">{interaction.content}</p>
                      </div>
                    </div>
                  )
                })}
                {interactions.length === 0 && (
                  <p className="text-sm text-slate-500 text-center py-8">
                    Nenhuma interação registrada ainda
                  </p>
                )}
              </div>
            </div>

            {/* Add Interaction Form */}
            <Card className={podeEditar ? "" : "hidden"}>
              <CardContent className="pt-6">
                <h4 className="font-semibold mb-4">Adicionar Interação</h4>
                <form
                  onSubmit={submitInteraction((dados) =>
                    criarInteracaoMutation.mutate(dados)
                  )}
                  className="space-y-4"
                >
                  <div className="space-y-2">
                    <Label htmlFor="type">Tipo</Label>
                    <Select
                      value={interactionType}
                      onValueChange={(value) =>
                        setInteractionValue("type", value as InteractionType)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="call">Ligação</SelectItem>
                        <SelectItem value="email">Email</SelectItem>
                        <SelectItem value="meeting">Reunião</SelectItem>
                        <SelectItem value="note">Nota</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="content">Conteúdo *</Label>
                    <Input
                      id="content"
                      {...registerInteraction("content")}
                      placeholder="Descreva a interação..."
                    />
                    {errosInteracao.content && (
                      <p className="text-sm text-destructive">
                        {errosInteracao.content.message}
                      </p>
                    )}
                  </div>

                  <Button type="submit" disabled={enviandoInteracao} className="w-full">
                    {enviandoInteracao ? "Adicionando..." : "Adicionar Interação"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  )
}
