-- Garante payload completo nas mudanças enviadas pelo Supabase Realtime
-- (filtros por workspace_id/conversation_id em INSERT/UPDATE/DELETE).
alter table public.conversations replica identity full;
alter table public.conversation_messages replica identity full;
