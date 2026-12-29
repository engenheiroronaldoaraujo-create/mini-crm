"use client"

import { useEffect, useMemo } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createClient } from "@/lib/supabase/client"
import { useEquipe } from "@/hooks/use-equipe"
import type {
  CanalConversa,
  Conversa,
  Mensagem,
  StatusConversa,
} from "@/types/conversas"

export function useConversas() {
  const supabase = useMemo(() => createClient(), [])
  const queryClient = useQueryClient()
  const { workspaceId, usuario } = useEquipe()

  const { data: conversas = [], isLoading } = useQuery({
    queryKey: ["conversas", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase.from("conversations")
        .select(
          "*, leads(id, name, company, phone, whatsapp_lid, status, value, source, assigned_to, campaign_name, ad_title, qualified, ai_summary, ai_next_action, ai_data, ai_mode, last_ai_summary, qualification_data, last_contact_channel)"
        )
        .eq("workspace_id", workspaceId)
        .order("updated_at", { ascending: false })
      if (error) throw error
      return (data || []) as Conversa[]
    },
    enabled: !!workspaceId,
    refetchInterval: 10000,
  })

  useEffect(() => {
    if (!workspaceId) return
    const canal = supabase
      .channel(`conversas-${workspaceId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "conversations",
          filter: `workspace_id=eq.${workspaceId}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["conversas", workspaceId] })
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "conversation_messages",
          filter: `workspace_id=eq.${workspaceId}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["conversas", workspaceId] })
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(canal)
    }
  }, [supabase, workspaceId, queryClient])

  const criar = useMutation({
    mutationFn: async (dados: {
      leadId?: string
      canal: CanalConversa
      contato: string
      instancia?: string
    }) => {
      let contato = (dados.contato ?? "").trim()
      let instancia: string | null = null
      if (dados.canal === "whatsapp") {
        let digitos = contato.replace(/\D/g, "")
        if (digitos.length === 10 || digitos.length === 11) digitos = `55${digitos}`
        if (digitos.length < 12 || digitos.length > 13) {
          throw new Error("Informe um telefone brasileiro válido com DDD.")
        }
        contato = digitos

        const { data: conexao, error: erroConexao } = await supabase
          .from("whatsapp_instances")
          .select("instancia")
          .eq("workspace_id", workspaceId)
          .eq("ativo", true)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle()
        if (erroConexao) throw erroConexao
        if (!conexao?.instancia) {
          throw new Error(
            "Nenhuma instância de WhatsApp ativa. Configure em Implantação antes de criar a conversa."
          )
        }
        instancia = conexao.instancia

        let { data: existente } = await supabase
          .from("conversations")
          .select("*")
          .eq("workspace_id", workspaceId)
          .eq("canal", "whatsapp")
          .eq("contato", contato)
          .eq("instancia", instancia)
          .maybeSingle()
        if (!existente && contato.length >= 10) {
          const { data: porSufixo } = await supabase
            .from("conversations")
            .select("*")
            .eq("workspace_id", workspaceId)
            .eq("canal", "whatsapp")
            .eq("instancia", instancia)
            .ilike("contato", `%${contato.slice(-10)}`)
            .order("updated_at", { ascending: false })
            .limit(1)
            .maybeSingle()
          existente = porSufixo ?? null
        }
        if (existente) return existente as Conversa
      } else if (dados.canal === "manual") {
        // Canal manual é apenas registro local; não há integração de envio.
        contato = contato.slice(0, 200)
      }

      const { data, error } = await supabase.from("conversations")
        .insert({
          workspace_id: workspaceId,
          lead_id: dados.leadId || null,
          canal: dados.canal,
          contato,
          instancia,
          status: "aberta",
          responsavel: "ai",
        })
        .select("*")
        .single()
      if (error) throw error
      return data as Conversa
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["conversas"] }),
  })

  const assumir = useMutation({
    mutationFn: async ({ id, para }: { id: string; para: "ai" | "humano" }) => {
      const { data: conversa } = await supabase.from("conversations")
        .select("responsavel")
        .eq("id", id)
        .single()

      const responsavel = para === "ai" ? "ai" : (usuario?.id ?? "ai")
      const { error } = await supabase.from("conversations")
        .update({ responsavel })
        .eq("id", id)
      if (error) throw error

      await supabase.from("conversation_assignments").insert({
        workspace_id: workspaceId,
        conversation_id: id,
        de: conversa?.responsavel ?? "ai",
        para: responsavel,
        motivo: para === "ai" ? "Devolvido à IA" : "Assumido pelo humano",
        created_by: usuario?.id,
      })
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["conversas"] }),
  })

  const alterarStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: StatusConversa }) => {
      const { error } = await supabase.from("conversations")
        .update({ status })
        .eq("id", id)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["conversas"] }),
  })

  const reativarIA = useMutation({
    mutationFn: async ({ leadId }: { leadId: string }) => {
      const resposta = await fetch(`/api/leads/${leadId}/ai-mode`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ai_mode: "active" }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) {
        throw new Error(corpo?.erro || "Falha ao reativar a IA.")
      }
      return corpo
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["conversas"] })
      queryClient.invalidateQueries({ queryKey: ["lead"] })
    },
  })

  return { conversas, isLoading, criar, assumir, alterarStatus, reativarIA }
}

export function useMensagens(conversationId: string | null, workspaceId: string) {
  const supabase = useMemo(() => createClient(), [])
  const queryClient = useQueryClient()

  const { data: mensagens = [], isLoading } = useQuery({
    queryKey: ["mensagens", conversationId],
    queryFn: async () => {
      if (!conversationId) return []
      const { data, error } = await supabase.from("conversation_messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true })
        .limit(500)
      if (error) throw error
      return (data || []) as Mensagem[]
    },
    enabled: !!conversationId,
    refetchInterval: 2500,
  })

  useEffect(() => {
    if (!conversationId || !workspaceId) return
    const canal = supabase
      .channel(`mensagens-${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "conversation_messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["mensagens", conversationId] })
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(canal)
    }
  }, [conversationId, workspaceId, queryClient, supabase])

  const enviar = useMutation({
    mutationFn: async (texto: string) => {
      if (!conversationId) throw new Error("Conversa não selecionada")
      const resposta = await fetch("/api/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, texto }),
      })

      if (!resposta.ok) {
        const dados = await resposta.json().catch(() => null)
        throw new Error(dados?.erro || "Falha ao enviar a mensagem.")
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["mensagens", conversationId] })
      queryClient.invalidateQueries({ queryKey: ["conversas"] })
    },
  })

  return { mensagens, isLoading, enviar }
}
