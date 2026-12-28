import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import type { Database, Json } from "@/lib/supabase/database.types"
import { auditarFerramenta } from "./audit"
import { DEFINICOES_FERRAMENTAS, executarFerramenta } from "./index"
import type {
  LlmToolDefinition,
  ToolExecutionParams,
  ToolExecutionResult,
} from "../types"

type Supabase = SupabaseClient<Database>

const ETAPAS = ["new", "contacted", "negotiation", "closed", "lost"] as const
const MODOS_IA = ["active", "paused", "human_only"] as const

const buscarLeadsSchema = z.object({
  busca: z.string().trim().max(200).optional(),
  etapa: z.enum(ETAPAS).optional(),
  modo_ia: z.enum(MODOS_IA).optional(),
  limite: z.number().int().min(1).max(20).optional(),
})

const alterarModoIaSchema = z.object({
  lead_id: z.string().trim().optional(),
  novo_modo: z.enum(MODOS_IA),
  reason: z.string().trim().max(1000).optional(),
})

const alterarEtapaSchema = z.object({
  lead_id: z.string().trim().optional(),
  nova_etapa: z.enum(ETAPAS),
  reason: z.string().trim().max(1000).optional(),
})

const optOutSchema = z.object({
  lead_id: z.string().trim().optional(),
  motivo: z.string().trim().min(3).max(1000),
  reason: z.string().trim().max(1000).optional(),
})

const EXISTENTES = new Set(
  DEFINICOES_FERRAMENTAS.map((def) => def.function.name)
)

const FERRAMENTAS_CONFIRMACAO = new Set([
  "disparar_ligacao_ia",
  "transferir_para_humano",
  "registrar_opt_out",
  "alterar_etapa_lead",
  "alterar_modo_ia",
])

const DESCRICAO_FERRAMENTA: Record<string, string> = {
  qualificar_lead: "atualizar a qualificação do lead",
  agendar_reuniao: "agendar uma reunião",
  disparar_ligacao_ia: "disparar uma ligação com IA",
  resumir_e_transcrever: "salvar resumo/transcrição",
  transferir_para_humano: "transferir o atendimento para humano",
  alterar_modo_ia: "alterar o modo da IA do lead",
  alterar_etapa_lead: "alterar a etapa do funil do lead",
  registrar_opt_out: "registrar opt-out do contato",
}

function comLeadId(
  definicao: LlmToolDefinition
): LlmToolDefinition {
  const parametros = definicao.function.parameters as {
    properties?: Record<string, unknown>
  }
  return {
    type: "function",
    function: {
      ...definicao.function,
      parameters: {
        ...definicao.function.parameters,
        properties: {
          ...(parametros.properties ?? {}),
          lead_id: {
            type: "string",
            description:
              "ID do lead alvo (opcional; se omitido usa o lead aberto como contexto padrão).",
          },
        },
      },
    },
  }
}

