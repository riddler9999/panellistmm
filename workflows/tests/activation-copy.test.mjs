import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
test('queued legacy activation is rendered in Burmese, normal notices unchanged', async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
   create schema extensions; create schema vault;
   create table vault.decrypted_secrets(name text,decrypted_secret text);
   insert into vault.decrypted_secrets values('panellist_sales_delivery_key','fixture-key');
   create function extensions.pgp_sym_decrypt(bytea,text) returns text language sql as $$ select convert_from($1,'UTF8') $$;
   create table panellist_sale_conversations(chat_id text,paused boolean);
   create table panellist_sale_delivery(id uuid default gen_random_uuid(),chat_id text,body text,kind text,secret bytea,
     status text default 'queued', created_at timestamptz default clock_timestamp(), updated_at timestamptz default clock_timestamp());
   insert into panellist_sale_conversations values('fixture',false);
   insert into panellist_sale_delivery(chat_id,body,kind,secret) values
    ('fixture','Account ready. Login email: sample@example.invalid','credential',convert_to('fixture-password','UTF8')),
    ('fixture','အရင်အတိုင်းပို့မယ့်စာ','notice',null);`);
  await db.exec(await readFile(new URL('../../supabase/migrations/20261212091000_panellist_activation_burmese_copy.sql',import.meta.url),'utf8'));
  const x=(await db.query('select * from panellist_sale_claim_delivery()')).rows[0];
  assert.match(x.body,/^အကောင့်ဖွင့်ပေးပြီးပါပြီရှင်။/);
  for(const s of ['sample@example.invalid','https://www.panellistmm.com/web/login','fixture-password','ပြောင်းထားပေးပါနော်']) assert.ok(x.body.includes(s));
  assert.ok(!x.body.includes('Account ready.'));
  assert.equal((await db.query('select * from panellist_sale_claim_delivery()')).rows.length,0);
  await db.query("update panellist_sale_delivery set status='sent' where id=$1",[x.id]);
  assert.equal((await db.query('select * from panellist_sale_claim_delivery()')).rows[0].body,'အရင်အတိုင်းပို့မယ့်စာ');
 }finally{await db.close();}
});
