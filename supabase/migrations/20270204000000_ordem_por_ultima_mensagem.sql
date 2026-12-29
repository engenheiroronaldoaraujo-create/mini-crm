-- Mantém a ordenação das conversas pela última mensagem mesmo quando rotinas
-- de sincronização atualizam apenas vínculos (ex.: lead_id). Mudanças de
-- status/responsável continuam atualizando updated_at; valores explícitos de
-- updated_at (como o timestamp da última mensagem) são respeitados.

create or replace function public.tocar_updated_at()
returns trigger language plpgsql as $$
begin
  if new.updated_at is not distinct from old.updated_at then
    if new.status is distinct from old.status
       or new.responsavel is distinct from old.responsavel then
      new.updated_at = now();
    end if;
  end if;
  return new;
end $$;

-- Recoloca no timestamp da última mensagem todas as conversas que contêm
-- histórico importado (corrige bumps feitos por updates de vínculo no sync).
update public.conversations c
set updated_at = x.ultima
from (
  select conversation_id, max(created_at) as ultima
  from public.conversation_messages
  group by conversation_id
) x
where c.id = x.conversation_id
  and exists (
    select 1
    from public.conversation_messages m
    where m.conversation_id = c.id and m.importada = true
  );
