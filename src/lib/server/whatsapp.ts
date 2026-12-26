import { createAdminClient } from "@/lib/supabase/admin"
import { descriptografarSegredo } from "@/lib/server/secrets"

export interface SegredoWebhookWhatsapp {
  segredo: string | null
  origem: "database" | "env" | "none"
}

/**
 * Segredo do webhook WhatsApp: configuração do proprietário no painel
 * (criptografada em platform_settings) com fallback para WHATSAPP_WEBHOOK_SECRET.
 */
export async function obterSegredoWebhookWhatsapp(): Promise<SegredoWebhookWhatsapp> {
  const admin = createAdminClient()
  const { data } = admin
    ? await admin
        .from("platform_settings")
        .select("whatsapp_webhook_secret_ciphertext")
        .eq("id", true)
        .maybeSingle()
    : { data: null }

  const dbSegredo = descriptografarSegredo(data?.whatsapp_webhook_secret_ciphertext)
  if (dbSegredo) return { segredo: dbSegredo, origem: "database" }
  const envSegredo = process.env.WHATSAPP_WEBHOOK_SECRET?.trim() || null
  return { segredo: envSegredo, origem: envSegredo ? "env" : "none" }
}
