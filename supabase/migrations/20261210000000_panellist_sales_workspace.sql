-- Panellist Sales workspace. Existing HR tables and policies are managed separately.
create table public.panellist_sale_catalog (
  fact_key text primary key,
  title text not null check (length(trim(title)) between 1 and 160),
  category text not null default 'pricing',
  price_mmk integer not null check (price_mmk >= 0),
  answer_my text,
  answer_en text,
  access_term text,
  reply_style text,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.panellist_sale_conversations (
  chat_id text primary key check (chat_id ~ '^[1-9][0-9]{0,19}$'),
  customer_name text not null,
  handle text,
  paused boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.panellist_sale_messages (
  id bigint generated always as identity primary key,
  chat_id text not null references public.panellist_sale_conversations(chat_id),
  channel_ref text not null,
  sender text not null check (sender in ('customer','agent','admin')),
  body text not null,
  created_at timestamptz not null default now(),
  unique (chat_id, channel_ref)
);
create index panellist_sale_messages_conversation on public.panellist_sale_messages(chat_id, id desc);

create table public.panellist_sale_orders (
  id uuid primary key default gen_random_uuid(),
  chat_id text not null references public.panellist_sale_conversations(chat_id),
  product_key text not null references public.panellist_sale_catalog(fact_key),
  product_title text not null,
  amount_mmk integer not null check (amount_mmk >= 0),
  payment_status text not null default 'waiting' check (payment_status in ('waiting','review','approved','rejected')),
  activation_status text not null default 'waiting' check (activation_status in ('waiting','requested','ready')),
  customer_email text,
  slip_ref text,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (activation_status = 'waiting' or (payment_status = 'approved' and customer_email is not null))
);
create index panellist_sale_orders_conversation on public.panellist_sale_orders(chat_id, created_at desc);
create unique index panellist_sale_orders_one_open on public.panellist_sale_orders(chat_id)
  where payment_status <> 'rejected' and activation_status <> 'ready';
create unique index panellist_sale_orders_slip_ref on public.panellist_sale_orders(chat_id, slip_ref) where slip_ref is not null;

create table public.panellist_sale_slips (
  order_id uuid primary key references public.panellist_sale_orders(id),
  content_type text not null check (content_type in ('image/jpeg','image/png','image/webp')),
  file_base64 text not null check (length(file_base64) <= 7 * 1024 * 1024)
);

create table public.panellist_sale_delivery (
  id uuid primary key,
  chat_id text not null references public.panellist_sale_conversations(chat_id),
  body text not null check (length(trim(body)) between 1 and 4000),
  status text not null default 'queued' check (status in ('queued','sending','sent','failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index panellist_sale_delivery_queued on public.panellist_sale_delivery(created_at) where status = 'queued';

alter table public.panellist_sale_catalog enable row level security;
alter table public.panellist_sale_conversations enable row level security;
alter table public.panellist_sale_messages enable row level security;
alter table public.panellist_sale_orders enable row level security;
alter table public.panellist_sale_slips enable row level security;
alter table public.panellist_sale_delivery enable row level security;

revoke all on public.panellist_sale_catalog, public.panellist_sale_conversations, public.panellist_sale_messages,
  public.panellist_sale_orders, public.panellist_sale_slips, public.panellist_sale_delivery from anon, authenticated;
grant select, insert, update on public.panellist_sale_catalog, public.panellist_sale_conversations,
  public.panellist_sale_orders, public.panellist_sale_slips, public.panellist_sale_delivery to service_role;
grant select, insert on public.panellist_sale_messages to service_role;
grant usage, select on sequence public.panellist_sale_messages_id_seq to service_role;

create function public.panellist_sale_queue_reply(p_chat_id text, p_id uuid, p_body text)
returns boolean
language sql
set search_path = ''
as $$
  with queued as (
    insert into public.panellist_sale_delivery(id, chat_id, body)
    select p_id, chat_id, p_body from public.panellist_sale_conversations where chat_id = p_chat_id
    on conflict (id) do nothing returning chat_id
  ), paused as (
    update public.panellist_sale_conversations c set paused = true, updated_at = clock_timestamp()
    where c.chat_id in (select chat_id from queued) returning c.chat_id
  )
  select exists (select from paused) or exists (
    select from public.panellist_sale_delivery where id = p_id and chat_id = p_chat_id and body = p_body
  );
$$;

create function public.panellist_sale_review(p_order_id uuid, p_decision text)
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
        then 'ငွေလွှဲကို အတည်ပြုပြီးပါပြီ။ Account ဖွင့်ရန် သင့်အမည်နဲ့ Gmail လိပ်စာ ပေးပါ။'
        else 'ဒီငွေလွှဲကို အတည်ပြုလို့မရသေးပါ။ အချက်အလက် ပြန်စစ်ပြီး စလစ်ကို ပြန်ပို့ပေးပါ။'
      end
    from reviewed
  )
  select exists (select from reviewed);
$$;

revoke all on function public.panellist_sale_queue_reply(text, uuid, text),
  public.panellist_sale_review(uuid, text) from public, anon, authenticated;
grant execute on function public.panellist_sale_queue_reply(text, uuid, text),
  public.panellist_sale_review(uuid, text) to service_role;
