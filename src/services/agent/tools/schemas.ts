import { z } from "zod"
import type { LlmToolDefinition } from "../types"

export const qualificationFieldSchema = z.string().trim().max(2000).nullable().optional()

export const qualificarLeadSchema = z.object({
  dor: qualificationFieldSchema,
  orcamento: z.string().trim().max(500).nullable().optional(),
  prazo: z.string().trim().max(500).nullable().optional(),
  decisor: z.string().trim().max(500).nullable().optional(),
  temperatura: z.string().trim().max(50).nullable().optional(),
  observacoes: z.string().trim().max(4000).nullable().optional(),
  etapa: z
    .enum(["new", "contacted", "negotiation", "closed", "lost"])
    .nullable()
    .optional(),
  qualification_score: z.number().int().min(0).max(100).nullable().optional(),
  reason: z.string().trim().max(1000).optional(),
})

export const confirmarNomeTelefoneSchema = z.object({
  nome: z.string().trim().min(2).max(200),
  telefone: z.string().trim().min(8).max(30),
  reason: z.string().trim().max(1000).optional(),
})

export const agendarReuniaoSchema = z.object({
  inicio: z.string().min(10),
  duracao_minutos: z.number().int().min(10).max(180).optional(),
  titulo: z.string().trim().max(200).optional(),
  reason: z.string().trim().max(1000).optional(),
})

export const dispararLigacaoSchema = z.object({
  reason: z.string().trim().min(3).max(1000),
  observacoes: z.string().trim().max(2000).optional(),
})

export const resumirTranscreverSchema = z
  .object({
    resumo: z.string().trim().max(4000).nullable().optional(),
    transcricao: z.string().trim().max(20000).nullable().optional(),
    call_id: z.string().trim().max(100).nullable().optional(),
    resultado: z.string().trim().max(200).nullable().optional(),
    canal: z
      .enum(["voice_call", "whatsapp_text", "whatsapp_audio"])
      .nullable()
      .optional(),
    reason: z.string().trim().max(1000).optional(),
  })
  .refine(
    (valor) =>
      Boolean(valor.resumo?.trim() || valor.transcricao?.trim()),
    { message: "Informe ao menos resumo ou transcricao." }
  )

export const transferirHumanoSchema = z.object({
  motivo: z.string().trim().min(3).max(1000),
  resumo: z.string().trim().max(4000).optional(),
  reason: z.string().trim().max(1000).optional(),
})

export const DEFINICOES_FERRAMENTAS: LlmToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "qualificar_lead",
      description:
        "Atualiza dados de qualificação do lead (merge parcial, sem apagar dados já coletados) e opcionalmente a etapa do funil.",
      parameters: {
        type: "object",
        properties: {
          dor: { type: "string", description: "Principal dor/necessidade do lead." },
          orcamento: { type: "string", description: "Orçamento disponível ou faixa." },
          prazo: { type: "string", description: "Prazo/urgência informado." },
          decisor: { type: "string", description: "Quem decide a compra." },
          temperatura: { type: "string", description: "Temperatura: frio, morno ou quente." },
          observacoes: { type: "string", description: "Observações relevantes." },
          etapa: {
            type: "string",
            enum: ["new", "contacted", "negotiation", "closed", "lost"],
            description: "Nova etapa do funil, se houver.",
          },
          qualification_score: {
            type: "integer",
            minimum: 0,
            maximum: 100,
          },
          reason: { type: "string", description: "Justificativa objetiva da atualização." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "confirmar_nome_telefone",
      description:
        "Confirma e salva o nome completo e o telefone/WhatsApp do lead. Use SOMENTE depois que o contato confirmar explicitamente nome e telefone na conversa; nunca invente números.",
      parameters: {
        type: "object",
        properties: {
          nome: {
            type: "string",
            description: "Nome completo confirmado pelo contato.",
          },
          telefone: {
            type: "string",
            description:
              "Telefone/WhatsApp confirmado pelo contato, com DDD (ex.: 15996575288).",
          },
          reason: {
            type: "string",
            description: "Justificativa objetiva da confirmação.",
          },
        },
        required: ["nome", "telefone"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "agendar_reuniao",
      description:
        "Agenda uma reunião em um horário real e livre da agenda. Só confirma se o horário estiver disponível.",
      parameters: {
        type: "object",
        properties: {
          inicio: {
            type: "string",
            description: "Início ISO UTC exatamente como listado nos horários disponíveis.",
          },
          duracao_minutos: { type: "integer", minimum: 10, maximum: 180 },
          titulo: { type: "string" },
          reason: { type: "string", description: "Justificativa objetiva do agendamento." },
        },
        required: ["inicio"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "disparar_ligacao_ia",
      description:
        "Enfileira uma ligação de voz com IA para o lead. O motivo (reason) é obrigatório.",
      parameters: {
        type: "object",
        properties: {
          reason: { type: "string", description: "Motivo objetivo da ligação." },
          observacoes: { type: "string", description: "Contexto extra para a ligação." },
        },
        required: ["reason"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "resumir_e_transcrever",
      description:
        "Salva resumo e/ou transcrição (pós-ligação ou ciclo longo) no lead e na timeline.",
      parameters: {
        type: "object",
        properties: {
          resumo: { type: "string" },
          transcricao: { type: "string" },
          call_id: { type: "string" },
          resultado: { type: "string" },
          canal: {
            type: "string",
            enum: ["voice_call", "whatsapp_text", "whatsapp_audio"],
          },
          reason: { type: "string" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "transferir_para_humano",
      description:
        "Transfere o atendimento para um humano: coloca o lead em human_only, cria notificação e registra auditoria.",
      parameters: {
        type: "object",
        properties: {
          motivo: { type: "string", description: "Motivo objetivo da transferência." },
          resumo: { type: "string", description: "Resumo do contexto para o humano." },
          reason: { type: "string" },
        },
        required: ["motivo"],
      },
    },
  },
]
