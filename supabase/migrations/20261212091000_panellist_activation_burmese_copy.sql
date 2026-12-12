begin;

-- Only render the Telegram copy; claiming and decryption are unchanged.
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
    case when starts_with(s.body,'Account ready. Login email: ') then
      'အကောင့်ဖွင့်ပေးပြီးပါပြီရှင်။ အောက်က လင့်ခ်ကနေ ဝင်သုံးလို့ရပါပြီ။'||E'\n\nဝင်ရမယ့် Email: '||
      substr(s.body,length('Account ready. Login email: ')+1)
    else s.body end||
    E'\nဝင်ရန်: https://www.panellistmm.com/web/login\nယာယီ Password: '||
    extensions.pgp_sym_decrypt(s.secret,
      (select v.decrypted_secret from vault.decrypted_secrets v where v.name='panellist_sales_delivery_key'))||
    E'\n\nပထမဆုံး ဝင်ပြီးတာနဲ့ Password ကို ကိုယ်ပိုင် Password အသစ် ပြောင်းထားပေးပါနော်။'
    else s.body end from sent s;
$$;

commit;
