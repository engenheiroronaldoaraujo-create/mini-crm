-- Permite recuperar itens presos em 'dialing' por falha do worker (claim expirado).
create or replace function public.claim_next_call_job(p_worker text)
returns table (
  campaign_lead_id uuid,
  campaign_id uuid,
  workspace_id uuid,
  lead_id uuid,
  phone text,
  mode text,
  agent_id uuid,
  telephony_config_id uuid,
  caller_id text,
  attempt_number integer,
  max_attempts integer,
  concurrency integer
) language plpgsql security definer set search_path = public as $$
declare v_row record;
begin
  select cl.id as cl_id, c.id as c_id, c.workspace_id as ws_id, cl.lead_id as l_id,
         cl.phone as ph, c.modo as md, c.agent_id as ag_id, c.telephony_config_id as tc_id,
         c.caller_id as caller,
         case when cl.status = 'dialing' then cl.attempts else cl.attempts + 1 end as attempt,
         c.max_attempts as max_att, c.concurrency as conc
  into v_row
  from public.call_campaign_leads cl
  join public.call_campaigns c on c.id = cl.campaign_id
  where (
      (cl.status in ('pending', 'scheduled') and cl.next_attempt_at <= now())
      or (cl.status = 'dialing' and cl.claimed_at < now() - interval '16 minutes')
    )
    and cl.attempts < c.max_attempts
    and c.status = 'active'
    and (c.starts_at is null or c.starts_at <= now())
    and (c.ends_at is null or c.ends_at >= now())
    and (now() at time zone c.timezone)::time >= c.window_start
    and (now() at time zone c.timezone)::time < c.window_end
  order by cl.priority desc, cl.next_attempt_at asc, cl.created_at asc
  for update of cl skip locked
  limit 1;

  if v_row.cl_id is null then return; end if;

  update public.call_campaign_leads
  set status = 'dialing',
      attempts = case when status = 'dialing' then attempts else attempts + 1 end,
      claimed_at = now(), claimed_by = p_worker, updated_at = now()
  where id = v_row.cl_id;

  campaign_lead_id := v_row.cl_id;
  campaign_id := v_row.c_id;
  workspace_id := v_row.ws_id;
  lead_id := v_row.l_id;
  phone := v_row.ph;
  mode := v_row.md;
  agent_id := v_row.ag_id;
  telephony_config_id := v_row.tc_id;
  caller_id := v_row.caller;
  attempt_number := v_row.attempt;
  max_attempts := v_row.max_att;
  concurrency := v_row.conc;
  return next;
end;
$$;

revoke all on function public.claim_next_call_job(text) from public, anon, authenticated;
grant execute on function public.claim_next_call_job(text) to service_role;
