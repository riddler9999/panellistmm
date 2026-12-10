alter table public.panellist_sale_delivery
  add column order_id uuid references public.panellist_sale_orders(id);
create unique index panellist_sale_activation_delivery on public.panellist_sale_delivery(order_id)
  where kind='credential';

create or replace function public.panellist_sale_receive(p_update jsonb)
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
  photo text := coalesce(message->'photo'->(-1)->>'file_id',
    case when message->'document'->>'mime_type' in ('image/jpeg','image/png','image/webp')
      then message->'document'->>'file_id' end);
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
  elsif msg in ('/start','/services','/order') then
    select left(string_agg(format('%s — %s MMK | /order %s', c.title, c.price_mmk, c.fact_key), E'\n'
      order by c.title), 3700)
    into reply from public.panellist_sale_catalog c where c.active;
    reply := coalesce(reply,'လောလောဆယ် ဝယ်ယူနိုင်တဲ့ service မရှိသေးပါဘူး။');
  elsif current_order.payment_status='approved' and current_order.activation_status='waiting'
    and length(substring(msg from '[A-Za-z0-9._%+~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}')) <= 254 then
    update public.panellist_sale_orders
      set customer_email=lower(substring(msg from '[A-Za-z0-9._%+~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}')),
          activation_status='requested',updated_at=clock_timestamp()
      where id=current_order.id and activation_status='waiting';
    reply := 'Email ရပါပြီ။ Admin က account ဖွင့်ပေးနေပါတယ်။';
  elsif paused_now then
    return jsonb_build_object('action','stop');
  else
    return jsonb_build_object('action','agent','chat_id',chat,'ref',event_ref,'body',left(msg,4000));
  end if;

  insert into public.panellist_sale_delivery(id,chat_id,body,kind) values(gen_random_uuid(),chat,reply,'notice');
  return jsonb_build_object('action','stop');
end;
$$;

create or replace function public.panellist_sale_review(p_order_id uuid, p_decision text)
returns boolean
language sql
set search_path = ''
as $$
  with reviewed as (
    update public.panellist_sale_orders
    set payment_status = p_decision, updated_at = clock_timestamp(),
      activation_status = case when p_decision = 'approved' and customer_email is not null then 'requested' else 'waiting' end
    where id = p_order_id and payment_status = 'review' and slip_ref is not null and p_decision in ('approved','rejected')
    returning chat_id
  ), queued as (
    insert into public.panellist_sale_delivery(id, chat_id, body)
    select gen_random_uuid(), chat_id,
      case when p_decision = 'approved'
        then 'ငွေလွှဲကို အတည်ပြုပြီးပါပြီ။ Account ဖွင့်ရန် သုံးမယ့် email လိပ်စာ ပို့ပေးပါ။'
        else 'ဒီငွေလွှဲကို အတည်ပြုလို့မရသေးပါ။ Admin ကို အချက်အလက်ပြန်မေးနိုင်ပါတယ်။ Order အသစ်တင်ဖို့ /services ကို နှိပ်ပေးပါ။'
      end
    from reviewed
  )
  select exists (select from reviewed);
$$;

create or replace function public.panellist_sale_complete(p_order_id uuid, p_password text)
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
  insert into public.panellist_sale_delivery(id,chat_id,body,kind,secret,order_id)
    values(gen_random_uuid(),account.chat_id,'Account ready. Login email: '||account.customer_email,
      'credential',extensions.pgp_sym_encrypt(p_password,encryption_key),account.id);
  return true;
end;
$$;

create or replace function public.panellist_sale_claim_delivery()
returns table(id uuid,chat_id text,kind text,body text)
language sql
set search_path = ''
as $$
  with expired as (
    update public.panellist_sale_delivery set status='failed', secret=null, updated_at=clock_timestamp()
      where status='sending' and updated_at <= clock_timestamp() - interval '5 minutes'
  ), next as (
    select d.id from public.panellist_sale_delivery d
    join public.panellist_sale_conversations c on c.chat_id=d.chat_id
    where d.status='queued' and (d.kind<>'agent' or not c.paused)
      and not exists (select from public.panellist_sale_delivery active
        where active.chat_id=d.chat_id and active.status='sending'
          and active.updated_at > clock_timestamp() - interval '5 minutes')
    order by d.created_at,d.id
    limit 1 for update of c, d skip locked
  ), sent as (
    update public.panellist_sale_delivery d set status='sending',updated_at=clock_timestamp()
    where d.id in (select next.id from next)
    returning d.id,d.chat_id,d.kind,d.body,d.secret
  )
  select s.id,s.chat_id,s.kind,case when s.kind='credential' then
    s.body||E'\nLogin: https://www.panellistmm.com/web/login\nInitial password: '||extensions.pgp_sym_decrypt(s.secret,
      (select v.decrypted_secret from vault.decrypted_secrets v where v.name='panellist_sales_delivery_key'))||E'\nPlease change this password after signing in.'
    else s.body end from sent s;
$$;

create or replace function public.panellist_sale_finish_delivery(p_id uuid, p_success boolean)
returns boolean
language sql
set search_path = ''
as $$
  with completed as (
    update public.panellist_sale_delivery d
    set status=case when p_success then 'sent' else 'failed' end,
      secret = null, updated_at=clock_timestamp()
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
