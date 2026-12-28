-- Contato WhatsApp @lid + confirmação de nome e telefone pelo agente.
alter table public.leads
  add column if not exists whatsapp_lid text,
  add column if not exists contact_confirmed boolean not null default false,
  add column if not exists contact_confirmed_at timestamptz;

create index if not exists leads_ws_whatsapp_lid_idx
  on public.leads (workspace_id, whatsapp_lid)
  where whatsapp_lid is not null;

create index if not exists leads_ws_contact_confirmed_idx
  on public.leads (workspace_id, contact_confirmed);
