-- Configuração da integração Asaas do proprietário, separada dos clientes.
-- Credenciais ficam criptografadas em platform_settings (mesmo padrão da IA nativa).

alter table public.platform_settings
  add column if not exists asaas_env text not null default 'production'
    check (asaas_env in ('sandbox', 'production')),
  add column if not exists asaas_base_url text,
  add column if not exists asaas_api_key_ciphertext text,
  add column if not exists asaas_api_key_hint text,
  add column if not exists asaas_webhook_token_ciphertext text;
