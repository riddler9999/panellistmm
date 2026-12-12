begin;

create table public.panellist_sale_reply_events (
  id bigint generated always as identity primary key,
  chat_id text not null references public.panellist_sale_conversations(chat_id),
  event_ref text not null,
  body text not null,
  received_at timestamptz not null default clock_timestamp(),
  unique(chat_id,event_ref)
);
create index on public.panellist_sale_reply_events(chat_id,id);
create table public.panellist_sale_reply_leases (
  chat_id text primary key references public.panellist_sale_conversations(chat_id),
  token uuid not null,
  through_id bigint not null,
  event_ref text not null,
  expires_at timestamptz not null
);
alter table public.panellist_sale_reply_events enable row level security;
alter table public.panellist_sale_reply_leases enable row level security;
revoke all on public.panellist_sale_reply_events, public.panellist_sale_reply_leases from public, anon, authenticated;
grant select,insert,update,delete on public.panellist_sale_reply_events,public.panellist_sale_reply_leases to service_role;
grant usage,select on sequence public.panellist_sale_reply_events_id_seq to service_role;

-- Taking over a chat cancels unsent AI work even if a worker has not
-- acquired it yet. Keep the customer messages in the inbox.
create function public.panellist_sale_discard_paused_reply_batch() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from public.panellist_sale_reply_events where chat_id=new.chat_id;
  delete from public.panellist_sale_reply_leases where chat_id=new.chat_id;
  return new;
end;
$$;
revoke execute on function public.panellist_sale_discard_paused_reply_batch() from public,anon,authenticated;
create trigger panellist_sale_discard_paused_reply_batch
after update of paused on public.panellist_sale_conversations
for each row when (new.paused is true and old.paused is distinct from new.paused)
execute function public.panellist_sale_discard_paused_reply_batch();

-- Persist the event and the reply work in the same transaction. Leave receipt, Gmail,
-- commands and intentional manual takeover on their existing deterministic paths.
create function public.panellist_sale_receive_batched(p_update jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare r jsonb;
begin
  r:=public.panellist_sale_receive_v2(p_update);
  if r->>'action' = 'agent' then
    insert into public.panellist_sale_reply_events(chat_id,event_ref,body)
    values(r->>'chat_id',r->>'ref',r->>'body') on conflict(chat_id,event_ref) do nothing;
    return jsonb_build_object('action','stop');
  end if;
  return r;
end;
$$;

-- A lease and a conversation-row lock serialize workers for the same customer.
create function public.panellist_sale_claim_reply_batch() returns jsonb
language plpgsql set search_path='' as $$
declare selected_chat text; hi bigint; tail text; lines text; tok uuid;
begin
  select c.chat_id into selected_chat
  from public.panellist_sale_conversations c
  join lateral (
    select min(e.received_at) as first_arrival, max(e.received_at) as last_arrival
    from public.panellist_sale_reply_events e where e.chat_id=c.chat_id
  ) q on q.last_arrival <= clock_timestamp() - interval '2 seconds'
  where not c.paused and not exists (
    select 1 from public.panellist_sale_reply_leases l where l.chat_id=c.chat_id and l.expires_at>clock_timestamp()
  )
  order by q.first_arrival,c.chat_id limit 1 for update of c skip locked;
  if not found then return jsonb_build_object('action','stop'); end if;
  -- Recheck while holding the same row lock as inbound updates.
  if exists(select 1 from public.panellist_sale_reply_leases l where l.chat_id=selected_chat and l.expires_at>clock_timestamp())
     or exists(select 1 from public.panellist_sale_reply_events e where e.chat_id=selected_chat and e.received_at>clock_timestamp()-interval '2 seconds')
  then return jsonb_build_object('action','stop'); end if;
  select max(e.id),string_agg(e.body,E'\n\n' order by e.id)
    into hi,lines from public.panellist_sale_reply_events e where e.chat_id=selected_chat;
  if hi is null then return jsonb_build_object('action','stop'); end if;
  select e.event_ref into tail from public.panellist_sale_reply_events e where e.id=hi;
  tok:=gen_random_uuid();
  insert into public.panellist_sale_reply_leases(chat_id,token,through_id,event_ref,expires_at)
  values(selected_chat,tok,hi,tail,clock_timestamp()+interval '3 minutes')
  on conflict(chat_id) do update set token=excluded.token,through_id=excluded.through_id,
    event_ref=excluded.event_ref,expires_at=excluded.expires_at;
  return jsonb_build_object('action','agent','chat_id',selected_chat,'ref',tail,'body',lines,'lease',tok);
end;
$$;

create function public.panellist_sale_finish_reply_batch(p_chat text,p_lease uuid,p_body text,p_product_key text) returns boolean
language plpgsql set search_path='' as $$
declare l public.panellist_sale_reply_leases; paused_now boolean; ok boolean;
begin
  select c.paused into paused_now from public.panellist_sale_conversations c
  where c.chat_id=p_chat for update;
  if not found then return false; end if;
  select a.* into l from public.panellist_sale_reply_leases a where a.chat_id=p_chat and a.token=p_lease
    and a.expires_at>clock_timestamp();
  if not found then return false; end if;
  if paused_now then
    delete from public.panellist_sale_reply_events where chat_id=p_chat;
    ok:=false;
  elsif exists(select 1 from public.panellist_sale_reply_events where chat_id=p_chat and id>l.through_id) then
    -- The next worker sees the entire batch, not just the last event.
    ok:=false;
  else
    -- Keep the live order, duplicate, latest-event and pause guards intact.
    ok:=public.panellist_sale_handle_agent_result(p_chat,l.event_ref,p_body,p_product_key);
    delete from public.panellist_sale_reply_events where chat_id=p_chat and id<=l.through_id;
  end if;
  delete from public.panellist_sale_reply_leases where chat_id=p_chat and token=p_lease;
  return ok;
end;
$$;

revoke execute on function public.panellist_sale_receive_batched(jsonb),public.panellist_sale_claim_reply_batch(),public.panellist_sale_finish_reply_batch(text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.panellist_sale_receive_batched(jsonb),public.panellist_sale_claim_reply_batch(),public.panellist_sale_finish_reply_batch(text,uuid,text,text) to service_role;
commit;
