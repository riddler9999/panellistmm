alter table public.panellist_sale_delivery
  add column kind text not null default 'admin'
    check (kind in ('admin','agent','notice','mmqr','credential')),
  add column secret bytea;

select vault.create_secret(
  encode(extensions.gen_random_bytes(32), 'hex'),
  'panellist_sales_delivery_key',
  'Encrypt short-lived initial account passwords in the Panellist Telegram delivery queue'
)
where not exists (select from vault.secrets where name = 'panellist_sales_delivery_key');

create function public.panellist_sale_receive(p_update jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  message jsonb := p_update->'message';
  chat text := message->'chat'->>'id';
  event_ref text := p_update->>'update_id';
  sender_name text := trim(concat_ws(' ', message->'from'->>'first_name', message->'from'->>'last_name'));
  msg text := coalesce(message->>'text', message->>'caption', '');
  photo text := message->'photo'->(-1)->>'file_id';
  paused_now boolean;
  current_order public.panellist_sale_orders;
  item public.panellist_sale_catalog;
  chosen text;
  reply text;
begin
  if message->'chat'->>'type' is distinct from 'private' or chat is null
     or chat !~ '^[1-9][0-9]{0,19}$' or message->'from'->>'id' is distinct from chat
     or event_ref is null or event_ref !~ '^[0-9]{1,20}$' then
    return jsonb_build_object('action','stop');
  end if;
  if msg = '' and photo is null then return jsonb_build_object('action','stop'); end if;

  insert into public.panellist_sale_conversations(chat_id, customer_name, handle)
    values(chat, left(coalesce(nullif(sender_name, ''), 'Telegram customer'),160), message->'from'->>'username')
    on conflict(chat_id) do update set customer_name = excluded.customer_name, handle = excluded.handle;
  select c.paused into paused_now from public.panellist_sale_conversations c where c.chat_id=chat for update;
  insert into public.panellist_sale_messages(chat_id,channel_ref,sender,body)
    values(chat,'telegram:'||event_ref,'customer', case when photo is null then left(msg,4000)
        else left(concat('[Transfer screenshot] ', msg),4000) end)
    on conflict(chat_id,channel_ref) do nothing;
  if not found then return jsonb_build_object('action','stop'); end if;
  update public.panellist_sale_conversations set updated_at=clock_timestamp() where chat_id=chat;
  if paused_now then return jsonb_build_object('action','stop'); end if;

  select o.* into current_order from public.panellist_sale_orders o
    where o.chat_id=chat and o.payment_status<>'rejected' and o.activation_status<>'ready'
    order by o.created_at desc limit 1;

  if photo is not null then
    if current_order.payment_status='waiting' then
      return jsonb_build_object('action','photo','chat_id',chat,'order_id',current_order.id,'file_id',photo);
    elsif current_order.payment_status='review' then
      reply := 'လွှဲစလစ် ရပြီးပါပြီ။ Admin အတည်ပြုတာကို စောင့်ပေးပါ။';
    else
      reply := 'လွှဲစလစ်မပို့ခင် /services နဲ့ Service ရွေးပြီး order တင်ပေးပါ။';
    end if;
  elsif msg ~ '^/order[[:space:]]+' then
    chosen := lower(trim(regexp_replace(msg,'^/order[[:space:]]+','')));
    select c.* into item from public.panellist_sale_catalog c where lower(c.fact_key)=chosen and c.active limit 1;
    if item.fact_key is null then
      reply := 'Service ကို ရှာမတွေ့ပါဘူး။ /services မှာ လက်ရှိစာရင်း ကြည့်ပေးပါ။';
    elsif current_order.id is not null then
      reply := 'ဆက်လုပ်နေတဲ့ order ရှိပါတယ်။ Order ရဲ့ လက်ရှိအခြေအနေကို Admin က စစ်ပေးနိုင်ပါတယ်။';
    else
      insert into public.panellist_sale_orders(chat_id,product_key,product_title,amount_mmk)
        values(chat,item.fact_key,item.title,item.price_mmk);
      insert into public.panellist_sale_delivery(id,chat_id,body,kind) values(
        gen_random_uuid(),chat,format('%s — %s MMK။ MMQR နဲ့ လွှဲပြီး ငွေလွှဲစလစ် ပို့ပေးပါ။',item.title,item.price_mmk),'mmqr');
      return jsonb_build_object('action','stop');
    end if;
  elsif msg in ('/start','/services') then
    select left(string_agg(format('%s — %s MMK | /order %s', c.title, c.price_mmk, c.fact_key), E'\n'
      order by c.title), 3700)
    into reply from public.panellist_sale_catalog c where c.active;
    reply := coalesce(reply,'လောလောဆယ် ဝယ်ယူနိုင်တဲ့ service မရှိသေးပါဘူး။');
  elsif current_order.payment_status='approved' and current_order.activation_status='waiting'
    and length(trim(msg)) <= 254 and trim(msg) ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    update public.panellist_sale_orders set customer_email=lower(trim(msg)),activation_status='requested',updated_at=clock_timestamp()
      where id=current_order.id and activation_status='waiting';
    reply := 'Email ရပါပြီ။ Admin က account ဖွင့်ပေးနေပါတယ်။';
  else
    return jsonb_build_object('action','agent','chat_id',chat,'ref',event_ref,'body',left(msg,4000));
  end if;

  insert into public.panellist_sale_delivery(id,chat_id,body,kind) values(gen_random_uuid(),chat,reply,'notice');
  return jsonb_build_object('action','stop');
end;
$$;

create function public.panellist_sale_save_slip(p_order_id uuid, p_file_id text, p_type text, p_base64 text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare chat text;
begin
  if p_file_id is null or p_type not in ('image/jpeg','image/png','image/webp') or
     p_base64 is null or length(p_base64) not between 24 and 7*1024*1024 then return false; end if;
  update public.panellist_sale_orders set slip_ref=p_file_id,payment_status='review',updated_at=clock_timestamp()
    where id=p_order_id and payment_status='waiting' returning chat_id into chat;
  if chat is null then return false; end if;
  insert into public.panellist_sale_slips(order_id,content_type,file_base64) values(p_order_id,p_type,p_base64);
  insert into public.panellist_sale_delivery(id,chat_id,body,kind) values
    (gen_random_uuid(),chat,'ငွေလွှဲစလစ် ရပါပြီ။ Admin စစ်ဆေးပြီး အခြေအနေ ပြန်ပြောပေးပါမယ်။','notice');
  return true;
end;
$$;

create function public.panellist_sale_agent_reply(p_chat text, p_event_ref text, p_body text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare allowed boolean;
begin
  if nullif(trim(p_body),'') is null then return false; end if;
  select not paused into allowed from public.panellist_sale_conversations where chat_id=p_chat for update;
  if not coalesce(allowed,false) then return false; end if;
  insert into public.panellist_sale_delivery(id,chat_id,body,kind)
    values(md5('panellist-agent:'||p_chat||':'||p_event_ref)::uuid,p_chat,left(trim(p_body),4000),'agent')
    on conflict (id) do nothing;
  return found;
end;
$$;

create function public.panellist_sale_complete(p_order_id uuid, p_password text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  account public.panellist_sale_orders;
  encryption_key text;
begin
  if p_password is null or length(trim(p_password)) < 8 or length(p_password)>128 then return false; end if;
  select decrypted_secret into strict encryption_key from vault.decrypted_secrets where name='panellist_sales_delivery_key';
  update public.panellist_sale_orders set activation_status='ready',updated_at=clock_timestamp()
    where id=p_order_id and payment_status='approved' and activation_status='requested'
    returning * into account;
  if account.id is null then return false; end if;
  insert into public.panellist_sale_delivery(id,chat_id,body,kind,secret)
    values(gen_random_uuid(),account.chat_id,'Account ready. Login email: '||account.customer_email,
      'credential',extensions.pgp_sym_encrypt(p_password,encryption_key));
  return true;
end;
$$;

create function public.panellist_sale_claim_delivery()
returns table(id uuid,chat_id text,kind text,body text)
language sql
set search_path = ''
as $$
  with next as (
    select d.id from public.panellist_sale_delivery d
    join public.panellist_sale_conversations c on c.chat_id=d.chat_id
    where d.status='queued' and (d.kind<>'agent' or not c.paused)
    order by d.created_at,d.id
    limit 1 for update of d skip locked
  ), sent as (
    update public.panellist_sale_delivery d set status='sending',updated_at=clock_timestamp()
    where d.id in (select next.id from next)
    returning d.id,d.chat_id,d.kind,d.body,d.secret
  )
  select s.id,s.chat_id,s.kind,case when s.kind='credential' then
    s.body||E'\nInitial password: '||extensions.pgp_sym_decrypt(s.secret,
      (select v.decrypted_secret from vault.decrypted_secrets v where v.name='panellist_sales_delivery_key'))
    else s.body end from sent s;
$$;

create function public.panellist_sale_finish_delivery(p_id uuid, p_success boolean)
returns boolean
language sql
set search_path = ''
as $$
  with completed as (
    update public.panellist_sale_delivery d
    set status=case when p_success then 'sent' else 'failed' end,
      secret = case when p_success then null else d.secret end, updated_at=clock_timestamp()
    where d.id=p_id and d.status='sending'
    returning d.id,d.chat_id,d.kind,d.body
  ), recorded as (
    insert into public.panellist_sale_messages(chat_id,channel_ref,sender,body)
    select c.chat_id,'delivery:'||c.id,
      case when c.kind='agent' then 'agent' else 'admin' end,
      case when c.kind='credential' then 'Account login instructions sent.' else c.body end
    from completed c where p_success
    on conflict (chat_id,channel_ref) do nothing
  )
  select exists(select from completed);
$$;

revoke all on function public.panellist_sale_receive(jsonb), public.panellist_sale_save_slip(uuid,text,text,text),
 public.panellist_sale_agent_reply(text,text,text), public.panellist_sale_complete(uuid,text),
 public.panellist_sale_claim_delivery(), public.panellist_sale_finish_delivery(uuid,boolean)
 from public, anon, authenticated, service_role;
grant execute on function public.panellist_sale_complete(uuid,text) to service_role;
