import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import type { Database, Json } from "@/lib/supabase/database.types"
import {
  enviarTextoWhatsApp,
  evolutionConfigurada,
} from "@/lib/whatsapp/evolution"
import { contatoEstaSuprimido } from "@/lib/server/optout"
import { verificarLimiteMensagens } from "@/lib/server/quota"
import { auditarFerramenta } from "./audit"
import { DEFINICOES_FERRAMENTAS, executarFerramenta } from "./index"
import type {
  LlmToolDefinition,
  ToolExecutionParams,
  ToolExecutionResult,
} from "../types"

const EVOLUTION_INSTANCE =
  process.env.FLUANA_EVOLUTION_INSTANCE || process.env.EVOLUTION_INSTANCE || ""
const WORKSPACE_LEGADO =
  process.env.FLUANA_WORKSPACE_ID || process.env.UANA_WORKSPACE_ID || ""

type Supabase = SupabaseClient<Database>

const ETAPAS = ["new", "contacted", "negotiation", "followup", "closed", "lost"] as const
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

const consultarConversasSchema = z.object({
  lead_id: z.string().trim().optional(),
  contato: z.string().trim().optional(),
  limite_mensagens: z.number().int().min(1).max(50).optional(),
})

const listarConversasRecentesSchema = z.object({
  dias: z.number().int().min(1).max(120).optional(),
  desde: z.string().trim().optional(),
  ate: z.string().trim().optional(),
  limite: z.number().int().min(1).max(100).optional(),
  mensagens_por_conversa: z.number().int().min(0).max(6).optional(),
})

const enviarWhatsappSchema = z.object({
  lead_id: z.string().trim().optional(),
  conversation_id: z.string().trim().optional(),
  mensagem: z.string().trim().min(1).max(4000),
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
  "enviar_mensagem_whatsapp",
])

