"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { createClient } from "@/lib/supabase/client"
import { leadSchema, type LeadFormData } from "@/lib/validations/lead"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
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
import { formatPhone, maskBRLInput, brlMaskToNumber } from "@/lib/utils"
import { TagPicker } from "@/components/crm/tag-picker"
import { useEffect, useState } from "react"
import type { LeadStatus } from "@/types/database"
import { useEquipe } from "@/hooks/use-equipe"

interface NewLeadDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  statusInicial?: LeadStatus
  pipelineId?: string
}

export function NewLeadDialog({
  open,
  onOpenChange,
  statusInicial = "new",
  pipelineId,
}: NewLeadDialogProps) {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const supabase = createClient()
  const { workspaceId } = useEquipe()
  const [phoneValue, setPhoneValue] = useState("")
  const [valueMask, setValueMask] = useState("")
  const [tagsSelecionadas, setTagsSelecionadas] = useState<string[]>([])

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
    setValue,
    watch,
  } = useForm<LeadFormData>({
    resolver: zodResolver(leadSchema),
    defaultValues: {
      status: "new",
      value: 0,
    },
  })

  const status = watch("status")

  useEffect(() => {
    if (open) {
      reset({ status: statusInicial, value: 0 })
      setPhoneValue("")
      setValueMask("")
      setTagsSelecionadas([])
    }
  }, [open, statusInicial, reset])

  const createLeadMutation = useMutation({
    mutationFn: async (data: LeadFormData) => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) throw new Error("Usuário não autenticado")

      const { data: lead, error } = await supabase.from("leads")
        .insert({
          ...data,
          user_id: user.id,
          workspace_id: workspaceId || undefined,
          pipeline_id: pipelineId || undefined,
        })
        .select("id")
        .single()

      if (error) throw error

      if (tagsSelecionadas.length) {
        const { error: erroTags } = await supabase.from("lead_tags").insert(
          tagsSelecionadas.map((tag_id) => ({
            lead_id: lead.id,
            tag_id,
            user_id: user.id,
          }))
        )
        if (erroTags) throw erroTags
      }
    },
    onSuccess: () => {
      toast({
        title: "Sucesso!",
        description: "Lead criado com sucesso.",
      })
      queryClient.invalidateQueries({ queryKey: ["leads"] })
      queryClient.invalidateQueries({ queryKey: ["lead-tags"] })
      reset()
      setPhoneValue("")
      setValueMask("")
      setTagsSelecionadas([])
      onOpenChange(false)
    },
    onError: (error: any) => {
      toast({
        title: "Erro",
        description: error.message || "Erro ao criar lead",
        variant: "destructive",
      })
    },
  })

  const onSubmit = (data: LeadFormData) => {
    createLeadMutation.mutate(data)
  }

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatPhone(e.target.value)
    setPhoneValue(formatted)
    setValue("phone", formatted.replace(/\D/g, ""))
  }

  const handleValueChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const masked = maskBRLInput(e.target.value)
    setValueMask(masked)
    setValue("value", brlMaskToNumber(masked))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle>Novo Lead</DialogTitle>
          <DialogDescription>
            Adicione um novo lead ao seu pipeline
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Nome *</Label>
            <Input
              id="name"
              {...register("name")}
              placeholder="João Silva"
            />
            {errors.name && (
              <p className="text-sm text-destructive">{errors.name.message}</p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="email">Email *</Label>
            <Input
              id="email"
              type="email"
              {...register("email")}
              placeholder="joao@empresa.com"
            />
            {errors.email && (
              <p className="text-sm text-destructive">{errors.email.message}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="phone">Telefone *</Label>
            <Input
              id="phone"
              value={phoneValue}
              onChange={handlePhoneChange}
              placeholder="(11) 99999-9999"
              maxLength={15}
            />
            {errors.phone && (
              <p className="text-sm text-destructive">{errors.phone.message}</p>
            )}
          </div>

          </div>
          <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="company">Empresa *</Label>
            <Input
              id="company"
              {...register("company")}
              placeholder="Empresa XYZ"
            />
            {errors.company && (
              <p className="text-sm text-destructive">
                {errors.company.message}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="role">Cargo *</Label>
            <Input
              id="role"
              {...register("role")}
              placeholder="CEO"
            />
            {errors.role && (
              <p className="text-sm text-destructive">{errors.role.message}</p>
            )}
          </div>

          </div>
          <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="source">Origem *</Label>
            <Input
              id="source"
              {...register("source")}
              placeholder="Website, LinkedIn, etc."
            />
            {errors.source && (
              <p className="text-sm text-destructive">
                {errors.source.message}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="status">Status</Label>
            <Select
              value={status}
              onValueChange={(value) => setValue("status", value as LeadStatus)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="new">Novo</SelectItem>
                <SelectItem value="contacted">Contatado</SelectItem>
                <SelectItem value="negotiation">Em Negociação</SelectItem>
                <SelectItem value="followup">Follow-up Automático</SelectItem>
                <SelectItem value="closed">Fechado</SelectItem>
                <SelectItem value="lost">Perdido</SelectItem>
              </SelectContent>
            </Select>
          </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="value">Valor (R$)</Label>
            <Input
              id="value"
              inputMode="numeric"
              value={valueMask}
              onChange={handleValueChange}
              placeholder="0,00"
            />
            {errors.value && (
              <p className="text-sm text-destructive">{errors.value.message}</p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="cidade">Cidade/UF</Label>
              <Input id="cidade" {...register("cidade")} placeholder="Porto Alegre, RS" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="segmento">Segmento</Label>
              <Input id="segmento" {...register("segmento")} placeholder="HVAC, segurança..." />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="site">Site</Label>
              <Input id="site" {...register("site")} placeholder="https://empresa.com.br" />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="observacao">Observação</Label>
            <Textarea
              id="observacao"
              {...register("observacao")}
              placeholder="Segmento, cidade, sinais de aderência, notas de verificação..."
            />
            {errors.observacao && (
              <p className="text-sm text-destructive">{errors.observacao.message}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label>Etiquetas</Label>
            <TagPicker
              value={tagsSelecionadas}
              onChange={setTagsSelecionadas}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting} className="w-full sm:w-auto">
              {isSubmitting ? "Criando..." : "Criar Lead"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

