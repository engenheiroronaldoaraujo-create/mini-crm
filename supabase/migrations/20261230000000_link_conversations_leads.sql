-- Backfill de conversas legadas sem lead_id: vincula pelo telefone
-- (10 últimos dígitos) dentro do mesmo workspace quando houver um único lead.
update public.conversations c
set lead_id = l.id
from public.leads l
where c.lead_id is null
  and c.workspace_id = l.workspace_id
  and l.phone_last10 is not null
  and right(regexp_replace(coalesce(c.contato, ''), '[^0-9]', '', 'g'), 10) = l.phone_last10
  and (
    select count(*)
    from public.leads l2
    where l2.workspace_id = c.workspace_id
      and l2.phone_last10 = l.phone_last10
  ) = 1;