const DESCRICAO_FERRAMENTA: Record<string, string> = {
  confirmar_nome_telefone: "confirmar nome e telefone do lead",
  qualificar_lead: "atualizar a qualificação do lead",
  agendar_reuniao: "agendar uma reunião",
  disparar_ligacao_ia: "disparar uma ligação com IA",
  resumir_e_transcrever: "salvar resumo/transcrição",
  transferir_para_humano: "transferir o atendimento para humano",
  alterar_modo_ia: "alterar o modo da IA do lead",
  alterar_etapa_lead: "alterar a etapa do funil do lead",
  registrar_opt_out: "registrar opt-out do contato",
  consultar_conversas_lead: "consultar conversas e mensagens do lead",
  listar_conversas_recentes: "listar conversas com mensagens recentes",
  enviar_mensagem_whatsapp: "enviar mensagem de WhatsApp para o lead",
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
      name: "listar_conversas_recentes",
      description:
        "Lista as conversas que tiveram mensagens em um período (padrão: últimos 10 dias), com dados do lead, quantidade de mensagens e as mensagens mais recentes de cada conversa. Use para analisar várias conversas de uma vez sem depender de buscar lead por lead.",
      parameters: {
        type: "object",
        properties: {
          dias: {
            type: "integer",
            minimum: 1,
            maximum: 120,
            description: "Janela em dias até agora (padrão 10).",
          },
          desde: {
            type: "string",
            description: "Início opcional do período em ISO 8601.",
          },
          ate: {
            type: "string",
            description: "Fim opcional do período em ISO 8601.",
          },
          limite: {
            type: "integer",
            minimum: 1,
            maximum: 100,
            description: "Máximo de conversas retornadas (padrão 40).",
          },
          mensagens_por_conversa: {
            type: "integer",
            minimum: 0,
            maximum: 6,
            description: "Quantidade de mensagens recentes por conversa (padrão 3).",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "consultar_conversas_lead",
      description:
        "Lista as conversas do lead (WhatsApp/telefone, status, responsável) e as últimas mensagens com direção, tipo, conteúdo/transcrição e data. Encontra conversas pelo lead_id e também pelo telefone do lead (útil para conversas antigas sem vínculo).",
      parameters: {
        type: "object",
        properties: {
          lead_id: {
            type: "string",
            description: "ID do lead (opcional; usa o lead aberto como padrão).",
          },
          contato: {
            type: "string",
            description:
              "Telefone/contato opcional para filtrar conversas quando não houver lead.",
          },
          limite_mensagens: {
            type: "integer",
            minimum: 1,
            maximum: 50,
            description: "Quantidade de mensagens recentes por conversa (padrão 20).",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "enviar_mensagem_whatsapp",
      description:
        "Envia uma mensagem de texto pelo WhatsApp para a conversa do lead (usa conversa existente, vinculada pelo lead_id ou telefone). É ação de alto impacto: o sistema pede confirmação explícita do operador com o texto antes de enviar; chame normalmente quando o operador pedir.",
      parameters: {
        type: "object",
        properties: {
          lead_id: {
            type: "string",
            description: "ID do lead (opcional; usa o lead aberto como padrão).",
          },
          conversation_id: {
            type: "string",
            description: "ID da conversa (opcional; se omitido resolve pelo lead/telefone).",
          },
          mensagem: {
            type: "string",
            description: "Texto exato que será enviado ao contato.",
          },
          reason: {
            type: "string",
            description: "Motivo objetivo do envio.",
          },
        },
        required: ["mensagem"],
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
    case "enviar_mensagem_whatsapp": {
      const texto = String(args.mensagem || "")
        .replace(/\s+/g, " ")
        .trim()
      const previa = texto.length > 220 ? `${texto.slice(0, 220)}...` : texto
      return `Enviar mensagem de WhatsApp${alvo}: "${previa}".`
    }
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
  qualification_data: Json
  last_ai_summary: string | null
} | null> {
  const { data } = await supabase
    .from("leads")
    .select(
      "id, name, phone, status, ai_mode, qualification_data, last_ai_summary"
    )
    .eq("id", leadId)
    .eq("workspace_id", workspaceId)
    .maybeSingle()
  return data ?? null
}

function ultimos10(telefone: string | null | undefined): string {
  const digitos = (telefone ?? "").replace(/\D/g, "")
  return digitos.length >= 10 ? digitos.slice(-10) : ""
}

interface ConversaWhatsapp {
  id: string
  workspace_id: string
  lead_id: string | null
  contato: string
  instancia: string | null
  status: string
  responsavel: string
  canal: string
  updated_at: string
}

const CAMPOS_CONVERSA =
  "id, workspace_id, lead_id, contato, instancia, status, responsavel, canal, updated_at"

async function encontrarConversaWhatsapp(
  supabase: Supabase,
  workspaceId: string,
  lead: { id: string; phone: string | null } | null,
  conversationId?: string
): Promise<ConversaWhatsapp | null> {
  if (conversationId) {
    const { data } = await supabase
      .from("conversations")
      .select(CAMPOS_CONVERSA)
      .eq("id", conversationId)
      .eq("workspace_id", workspaceId)
      .maybeSingle()
    return (data as ConversaWhatsapp | null) ?? null
  }
  if (!lead) return null

  const { data: porLead } = await supabase
    .from("conversations")
    .select(CAMPOS_CONVERSA)
    .eq("workspace_id", workspaceId)
    .eq("lead_id", lead.id)
    .eq("canal", "whatsapp")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (porLead) return porLead as ConversaWhatsapp

  const sufixo = ultimos10(lead.phone)
  if (!sufixo) return null
  const { data: porFone } = await supabase
    .from("conversations")
    .select(CAMPOS_CONVERSA)
    .eq("workspace_id", workspaceId)
    .eq("canal", "whatsapp")
    .ilike("contato", `%${sufixo}%`)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!porFone) return null
  const conversa = porFone as ConversaWhatsapp
  if (!conversa.lead_id) {
    await supabase
      .from("conversations")
      .update({ lead_id: lead.id })
      .eq("id", conversa.id)
      .eq("workspace_id", workspaceId)
    conversa.lead_id = lead.id
  }
  return conversa
}

export interface SnapshotConversaWhatsapp {
  conversation_id: string
  status: string
  ultima_mensagem_id: string | null
  ultima_mensagem_em: string | null
  ultima_mensagem_direcao: string | null
}

/** Estado atual da conversa de WhatsApp do lead, usado para validar envios. */
export async function obterSnapshotConversaWhatsapp(params: {
  supabase: Supabase
  workspaceId: string
  leadId: string
}): Promise<SnapshotConversaWhatsapp | null> {
  const lead = await buscarLeadDoWorkspace(
    params.supabase,
    params.workspaceId,
    params.leadId
  )
  if (!lead) return null
  const conversa = await encontrarConversaWhatsapp(
    params.supabase,
    params.workspaceId,
    lead
  )
  if (!conversa) return null
  const { data: ultima } = await params.supabase
    .from("conversation_messages")
    .select("id, created_at, direcao")
    .eq("workspace_id", params.workspaceId)
    .eq("conversation_id", conversa.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  return {
    conversation_id: conversa.id,
    status: conversa.status,
    ultima_mensagem_id: ultima?.id ?? null,
    ultima_mensagem_em: ultima?.created_at ?? null,
    ultima_mensagem_direcao: ultima?.direcao ?? null,
  }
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
    const { data: conversasWs } = await params.supabase
      .from("conversations")
      .select(CAMPOS_CONVERSA)
      .eq("workspace_id", params.workspaceId)
      .eq("canal", "whatsapp")
      .order("updated_at", { ascending: false })
      .limit(300)
    const listaConversas = (conversasWs ?? []) as ConversaWhatsapp[]

    const leads = (data ?? []).map((lead) => {
      const sufixo = ultimos10(lead.phone)
      const conversa =
        listaConversas.find((item) => item.lead_id === lead.id) ||
        (sufixo
          ? listaConversas.find(
              (item) =>
                !item.lead_id &&
                item.contato.replace(/\D/g, "").endsWith(sufixo)
            )
          : undefined)
      return {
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
        conversa_whatsapp: conversa
          ? {
              id: conversa.id,
              contato: conversa.contato,
              status: conversa.status,
              responsavel: conversa.responsavel,
              atualizada_em: conversa.updated_at,
            }
          : null,
      }
    })
    return {
      ok: true,
      resultado: {
        total: leads.length,
        leads,
      } as Json,
    }
  }

  if (params.nome === "listar_conversas_recentes") {
    const parsed = listarConversasRecentesSchema.safeParse(args)
    if (!parsed.success) {
      return { ok: false, erro: "Argumentos inválidos em listar_conversas_recentes." }
    }
    const agora = new Date()
    const dias = parsed.data.dias ?? 10
    const desde = parsed.data.desde
      ? new Date(parsed.data.desde)
      : new Date(agora.getTime() - dias * 24 * 60 * 60 * 1000)
    const ate = parsed.data.ate ? new Date(parsed.data.ate) : agora
    if (Number.isNaN(desde.getTime()) || Number.isNaN(ate.getTime())) {
      return { ok: false, erro: "Período inválido." }
    }

    const { data: mensagensPeriodo, error: erroMensagens } =
      await params.supabase
        .from("conversation_messages")
        .select(
          "conversation_id, direcao, tipo, conteudo, transcricao, audio_duration_s, created_at"
        )
        .eq("workspace_id", params.workspaceId)
        .gte("created_at", desde.toISOString())
        .lte("created_at", ate.toISOString())
        .order("created_at", { ascending: false })
        .limit(5000)
    if (erroMensagens) {
      return { ok: false, erro: erroMensagens.message }
    }

    const porConversa = new Map<
      string,
      Array<{
        direcao: string
        tipo: string
        conteudo: string | null
        transcricao: string | null
        audio_duration_s: number | null
        created_at: string
      }>
    >()
    for (const msg of mensagensPeriodo ?? []) {
      const lista = porConversa.get(msg.conversation_id) ?? []
      lista.push({
        direcao: msg.direcao,
        tipo: msg.tipo,
        conteudo: msg.conteudo,
        transcricao: msg.transcricao,
        audio_duration_s: msg.audio_duration_s,
        created_at: msg.created_at,
      })
      porConversa.set(msg.conversation_id, lista)
    }

    const idsConversas = [...porConversa.keys()]
    if (idsConversas.length === 0) {
      return {
        ok: true,
        resultado: {
          desde: desde.toISOString(),
          ate: ate.toISOString(),
          total_conversas_no_periodo: 0,
          retornadas: 0,
          conversas: [],
        } as Json,
      }
    }

    const { data: conversas } = await params.supabase
      .from("conversations")
      .select(CAMPOS_CONVERSA)
      .eq("workspace_id", params.workspaceId)
      .in("id", idsConversas)
    const listaConversas = (conversas ?? []) as ConversaWhatsapp[]
    const idsLeads = [...new Set(listaConversas.map((c) => c.lead_id).filter(Boolean))] as string[]
    const leadsPorId = new Map<string, Record<string, unknown>>()
    if (idsLeads.length > 0) {
      const { data: leads } = await params.supabase
        .from("leads")
        .select(
          "id, name, phone, company, status, ai_mode, qualification_data, last_ai_summary"
        )
        .eq("workspace_id", params.workspaceId)
        .in("id", idsLeads)
      for (const lead of leads ?? []) {
        leadsPorId.set(lead.id, lead as Record<string, unknown>)
      }
    }

    const limite = parsed.data.limite ?? 40
    const mensagensPorConversa = parsed.data.mensagens_por_conversa ?? 3
    const ordenadas = listaConversas
      .map((conversa) => {
        const msgs = porConversa.get(conversa.id) ?? []
        return {
          conversa,
          msgs,
          ultimaEm: msgs[0]?.created_at ?? conversa.updated_at,
        }
      })
      .sort((a, b) => (a.ultimaEm < b.ultimaEm ? 1 : -1))
    const selecionadas = ordenadas.slice(0, limite)

    return {
      ok: true,
      resultado: {
        desde: desde.toISOString(),
        ate: ate.toISOString(),
        total_conversas_no_periodo: ordenadas.length,
        retornadas: selecionadas.length,
        truncado: ordenadas.length > selecionadas.length,
        conversas: selecionadas.map(({ conversa, msgs, ultimaEm }) => {
          const lead = conversa.lead_id ? leadsPorId.get(conversa.lead_id) : null
          return {
            conversation_id: conversa.id,
            contato: conversa.contato,
            status: conversa.status,
            responsavel: conversa.responsavel,
            atualizada_em: conversa.updated_at,
            ultima_mensagem_em: ultimaEm,
            total_mensagens_no_periodo: msgs.length,
            lead: lead
              ? {
                  id: lead.id,
                  nome: lead.name,
                  telefone: lead.phone,
                  empresa: lead.company,
                  etapa: lead.status,
                  modo_ia: lead.ai_mode,
                  temperatura:
                    (lead.qualification_data as Record<string, unknown> | null)
                      ?.temperatura ?? null,
                  qualificacao: lead.qualification_data,
                  ultimo_resumo: lead.last_ai_summary,
                }
              : null,
            mensagens: msgs
              .slice(0, mensagensPorConversa)
              .reverse()
              .map((msg) => ({
                direcao: msg.direcao,
                tipo: msg.tipo,
                texto: (msg.conteudo || msg.transcricao || "").slice(0, 600),
                transcricao: msg.transcricao
                  ? msg.transcricao.slice(0, 600)
                  : null,
                duracao_audio_s: msg.audio_duration_s ?? null,
                criada_em: msg.created_at,
              })),
          }
        }),
      } as Json,
    }
  }

  if (params.nome === "consultar_conversas_lead") {
    const parsed = consultarConversasSchema.safeParse(args)
    if (!parsed.success) {
      return { ok: false, erro: "Argumentos inválidos em consultar_conversas_lead." }
    }
    const leadId = resolverLeadId(args, params.defaultLeadId)
    let lead: {
      id: string
      name: string
      phone: string | null
      status: string
      ai_mode: string
      qualification_data: Json
      last_ai_summary: string | null
    } | null = null
    if (leadId) {
      lead = await buscarLeadDoWorkspace(
        params.supabase,
        params.workspaceId,
        leadId
      )
      if (!lead) return { ok: false, erro: "Lead não encontrado no workspace." }
    }
    const contatoFiltro = parsed.data.contato?.trim() || lead?.phone || ""
    if (!lead && !contatoFiltro) {
      return { ok: false, erro: "Informe lead_id ou contato." }
    }

    const mapa = new Map<string, ConversaWhatsapp>()
    if (lead) {
      const { data: porLead } = await params.supabase
        .from("conversations")
        .select(CAMPOS_CONVERSA)
        .eq("workspace_id", params.workspaceId)
        .eq("lead_id", lead.id)
        .order("updated_at", { ascending: false })
      for (const item of (porLead ?? []) as ConversaWhatsapp[]) {
        mapa.set(item.id, item)
      }
    }
    const sufixo = ultimos10(contatoFiltro)
    if (sufixo) {
      const { data: porFone } = await params.supabase
        .from("conversations")
        .select(CAMPOS_CONVERSA)
        .eq("workspace_id", params.workspaceId)
        .ilike("contato", `%${sufixo}%`)
        .order("updated_at", { ascending: false })
        .limit(10)
      for (const item of (porFone ?? []) as ConversaWhatsapp[]) {
        if (lead && !item.lead_id) {
          await params.supabase
            .from("conversations")
            .update({ lead_id: lead.id })
            .eq("id", item.id)
            .eq("workspace_id", params.workspaceId)
          item.lead_id = lead.id
        }
        mapa.set(item.id, item)
      }
    }

    if (mapa.size === 0) {
      return {
        ok: true,
        resultado: {
          lead: lead
            ? { id: lead.id, nome: lead.name, telefone: lead.phone }
            : null,
          conversas: [],
          mensagem:
            "Nenhuma conversa encontrada para este lead/contato no workspace.",
        } as Json,
      }
    }

    const limite = parsed.data.limite_mensagens ?? 20
    const conversas: Record<string, unknown>[] = []
    for (const conversa of mapa.values()) {
      const { data: mensagensRaw } = await params.supabase
        .from("conversation_messages")
        .select(
          "id, direcao, tipo, conteudo, transcricao, audio_duration_s, delivery_status, created_at"
        )
        .eq("workspace_id", params.workspaceId)
        .eq("conversation_id", conversa.id)
        .order("created_at", { ascending: false })
        .limit(limite)
      const mensagens = [...(mensagensRaw ?? [])].reverse().map((msg) => ({
        direcao: msg.direcao,
        tipo: msg.tipo,
        texto: (msg.conteudo || msg.transcricao || "").slice(0, 1500),
        transcricao: msg.transcricao
          ? msg.transcricao.slice(0, 1500)
          : null,
        duracao_audio_s: msg.audio_duration_s ?? null,
        entrega: msg.delivery_status,
        criada_em: msg.created_at,
      }))
      conversas.push({
        id: conversa.id,
        canal: conversa.canal,
        contato: conversa.contato,
        status: conversa.status,
        responsavel: conversa.responsavel ?? null,
        instancia: conversa.instancia,
        atualizada_em: conversa.updated_at,
        total_mensagens_retornadas: mensagens.length,
        mensagens,
      })
    }

    return {
      ok: true,
      resultado: {
        lead: lead
          ? {
              id: lead.id,
              nome: lead.name,
              telefone: lead.phone,
              etapa: lead.status,
              modo_ia: lead.ai_mode,
              qualificacao: lead.qualification_data,
              temperatura: (lead.qualification_data as Record<string, unknown> | null)?.temperatura ?? null,
              ultimo_resumo: lead.last_ai_summary,
            }
          : null,
        conversas,
      } as Json,
    }
  }

  if (params.nome === "enviar_mensagem_whatsapp") {
    const parsed = enviarWhatsappSchema.safeParse(args)
    if (!parsed.success) {
      return {
        ok: false,
        erro: "Argumentos inválidos em enviar_mensagem_whatsapp.",
      }
    }
    if (!evolutionConfigurada()) {
      return {
        ok: false,
        erro: "Integração WhatsApp não configurada no servidor.",
      }
    }
    const leadId = resolverLeadId(args, params.defaultLeadId)
    const lead = leadId
      ? await buscarLeadDoWorkspace(params.supabase, params.workspaceId, leadId)
      : null
    if (leadId && !lead) {
      return { ok: false, erro: "Lead não encontrado no workspace." }
    }
    if (!lead && !parsed.data.conversation_id) {
      return {
        ok: false,
        erro: "Informe o lead (lead_id) ou a conversa (conversation_id).",
      }
    }
    const conversa = await encontrarConversaWhatsapp(
      params.supabase,
      params.workspaceId,
      lead,
      parsed.data.conversation_id
    )
    if (!conversa) {
      return {
        ok: false,
        erro: "Nenhuma conversa de WhatsApp encontrada para este lead.",
      }
    }
    if (conversa.canal !== "whatsapp") {
      return {
        ok: false,
        erro: "A conversa selecionada não é do canal WhatsApp.",
      }
    }
    if (conversa.status === "encerrada") {
      return { ok: false, erro: "Conversa encerrada; reabra antes de enviar." }
    }
    if (
      await contatoEstaSuprimido(
        params.supabase,
        params.workspaceId,
        "whatsapp",
        conversa.contato
      )
    ) {
      return {
        ok: false,
        erro: "Contato com opt-out: envio bloqueado.",
      }
    }
    const limite = await verificarLimiteMensagens(
      params.supabase,
      params.workspaceId
    )
    if (!limite.permitido) {
      return { ok: false, erro: limite.motivo || "Limite de mensagens atingido." }
    }

    let instancia: string | null = null
    if (conversa.instancia) {
      const { data: conexao } = await params.supabase
        .from("whatsapp_instances")
        .select("instancia")
        .eq("workspace_id", params.workspaceId)
        .eq("instancia", conversa.instancia)
        .eq("ativo", true)
        .maybeSingle()
      instancia = conexao?.instancia ?? null
    }
    const legadoPermitido =
      WORKSPACE_LEGADO === params.workspaceId &&
      Boolean(EVOLUTION_INSTANCE) &&
      (!conversa.instancia || conversa.instancia === EVOLUTION_INSTANCE)
    if (!instancia && legadoPermitido) {
      instancia = EVOLUTION_INSTANCE || null
    }
    if (!instancia) {
      return {
        ok: false,
        erro: "Instância de WhatsApp não autorizada para este workspace.",
      }
    }

    const mensagem = parsed.data.mensagem.trim()
    const idLocal = crypto.randomUUID()
    const { data: registro, error: erroInsert } = await params.supabase
      .from("conversation_messages")
      .insert({
        workspace_id: params.workspaceId,
        conversation_id: conversa.id,
        message_id: idLocal,
        direcao: "saida",
        tipo: "texto",
        conteudo: mensagem,
        delivery_status: "pending",
      })
      .select("id")
      .single()
    if (erroInsert || !registro) {
      return {
        ok: false,
        erro: "Não foi possível registrar a mensagem antes do envio.",
      }
    }

    let messageId: string
    try {
      messageId = await enviarTextoWhatsApp(
        instancia,
        conversa.contato,
        mensagem
      )
    } catch (erro) {
      const msg =
        erro instanceof Error ? erro.message : "Falha ao enviar pelo WhatsApp."
      await params.supabase
        .from("conversation_messages")
        .update({
          delivery_status: "failed",
          delivery_error: msg.slice(0, 500),
          updated_at: new Date().toISOString(),
        })
        .eq("id", registro.id)
        .eq("workspace_id", params.workspaceId)
      await auditarFerramenta(paramsBase(params, conversa.lead_id, params.nome, args), {
        action: "tool_failed",
        reason: msg,
        payload: {
          tool: "enviar_mensagem_whatsapp",
          conversation_id: conversa.id,
          contato: conversa.contato,
          erro: msg,
          event_key: params.eventKey,
        },
      })
      return { ok: false, erro: msg }
    }

    await params.supabase
      .from("conversation_messages")
      .update({
        message_id: messageId,
        delivery_status: "sent",
        delivery_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", registro.id)
      .eq("workspace_id", params.workspaceId)

    await auditarFerramenta(paramsBase(params, conversa.lead_id, params.nome, args), {
      action: "whatsapp_message_sent",
      reason:
        parsed.data.reason ||
        `Mensagem de WhatsApp enviada pelo operador via copiloto: ${mensagem.slice(0, 120)}`,
      payload: {
        conversation_id: conversa.id,
        message_id: messageId,
        contato: conversa.contato,
        mensagem_preview: mensagem.slice(0, 300),
        source: "operator_chat",
        event_key: params.eventKey,
      },
    })
    return {
      ok: true,
      resultado: {
        conversation_id: conversa.id,
        message_id: messageId,
        contato: conversa.contato,
        enviado: true,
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
