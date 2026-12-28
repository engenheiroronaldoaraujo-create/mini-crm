-- Vincula automaticamente conversas de WhatsApp a leads pelo telefone
-- (10 últimos dígitos) dentro do mesmo workspace, quando houver um único lead
-- com aquele telefone. Cobre tanto conversas antigas sem lead_id quanto novas
-- conversas/leads criados depois.

-- 1) Backfill de conversas atuais sem vínculo.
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

-- 2) Trigger em conversations: ao inserir ou mudar contato/workspace, busca o
-- lead único pelo telefone quando lead_id estiver vazio.
create or replace function public.vincular_conversa_ao_lead()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_phone10 text;
  v_lead uuid;
  v_count integer;
begin
  if new.lead_id is not null then
    return new;
  end if;
  v_phone10 := right(regexp_replace(coalesce(new.contato, ''), '[^0-9]', '', 'g'), 10);
  if length(v_phone10) < 10 then
    return new;
  end if;

  select count(*), min(id::text)::uuid
  into v_count, v_lead
  from public.leads
  where workspace_id = new.workspace_id
    and phone_last10 = v_phone10;

  if v_count = 1 and v_lead is not null then
    new.lead_id := v_lead;
  end if;
  return new;
end;
$function$;

drop trigger if exists antes_de_vincular_conversa_lead on public.conversations;
create trigger antes_de_vincular_conversa_lead
  before insert or update of contato, lead_id, workspace_id on public.conversations
  for each row execute function public.vincular_conversa_ao_lead();

-- 3) Trigger em leads: ao inserir ou mudar telefone/workspace, vincula
-- conversas sem lead_id com o mesmo telefone (quando o telefone é único no workspace).
create or replace function public.vincular_lead_as_conversas()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_count integer;
begin
  if new.phone_last10 is null or length(new.phone_last10) < 10 then
    return new;
  end if;

  select count(*)
  into v_count
  from public.leads
  where workspace_id = new.workspace_id
    and phone_last10 = new.phone_last10;

  if v_count = 1 then
    update public.conversations
    set lead_id = new.id
    where workspace_id = new.workspace_id
      and lead_id is null
      and right(regexp_replace(coalesce(contato, ''), '[^0-9]', '', 'g'), 10) = new.phone_last10;
  end if;
  return new;
end;
$function$;

drop trigger if exists depois_de_vincular_lead_conversas on public.leads;
create trigger depois_de_vincular_lead_conversas
  after insert or update of phone, workspace_id on public.leads
  for each row execute function public.vincular_lead_as_conversas();
