"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createClient } from "@/lib/supabase/client"
import { useEquipe } from "@/hooks/use-equipe"
import type { Json } from "@/lib/supabase/database.types"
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
  voice_enabled?: boolean
  voice_reply_mode?: string
  voice_name?: string | null
  voice_speed?: number
  conhecimento?: Array<{ titulo: string; conteudo: string }>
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
          voice_enabled: dados.voice_enabled ?? true,
          voice_reply_mode: dados.voice_reply_mode || "espelhar",
          voice_name: dados.voice_name || null,
          voice_speed: dados.voice_speed || 1,
          ativo: false,
          versao_ativa: 1,
        })
        .select("*")
        .single()
      if (error) throw error

      try {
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

      if (dados.conhecimento?.length) {
        const { error: erroBase } = await supabase
          .from("ai_agent_knowledge")
          .insert(
            dados.conhecimento.map((item) => ({
              workspace_id: workspaceId,
              agent_id: agente.id,
              titulo: item.titulo.trim(),
              conteudo: item.conteudo.trim(),
              origem: "manual",
            }))
          )
        if (erroBase) throw erroBase
      }

      const { error: erroAuditoria } = await supabase.from("audit_log").insert({
        workspace_id: workspaceId,
        ator: usuario?.id,
        acao: "criar_agente",
        entidade: "ai_agent",
        entidade_id: agente.id,
        detalhe: { nome: dados.nome, tipo: dados.tipo },
      })
      if (erroAuditoria) console.error("[auditoria] criar agente:", erroAuditoria.message)
      return agente as Agente
      } catch (erro) {
        // Não deixa agente órfão se a versão ou a base falharem.
        await supabase.from("ai_agents").delete().eq("id", agente.id)
        throw erro
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["agentes"] })
      queryClient.invalidateQueries({ queryKey: ["onboarding-status"] })
    },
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
        .eq("workspace_id", workspaceId)
      if (error) throw error

      const somenteAtivo =
        Object.keys(dados).length === 1 && Object.prototype.hasOwnProperty.call(dados, "ativo")
      const { error: erroAuditoria } = await supabase.from("audit_log").insert({
        workspace_id: workspaceId,
        ator: usuario?.id,
        acao: somenteAtivo
          ? dados.ativo
            ? "retomar_agente"
            : "pausar_agente"
          : "atualizar_configuracao_agente",
        entidade: "ai_agent",
        entidade_id: id,
        detalhe: JSON.parse(JSON.stringify(dados)) as Json,
      })
      if (erroAuditoria) {
        console.error("[auditoria] atualizar agente:", erroAuditoria.message)
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["agentes"] })
      queryClient.invalidateQueries({ queryKey: ["onboarding-status"] })
    },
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
        .eq("workspace_id", agente.workspace_id)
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
      const { error: erroAuditoria } = await supabase.from("audit_log").insert({
        workspace_id: agente.workspace_id,
        ator: usuario?.id,
        acao: "criar_versao_prompt",
        entidade: "ai_agent",
        entidade_id: agente.id,
        detalhe: { versao: proxima, motivo },
      })
      if (erroAuditoria) {
        console.error("[auditoria] criar versão:", erroAuditoria.message)
      }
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
        .eq("workspace_id", agente.workspace_id)
      if (error) throw error

      const { error: erroAuditoria } = await supabase.from("audit_log").insert({
        workspace_id: agente.workspace_id,
        ator: usuario?.id,
        acao: "ativar_versao_prompt",
        entidade: "ai_agent",
        entidade_id: agente.id,
        detalhe: { versao: versao.versao, motivo: versao.motivo },
      })
      if (erroAuditoria) {
        console.error("[auditoria] ativar versão:", erroAuditoria.message)
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["agentes"] })
      queryClient.invalidateQueries({ queryKey: ["versoes"] })
    },
  })

  const excluir = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("ai_agents")
        .delete()
        .eq("id", id)
        .eq("workspace_id", workspaceId)
      if (error) throw error
      const { error: erroAuditoria } = await supabase.from("audit_log").insert({
        workspace_id: workspaceId,
        ator: usuario?.id,
        acao: "excluir_agente",
        entidade: "ai_agent",
        entidade_id: id,
        detalhe: {},
      })
      if (erroAuditoria) console.error("[auditoria] excluir agente:", erroAuditoria.message)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["agentes"] })
      queryClient.invalidateQueries({ queryKey: ["onboarding-status"] })
    },
  })

  return {
    agentes,
    isLoading,
    criar,
    atualizarConfig,
    criarVersao,
    ativarVersao,
    excluir,
  }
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
  const { workspaceId, usuario } = useEquipe()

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
      const { error: erroAuditoria } = await supabase.from("audit_log").insert({
        workspace_id: workspaceId,
        ator: usuario?.id,
        acao: "atualizar_base_conhecimento",
        entidade: "ai_agent",
        entidade_id: agentId,
        detalhe: { operacao: "adicionar", titulo: titulo.trim() },
      })
      if (erroAuditoria) {
        console.error("[auditoria] base de conhecimento:", erroAuditoria.message)
      }
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["conhecimento", agentId] }),
  })

  const excluir = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("ai_agent_knowledge")
        .delete()
        .eq("id", id)
        .eq("workspace_id", workspaceId)
      if (error) throw error
      const { error: erroAuditoria } = await supabase.from("audit_log").insert({
        workspace_id: workspaceId,
        ator: usuario?.id,
        acao: "atualizar_base_conhecimento",
        entidade: "ai_agent",
        entidade_id: agentId,
        detalhe: { operacao: "remover", item_id: id } as Json,
      })
      if (erroAuditoria) {
        console.error("[auditoria] excluir conhecimento:", erroAuditoria.message)
      }
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["conhecimento", agentId] }),
  })

  return { itens, criar, excluir }
}
