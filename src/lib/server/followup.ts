import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/supabase/database.types"

export interface ConfigFollowUp {
  enabled: boolean
  inactivity_minutes: number
  interval_hours: number
  max_attempts: number
  business_hours_only: boolean
  template: string
  timezone: string
}

export const CONFIG_FOLLOWUP_PADRAO: ConfigFollowUp = {
  enabled: false,
  inactivity_minutes: 30,
  interval_hours: 24,
  max_attempts: 2,
  business_hours_only: true,
  template: "Olá, ficou alguma dúvida?",
  timezone: "America/Sao_Paulo",
}

export type StatusInscricaoFollowUp =
  | "ativo"
  | "pausado"
  | "concluido"
  | "cancelado"

export type TipoEventoFollowUp =
  | "inscrito"
  | "tentativa_enviada"
  | "tentativa_falha"
  | "resposta"
  | "pausado"
  | "retomado"
  | "concluido"
  | "cancelado"

export async function obterConfigFollowUp(
  supabase: SupabaseClient<Database>,
  workspaceId: string
): Promise<ConfigFollowUp> {
  const { data } = await supabase
    .from("workspace_settings")
    .select(
      "followup_enabled, followup_inactivity_minutes, followup_interval_hours, followup_max_attempts, followup_business_hours_only, followup_template, timezone"
    )
    .eq("workspace_id", workspaceId)
    .maybeSingle()
  if (!data) return CONFIG_FOLLOWUP_PADRAO
  return {
    enabled: Boolean(data.followup_enabled),
    inactivity_minutes: Number(data.followup_inactivity_minutes || 30),
    interval_hours: Number(data.followup_interval_hours || 24),
    max_attempts: Number(data.followup_max_attempts || 2),
    business_hours_only: Boolean(data.followup_business_hours_only),
    template: data.followup_template || CONFIG_FOLLOWUP_PADRAO.template,
    timezone: data.timezone || "America/Sao_Paulo",
  }
}

export async function registrarEventoFollowUp(
  supabase: SupabaseClient<Database>,
  params: {
    workspaceId: string
    leadId: string
    enrollmentId?: string | null
    tipo: TipoEventoFollowUp
    detalhe?: string | null
  }
) {
  const { error } = await supabase.from("lead_followup_events").insert({
    workspace_id: params.workspaceId,
    lead_id: params.leadId,
    enrollment_id: params.enrollmentId ?? null,
    tipo: params.tipo,
    detalhe: params.detalhe ?? null,
  })
  if (error) {
    console.error("[followup] falha ao registrar evento:", error.message)
  }
}

/**
 * Resposta recebida do contato: reinicia a contagem apenas quando o lead está
 * no estágio Follow-up Automático. Leads fora do estágio nunca são agendados.
 */
export async function agendarFollowUpPorResposta(
  supabase: SupabaseClient<Database>,
  params: { workspaceId: string; conversaId: string; config: ConfigFollowUp }
) {
  const agora = new Date()

  const { data: conversa } = await supabase
    .from("conversations")
    .select("lead_id")
    .eq("id", params.conversaId)
    .eq("workspace_id", params.workspaceId)
    .maybeSingle()

  const leadId = conversa?.lead_id ?? null

  let agendar: string | null = null
  if (leadId) {
    const { data: lead } = await supabase
      .from("leads")
      .select("status")
      .eq("id", leadId)
      .eq("workspace_id", params.workspaceId)
      .maybeSingle()

    if (lead?.status === "followup") {
      agendar = new Date(
        agora.getTime() + params.config.inactivity_minutes * 60000
      ).toISOString()

      const { data: inscricao } = await supabase
        .from("lead_followups")
        .select("id, status")
        .eq("lead_id", leadId)
        .eq("workspace_id", params.workspaceId)
        .maybeSingle()

      if (
        inscricao &&
        (inscricao.status === "ativo" || inscricao.status === "pausado")
      ) {
        await supabase
          .from("lead_followups")
          .update({
            attempts: 0,
            last_inbound_at: agora.toISOString(),
            next_attempt_at: agendar,
            last_error: null,
            updated_at: agora.toISOString(),
          })
          .eq("id", inscricao.id)
          .eq("workspace_id", params.workspaceId)

        await registrarEventoFollowUp(supabase, {
          workspaceId: params.workspaceId,
          leadId,
          enrollmentId: inscricao.id,
          tipo: "resposta",
          detalhe: "Contato respondeu: contagem de tentativas reiniciada.",
        })
      } else if (!inscricao) {
        const { data: criada } = await supabase
          .from("lead_followups")
          .insert({
            workspace_id: params.workspaceId,
            lead_id: leadId,
            status: "ativo",
            attempts: 0,
            last_inbound_at: agora.toISOString(),
            next_attempt_at: agendar,
            started_at: agora.toISOString(),
            updated_at: agora.toISOString(),
          })
          .select("id")
          .maybeSingle()
        if (criada) {
          await registrarEventoFollowUp(supabase, {
            workspaceId: params.workspaceId,
            leadId,
            enrollmentId: criada.id,
            tipo: "resposta",
            detalhe: "Contato respondeu: contagem de tentativas reiniciada.",
          })
        }
      }
    }
  }

  // Mantém os campos legados da conversa coerentes, sem alimentar o cron antigo.
  await supabase
    .from("conversations")
    .update({
      last_inbound_at: agora.toISOString(),
      followup_attempts: 0,
      followup_next_at: null,
      followup_stopped: true,
    })
    .eq("id", params.conversaId)
    .eq("workspace_id", params.workspaceId)

  return { leadId, agendadoPara: agendar }
}

/** Impede novos follow-ups (humano, opt-out ou conversa encerrada). */
export async function pararFollowUp(
  supabase: SupabaseClient<Database>,
  params: { workspaceId: string; conversaId: string }
) {
  await supabase
    .from("conversations")
    .update({ followup_stopped: true, followup_next_at: null })
    .eq("id", params.conversaId)
    .eq("workspace_id", params.workspaceId)
}

export function textoFollowUp(template: string, nomeLead?: string | null): string {
  const primeiroNome = (nomeLead || "").trim().split(/\s+/)[0] || ""
  return template
    .replaceAll("{{nome}}", primeiroNome)
    .replaceAll("{{primeiro_nome}}", primeiroNome)
    .trim()
}
