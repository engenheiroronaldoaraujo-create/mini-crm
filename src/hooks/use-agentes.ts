"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createClient } from "@/lib/supabase/client"
import { useEquipe } from "@/hooks/use-equipe"
import type {
  Agente,
  ConhecimentoAgente,
  TipoAgente,
  VersaoAgente,
} from "@/types/agentes"

export interface NovoAgente {
  nome: string
  tipo: TipoAgente
  modelo: string
  temperatura: number
  system_prompt: string
  canais: string[]
  horario_inicio?: string | null
  horario_fim?: string | null
  limite_min_mes?: number | null
}

export function useAgentes() {
  const supabase = createClient()
  const queryClient = useQueryClient()
  const { workspaceId, usuario } = useEquipe()

  const { data: agentes = [], isLoading } = useQuery({
    queryKey: ["agentes", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase.from("ai_agents")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: true })
      if (error) throw error
      return (data || []) as Agente[]
    },
    enabled: !!workspaceId,
  })

  const criar = useMutation({
    mutationFn: async (dados: NovoAgente) => {
      const { data: agente, error } = await supabase.from("ai_agents")
        .insert({
          workspace_id: workspaceId,
          nome: dados.nome.trim(),
          tipo: dados.tipo,
          modelo: dados.modelo.trim(),
          temperatura: dados.temperatura,
          system_prompt: dados.system_prompt,
          canais: dados.canais,
          horario_inicio: dados.horario_inicio || null,
          horario_fim: dados.horario_fim || null,
          limite_min_mes: dados.limite_min_mes || null,
          ativo: false,
          versao_ativa: 1,
        })
        .select("*")
        .single()
      if (error) throw error

      const { error: erroVersao } = await supabase.from("ai_agent_versions")
        .insert({
          workspace_id: workspaceId,
          agent_id: agente.id,
          versao: 1,
          system_prompt: dados.system_prompt,
          parametros: {
            modelo: dados.modelo,
            temperatura: dados.temperatura,
          },
          motivo: "Versão inicial",
          created_by: usuario?.id,
        })
      if (erroVersao) throw erroVersao
      return agente as Agente
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["agentes"] }),
  })

  const atualizarConfig = useMutation({
    mutationFn: async ({
      id,
      dados,
    }: {
      id: string
      dados: Partial<Agente>
    }) => {
      const { error } = await supabase.from("ai_agents")
        .update(dados)
        .eq("id", id)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["agentes"] }),
  })

  const criarVersao = useMutation({
    mutationFn: async ({
      agente,
      systemPrompt,
      motivo,
    }: {
      agente: Agente
      systemPrompt: string
      motivo: string
    }) => {
      const { data: ultima } = await supabase.from("ai_agent_versions")
        .select("versao")
        .eq("agent_id", agente.id)
        .order("versao", { ascending: false })
        .limit(1)
        .maybeSingle()

      const proxima = (ultima?.versao ?? agente.versao_ativa) + 1
      const { error } = await supabase.from("ai_agent_versions").insert({
        workspace_id: agente.workspace_id,
        agent_id: agente.id,
        versao: proxima,
        system_prompt: systemPrompt,
        parametros: { modelo: agente.modelo, temperatura: agente.temperatura },
        motivo,
        created_by: usuario?.id,
      })
      if (error) throw error
      return proxima
    },
    onSuccess: (_v, variavel) =>
      queryClient.invalidateQueries({ queryKey: ["versoes", variavel.agente.id] }),
  })

  const ativarVersao = useMutation({
    mutationFn: async ({
      agente,
      versao,
    }: {
      agente: Agente
      versao: VersaoAgente
    }) => {
      const { error } = await supabase.from("ai_agents")
        .update({
          system_prompt: versao.system_prompt,
          versao_ativa: versao.versao,
        })
        .eq("id", agente.id)
      if (error) throw error

      await supabase.from("audit_log").insert({
        workspace_id: agente.workspace_id,
        ator: usuario?.id,
        acao: "ativar_versao_prompt",
        entidade: "ai_agent",
        entidade_id: agente.id,
        detalhe: { versao: versao.versao, motivo: versao.motivo },
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["agentes"] })
      queryClient.invalidateQueries({ queryKey: ["versoes"] })
    },
  })

  return { agentes, isLoading, criar, atualizarConfig, criarVersao, ativarVersao }
}

export function useVersoes(agentId: string | null) {
  const supabase = createClient()

  const { data: versoes = [] } = useQuery({
    queryKey: ["versoes", agentId],
    queryFn: async () => {
      if (!agentId) return []
      const { data, error } = await supabase.from("ai_agent_versions")
        .select("*")
        .eq("agent_id", agentId)
        .order("versao", { ascending: false })
      if (error) throw error
      return (data || []) as VersaoAgente[]
    },
    enabled: !!agentId,
  })

  return { versoes }
}

export function useConhecimento(agentId: string | null) {
  const supabase = createClient()
  const queryClient = useQueryClient()
  const { workspaceId } = useEquipe()

  const { data: itens = [] } = useQuery({
    queryKey: ["conhecimento", agentId],
    queryFn: async () => {
      if (!agentId) return []
      const { data, error } = await supabase.from("ai_agent_knowledge")
        .select("*")
        .eq("agent_id", agentId)
        .order("created_at", { ascending: false })
      if (error) throw error
      return (data || []) as ConhecimentoAgente[]
    },
    enabled: !!agentId,
  })

  const criar = useMutation({
    mutationFn: async ({
      titulo,
      conteudo,
    }: {
      titulo: string
      conteudo: string
    }) => {
      if (!agentId) throw new Error("Agente não selecionado")
      const { error } = await supabase.from("ai_agent_knowledge").insert({
        workspace_id: workspaceId,
        agent_id: agentId,
        titulo: titulo.trim(),
        conteudo,
        origem: "manual",
      })
      if (error) throw error
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["conhecimento", agentId] }),
  })

  const excluir = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("ai_agent_knowledge").delete().eq("id", id)
      if (error) throw error
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["conhecimento", agentId] }),
  })

  return { itens, criar, excluir }
}
