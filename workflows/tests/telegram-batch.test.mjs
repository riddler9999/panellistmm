import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create table panellist_sale_conversations (chat_id text primary key,paused boolean default false);
 create table panellist_sale_messages(id bigint generated always as identity primary key,chat_id text,channel_ref text,sender text,body text, unique(chat_id,channel_ref));
 create table result_sink(chat text,ref text,reply text,product text,unique(chat,ref));
 create function panellist_sale_receive_v2(j jsonb) returns jsonb language plpgsql set search_path=public as $$
 declare c text:=j->>'chat'; e text:=j->>'ref'; b text:=j->>'body';
 begin
 insert into panellist_sale_conversations values(c,false) on conflict do nothing;
 perform 1 from panellist_sale_conversations where chat_id=c for update;
 insert into panellist_sale_messages(chat_id,channel_ref,sender,body) values(c,'telegram:'||e,'customer',b) on conflict do nothing;
 if not found then return '{"action":"stop"}'; end if;
 return jsonb_build_object('action',coalesce(j->>'action','agent'),'chat_id',c,'ref',e,'body',b);
 end $$;
 create function panellist_sale_handle_agent_result(c text,e text,b text,p text) returns boolean language plpgsql set search_path=public as $$
 begin
 if (select channel_ref from panellist_sale_messages where chat_id=c and sender='customer' order by id desc limit 1) is distinct from 'telegram:'||e then return false; end if;
 insert into result_sink values(c,e,b,p) on conflict do nothing; return found;
 end $$;`);
await db.exec(await readFile(new URL('../../supabase/migrations/20261212090000_panellist_sales_reply_batches.sql',import.meta.url),'utf8'));
const sql=async(q,p=[])=> (await db.query(q,p)).rows;
const receive=(chat,ref,body,action='agent')=>sql('select panellist_sale_receive_batched($1) as r',[JSON.stringify({chat,ref,body,action})]);
const claim=async()=> (await sql('select panellist_sale_claim_reply_batch() as r'))[0].r;
const finish=(b,body,key=null)=>sql('select panellist_sale_finish_reply_batch($1,$2,$3,$4) as r',[b.chat_id,b.lease,body,key]);
const mature=(chat)=>sql("update panellist_sale_reply_events set received_at=clock_timestamp()-interval '4 seconds' where chat_id=$1",[chat]);
test('two sequential messages combine once, deduplicate delivery, preserve order',async()=>{
 await receive('111','1','price?');await receive('111','2','lifetime?');await receive('111','2','lifetime?');
 assert.equal((await claim()).action,'stop');await mature('111');
 const b=await claim();assert.equal(b.action,'agent');assert.equal(b.ref,'2');assert.match(b.body,/price\?[\s\S]*lifetime\?/);
 assert.equal((await claim()).action,'stop');
 assert.equal((await finish(b,'Both answers','dashboard'))[0].r,true);
 assert.equal((await finish(b,'Duplicate','dashboard'))[0].r,false);
 assert.equal((await sql('select * from result_sink')).length,1);
});
test('new text during generation invalidates stale reply and retains older input',async()=>{
 await receive('222','1','original');await mature('222');const old=await claim();await receive('222','2','followup');
 assert.equal((await finish(old,'stale'))[0].r,false);
 await mature('222');const b=await claim();assert.match(b.body,/original[\s\S]*followup/);
 assert.equal((await finish(b,'combined'))[0].r,true);
});
test('pausing a leased chat prevents output; receipt branch stays synchronous',async()=>{
 await receive('333','1','normal');await mature('333');const b=await claim();
 await sql("update panellist_sale_conversations set paused=true where chat_id='333'");
 assert.equal((await finish(b,'not delivered'))[0].r,false);
 assert.equal((await receive('444','1','image','photo'))[0].r.action,'photo');
 assert.equal((await sql("select count(*)::int n from panellist_sale_reply_events where chat_id='444'"))[0].n,0);
});
test('expired worker lease recovers without allowing old worker to complete',async()=>{
 await receive('555','1','hello');await mature('555');const old=await claim();
 await sql("update panellist_sale_reply_leases set expires_at=clock_timestamp()-interval '1 second' where chat_id='555'");
 const b=await claim();assert.notEqual(b.lease,old.lease);assert.equal((await finish(old,'stale'))[0].r,false);
 assert.equal((await finish(b,'hello'))[0].r,true);
});
test('pause then resume never replays previously queued intent',async()=>{
 await receive('666','1','place old order');await mature('666');
 await sql("update panellist_sale_conversations set paused=true where chat_id='666'");
 await sql("update panellist_sale_conversations set paused=false where chat_id='666'");
 assert.equal((await claim()).action,'stop');
 await receive('666','2','new question');await mature('666');
 const fresh=await claim();assert.equal(fresh.body,'new question');
 assert.equal((await finish(fresh,'fresh'))[0].r,true);
});
test('interleaved chats never share a batch', async()=>{
 await receive('777','1','A1');await receive('888','1','B1');await receive('777','2','A2');
 await mature('777');await mature('888');
 const one=await claim(), two=await claim();
 assert.notEqual(one.chat_id,two.chat_id);
 for(const b of [one,two]){
  assert.equal(b.body,b.chat_id==='777'?'A1\n\nA2':'B1');
  assert.equal((await finish(b,'answer'))[0].r,true);
 }
});
