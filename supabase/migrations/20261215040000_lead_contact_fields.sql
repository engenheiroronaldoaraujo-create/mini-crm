-- Contato alternativo/responsável capturado pela IA durante uma ligação.
alter table public.leads
  add column if not exists contact_name text,
  add column if not exists contact_phone text,
  add column if not exists contact_role text,
  add column if not exists contact_notes text,
  add column if not exists contact_saved_at timestamptz;