export const DEFINICOES_FERRAMENTAS_OPERADOR: LlmToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "buscar_leads",
      description:
        "Busca leads no workspace por nome, telefone ou empresa, filtrando opcionalmente por etapa do funil e modo da IA.",
      parameters: {
        type: "object",
        properties: {
          busca: {
            type: "string",
            description: "Texto parcial de nome, telefone ou empresa.",
          },
          etapa: {
            type: "string",
            enum: [...ETAPAS],
            description: "Etapa do funil.",
          },
          modo_ia: {
            type: "string",
            enum: [...MODOS_IA],
            description: "Modo da IA do lead.",
          },
          limite: { type: "integer", minimum: 1, maximum: 20 },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "alterar_modo_ia",
      description:
        "Altera o modo da IA de um lead (active, paused ou human_only). Ao chamar, o sistema solicita confirmação explícita do operador antes de executar; chame normalmente quando o operador pedir.",
      parameters: {
        type: "object",
        properties: {
          lead_id: { type: "string" },
          novo_modo: { type: "string", enum: [...MODOS_IA] },
          reason: { type: "string" },
        },
        required: ["novo_modo"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "alterar_etapa_lead",
      description:
        "Altera a etapa do funil de um lead. Ao chamar, o sistema solicita confirmação explícita do operador antes de executar; chame normalmente quando o operador pedir.",
      parameters: {
        type: "object",
        properties: {
          lead_id: { type: "string" },
          nova_etapa: { type: "string", enum: [...ETAPAS] },
          reason: { type: "string" },
        },
        required: ["nova_etapa"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "registrar_opt_out",
      description:
        "Registra opt-out do contato (bloqueia comunicações), encerra conversas e coloca o lead em human_only. Ao chamar, o sistema solicita confirmação explícita do operador antes de executar; chame normalmente quando o operador pedir.",
      parameters: {
        type: "object",
        properties: {
          lead_id: { type: "string" },
          motivo: { type: "string" },
          reason: { type: "string" },
        },
        required: ["motivo"],
      },
    },
  },
  ...DEFINICOES_FERRAMENTAS.map(comLeadId),
]

export function ferramentaRequerConfirmacao(nome: string): boolean {
  return FERRAMENTAS_CONFIRMACAO.has(nome)
}

export function resumirAcaoPendente(
  nome: string,
  args: Record<string, unknown>,
  leadName: string | null
): string {
  const alvo = leadName ? ` para o lead "${leadName}"` : ""
  switch (nome) {
    case "disparar_ligacao_ia":
      return `Disparar ligação com IA${alvo}. Motivo: ${String(args.reason || "não informado")}.`
    case "transferir_para_humano":
      return `Transferir atendimento para humano${alvo}. Motivo: ${String(args.motivo || args.reason || "não informado")}.`
    case "registrar_opt_out":
      return `Registrar opt-out${alvo}. Motivo: ${String(args.motivo || "não informado")}.`
    case "alterar_etapa_lead":
      return `Alterar etapa do lead${alvo} para "${String(args.nova_etapa || "")}".`
    case "alterar_modo_ia":
      return `Alterar modo da IA${alvo} para "${String(args.novo_modo || "")}".`
    default:
      return `${DESCRICAO_FERRAMENTA[nome] || nome}${alvo}.`
  }
}

export interface OperatorToolParams {
  supabase: Supabase
  workspaceId: string
  operatorUserId: string
  defaultLeadId: string | null
  nome: string
  argumentos: Record<string, unknown>
  eventKey: string | null
}

function paramsBase(
  params: OperatorToolParams,
  leadId: string | null,
  nome: string,
  argumentos: Record<string, unknown>
): ToolExecutionParams {
  return {
    supabase: params.supabase,
    workspaceId: params.workspaceId,
    leadId,
    conversationId: null,
    eventKey: params.eventKey,
    nome,
    argumentos,
    audit: {
      actorType: "human",
      operatorUserId: params.operatorUserId,
      channel: "operator",
    },
  }
}

function resolverLeadId(
  args: Record<string, unknown>,
  defaultLeadId: string | null
): string | null {
  const doArg = typeof args.lead_id === "string" ? args.lead_id.trim() : ""
  return doArg || defaultLeadId || null
}

async function buscarLeadDoWorkspace(
  supabase: Supabase,
  workspaceId: string,
  leadId: string
): Promise<{
  id: string
  name: string
  phone: string | null
  status: string
  ai_mode: string
} | null> {
  const { data } = await supabase
    .from("leads")
    .select("id, name, phone, status, ai_mode")
    .eq("id", leadId)
    .eq("workspace_id", workspaceId)
    .maybeSingle()
  return data ?? null
}

export async function executarFerramentaOperador(
  params: OperatorToolParams
): Promise<ToolExecutionResult> {
  const args = params.argumentos

  if (params.nome === "buscar_leads") {
    const parsed = buscarLeadsSchema.safeParse(args)
    if (!parsed.success) {
      return { ok: false, erro: "Argumentos inválidos em buscar_leads." }
    }
    const dados = parsed.data
    let consulta = params.supabase
      .from("leads")
      .select(
        "id, name, phone, company, status, ai_mode, qualification_data, last_ai_summary, last_contact_channel, assigned_to, created_at"
      )
      .eq("workspace_id", params.workspaceId)
    if (dados.busca?.trim()) {
      const termo = dados.busca.trim().replace(/[,()]/g, " ").slice(0, 80)
      consulta = consulta.or(
        `name.ilike.%${termo}%,phone.ilike.%${termo}%,company.ilike.%${termo}%`
      )
    }
    if (dados.etapa) consulta = consulta.eq("status", dados.etapa)
    if (dados.modo_ia) consulta = consulta.eq("ai_mode", dados.modo_ia)
    const { data, error } = await consulta
      .order("created_at", { ascending: false })
      .limit(dados.limite ?? 10)
    if (error) {
      return { ok: false, erro: error.message }
    }
    const leads = (data ?? []).map((lead) => ({
      id: lead.id,
      nome: lead.name,
      telefone: lead.phone,
      empresa: lead.company,
      etapa: lead.status,
      modo_ia: lead.ai_mode,
      qualificacao: lead.qualification_data,
      ultimo_resumo: lead.last_ai_summary,
      ultimo_canal: lead.last_contact_channel,
      responsavel_id: lead.assigned_to,
    }))
    return {
      ok: true,
      resultado: {
        total: leads.length,
        leads,
      } as Json,
    }
  }

  if (params.nome === "alterar_modo_ia") {
    const parsed = alterarModoIaSchema.safeParse(args)
    if (!parsed.success) {
      return { ok: false, erro: "Argumentos inválidos em alterar_modo_ia." }
    }
    const leadId = resolverLeadId(args, params.defaultLeadId)
    if (!leadId) return { ok: false, erro: "Informe o lead (lead_id)." }
    const lead = await buscarLeadDoWorkspace(
      params.supabase,
      params.workspaceId,
      leadId
    )
    if (!lead) return { ok: false, erro: "Lead não encontrado no workspace." }
    const novoModo = parsed.data.novo_modo
    if (lead.ai_mode === novoModo) {
      return {
        ok: true,
        resultado: { lead_id: lead.id, ai_mode: novoModo, sem_alteracao: true },
      }
    }
    const { error } = await params.supabase
      .from("leads")
      .update({ ai_mode: novoModo })
      .eq("id", lead.id)
      .eq("workspace_id", params.workspaceId)
    if (error) return { ok: false, erro: error.message }

    let conversasAfetadas = 0
    if (novoModo === "active") {
      const { data: atualizadas } = await params.supabase
        .from("conversations")
        .update({ status: "aberta" })
        .eq("workspace_id", params.workspaceId)
        .eq("lead_id", lead.id)
        .eq("responsavel", "ai")
        .eq("status", "pendente")
        .select("id")
      conversasAfetadas = atualizadas?.length ?? 0
    } else {
      const { data: atualizadas } = await params.supabase
        .from("conversations")
        .update({ status: "pendente" })
        .eq("workspace_id", params.workspaceId)
        .eq("lead_id", lead.id)
        .eq("status", "aberta")
        .select("id")
      conversasAfetadas = atualizadas?.length ?? 0
    }

    await auditarFerramenta(paramsBase(params, lead.id, params.nome, args), {
      action: "ai_mode_changed",
      reason:
        parsed.data.reason ||
        `Modo da IA alterado de ${lead.ai_mode} para ${novoModo} pelo operador (${lead.name}).`,
      payload: {
        de: lead.ai_mode,
        para: novoModo,
        conversas_afetadas: conversasAfetadas,
        source: "operator_chat",
        event_key: params.eventKey,
      },
    })
    return {
      ok: true,
      resultado: {
        lead_id: lead.id,
        nome: lead.name,
        ai_mode: novoModo,
        conversas_afetadas: conversasAfetadas,
      } as Json,
    }
  }

  if (params.nome === "alterar_etapa_lead") {
    const parsed = alterarEtapaSchema.safeParse(args)
    if (!parsed.success) {
      return { ok: false, erro: "Argumentos inválidos em alterar_etapa_lead." }
    }
    const leadId = resolverLeadId(args, params.defaultLeadId)
    if (!leadId) return { ok: false, erro: "Informe o lead (lead_id)." }
    const lead = await buscarLeadDoWorkspace(
      params.supabase,
      params.workspaceId,
      leadId
    )
    if (!lead) return { ok: false, erro: "Lead não encontrado no workspace." }
    const novaEtapa = parsed.data.nova_etapa
    if (lead.status === novaEtapa) {
      return {
        ok: true,
        resultado: {
          lead_id: lead.id,
          etapa: novaEtapa,
          sem_alteracao: true,
        },
      }
    }
    const { error } = await params.supabase
      .from("leads")
      .update({ status: novaEtapa })
      .eq("id", lead.id)
      .eq("workspace_id", params.workspaceId)
    if (error) return { ok: false, erro: error.message }

    await auditarFerramenta(paramsBase(params, lead.id, params.nome, args), {
      action: "stage_changed",
      reason:
        parsed.data.reason ||
        `Etapa alterada de ${lead.status} para ${novaEtapa} pelo operador (${lead.name}).`,
      payload: {
        de: lead.status,
        para: novaEtapa,
        source: "operator_chat",
        event_key: params.eventKey,
      },
    })
    return {
      ok: true,
      resultado: {
        lead_id: lead.id,
        nome: lead.name,
        de: lead.status,
        para: novaEtapa,
      } as Json,
    }
  }

  if (params.nome === "registrar_opt_out") {
    const parsed = optOutSchema.safeParse(args)
    if (!parsed.success) {
      return { ok: false, erro: "Argumentos inválidos em registrar_opt_out." }
    }
    const leadId = resolverLeadId(args, params.defaultLeadId)
    if (!leadId) return { ok: false, erro: "Informe o lead (lead_id)." }
    const lead = await buscarLeadDoWorkspace(
      params.supabase,
      params.workspaceId,
      leadId
    )
    if (!lead) return { ok: false, erro: "Lead não encontrado no workspace." }
    if (!lead.phone) {
      return { ok: false, erro: "Lead sem telefone para registrar opt-out." }
    }

    const { error: erroOptOut } = await params.supabase
      .from("opt_outs")
      .upsert(
        {
          workspace_id: params.workspaceId,
          canal: "whatsapp",
          contato: lead.phone,
          motivo: parsed.data.motivo,
        },
        { onConflict: "workspace_id,canal,contato" }
      )
    if (erroOptOut) return { ok: false, erro: erroOptOut.message }

    await params.supabase
      .from("leads")
      .update({ ai_mode: "human_only" })
      .eq("id", lead.id)
      .eq("workspace_id", params.workspaceId)
    await params.supabase
      .from("conversations")
      .update({ status: "encerrada" })
      .eq("workspace_id", params.workspaceId)
      .eq("lead_id", lead.id)
      .neq("status", "encerrada")
    await params.supabase.from("interactions").insert({
      lead_id: lead.id,
      type: "note",
      content: `Opt-out registrado pelo operador. Motivo: ${parsed.data.motivo}`,
    })

    await auditarFerramenta(paramsBase(params, lead.id, params.nome, args), {
      action: "opt_out",
      reason: parsed.data.reason || parsed.data.motivo,
      payload: {
        motivo: parsed.data.motivo,
        contato: lead.phone,
        canal_optout: "whatsapp",
        source: "operator_chat",
        event_key: params.eventKey,
      },
    })
    return {
      ok: true,
      resultado: {
        lead_id: lead.id,
        nome: lead.name,
        opt_out: true,
        ai_mode: "human_only",
      } as Json,
    }
  }

  if (EXISTENTES.has(params.nome)) {
    const leadId = resolverLeadId(args, params.defaultLeadId)
    const exec = await executarFerramenta(
      paramsBase(params, leadId, params.nome, args)
    )
    return exec
  }

  return { ok: false, erro: `Ferramenta desconhecida: ${params.nome}` }
}
