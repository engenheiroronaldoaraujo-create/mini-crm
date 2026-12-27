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

/** Reinicia a contagem quando o contato responde. */
export async function agendarFollowUpPorResposta(
  supabase: SupabaseClient<Database>,
  params: { workspaceId: string; conversaId: string; config: ConfigFollowUp }
) {
  const agora = new Date()
  await supabase
    .from("conversations")
    .update({
      last_inbound_at: agora.toISOString(),
      followup_attempts: 0,
      followup_next_at: params.config.enabled
        ? new Date(
            agora.getTime() + params.config.inactivity_minutes * 60000
          ).toISOString()
        : null,
      followup_stopped: false,
    })
    .eq("id", params.conversaId)
    .eq("workspace_id", params.workspaceId)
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
