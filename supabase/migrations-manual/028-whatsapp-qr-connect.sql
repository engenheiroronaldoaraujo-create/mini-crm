-- Estado de conexão por QR Code e registro automático de webhook por instância.

alter table public.whatsapp_instances
  add column if not exists connection_status text not null default 'pending'
    check (connection_status in ('pending', 'connected', 'disconnected')),
  add column if not exists phone_number text,
  add column if not exists webhook_configured boolean not null default false,
  add column if not exists connected_at timestamptz,
  add column if not exists qr_generated_at timestamptz;
