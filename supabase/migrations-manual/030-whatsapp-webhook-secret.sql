-- Segredo do webhook WhatsApp configurável pelo painel do proprietário.
-- Mantém WHATSAPP_WEBHOOK_SECRET como fallback de ambiente.

alter table public.platform_settings
  add column if not exists whatsapp_webhook_secret_ciphertext text;
