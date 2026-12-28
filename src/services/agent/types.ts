import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database, Json } from "@/lib/supabase/database.types"

export type AgentChannel = "whatsapp" | "voice" | "system"

export type AgentEventType =
  | "message_received"
  | "call_completed"
  | "followup"
  | "manual"

export type AgentActorType = "ai" | "human" | "system"

/** Evento normalizado, independente do canal de origem. */
export interface AgentEvent {
  leadId: string | null
  tenantId: string
  channel: AgentChannel
  messageContent?: string | null
  audioTranscript?: string | null
  eventType: AgentEventType
  conversationId?: string | null
  contact?: string | null
  contactName?: string | null
  incomingAudio?: boolean
  /** Chave de idempotência do evento (ex.: whatsapp:<messageId>). */
  eventKey?: string | null
  payload?: Record<string, unknown>
}

export interface AgentLlmOptions {
  model: string
  temperature: number | null
  apiKey: string
  baseUrl: string
}

export interface OrchestratorInput extends AgentEvent {
  llm?: AgentLlmOptions
  lowConfidenceTranscript?: boolean
}

export interface ToolExecutionRecord {
  name: string
  ok: boolean
  erro?: string
}

export interface OrchestratorResult {
  skipped: boolean
  skipReason?: string
  duplicate?: boolean
  replyText: string | null
  tokensTotal: number
  costUsd: number
  toolsExecuted: ToolExecutionRecord[]
}

export interface ToolAuditContext {
  actorType?: AgentActorType
  operatorUserId?: string | null
  channel?: "operator"
}

export interface ToolExecutionParams {
  supabase: SupabaseClient<Database>
  workspaceId: string
  leadId: string | null
  conversationId: string | null
  eventKey: string | null
  nome: string
  argumentos: Record<string, unknown>
  /** Contexto de auditoria (ex.: ações executadas via chat do operador). */
  audit?: ToolAuditContext
}

export interface ToolExecutionResult {
  ok: boolean
  resultado?: Json
  erro?: string
}

export interface LlmToolDefinition {
  type: "function"
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

export interface LlmToolCall {
  id: string
  type: "function"
  function: {
    name: string
    arguments: string
  }
}

export interface LlmMessage {
  role: "system" | "user" | "assistant" | "tool"
  content: string | null
  tool_calls?: LlmToolCall[]
  tool_call_id?: string
  name?: string
}
