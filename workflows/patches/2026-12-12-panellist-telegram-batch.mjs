import { randomUUID } from 'node:crypto';

const claim = 'Claim a settled customer reply batch';
const tick = 'Check for settled customer messages';
const record = 'Record Telegram event';
const guard = 'Is an automatic reply needed';
const ask = 'Ask the existing Panellist Sale Agent';
const prepare = 'Prepare Sale Agent reply';
const finish = 'Handle customer reply or confirmed purchase';
const edge = (name) => ({ node:name,type:'main',index:0 });
const version = '5a9cb9c7-de6e-4102-93c3-a912001c40bf';

// Apply to a clean export of the reviewed published workflow, not the older
// checked-in SDK snapshot. Never use this helper to publish automatically.
export function patchPanellistBatch(source) {
  if (source.activeVersionId !== version) throw new Error('Published workflow version changed');
  const graph = structuredClone(source.activeVersion?.sameAsDraft===false ? source.activeVersion : source);
  const by = new Map(graph.nodes.map(n=>[n.name,n]));
  const requireNode = k => {const n=by.get(k);if(!n) throw new Error('Missing node: '+k);return n;};
  if (by.has(claim)||by.has(tick)) throw new Error('Batch already installed');
  const incoming = requireNode(record);
  if (!incoming.parameters.query.includes('public.panellist_sale_receive_v2(')) throw new Error('Unexpected intake implementation');
  incoming.parameters.query=incoming.parameters.query.replace('public.panellist_sale_receive_v2(','public.panellist_sale_receive_batched(');
  const prep=requireNode(prepare);
  const original="const original = $('Record Telegram event').first().json.result;";
  if (!prep.parameters.jsCode.includes(original)||!prep.parameters.jsCode.includes('event:original.ref')) throw new Error('Reply normalization changed');
  prep.parameters.jsCode=prep.parameters.jsCode.replace(original,"const original = $('"+claim+"').first().json.result;")
    .replace('event:original.ref','event:original.ref,lease:original.lease');
  const fin=requireNode(finish);
  if(!fin.parameters.query.includes('public.panellist_sale_handle_agent_result(')) throw new Error('Purchase guard changed');
  fin.parameters.query=fin.parameters.query.replace("public.panellist_sale_handle_agent_result(p->>'chat',p->>'event',p->>'body',p->>'product_key')","public.panellist_sale_finish_reply_batch(p->>'chat',(p->>'lease')::uuid,p->>'body',p->>'product_key')");
  if (!fin.parameters.query.includes('finish_reply_batch')) throw new Error('Unexpected finalize signature');
  const ag=requireNode(ask);
  ag.parameters.message="={{ 'Customer messages, oldest first. Answer them together in one reply. Do not start a purchase unless the final combined intent clearly confirms it.\\n\\n' + $json.result.body }}";
  requireNode(guard);
  const photo=graph.connections['Is a payment screenshot'];
  if(photo?.main?.[1]?.[0]?.node!==guard) throw new Error('Unexpected photo/text split');
  photo.main[1]=[];
  graph.nodes.push(
    {id:randomUUID(),name:tick,type:'n8n-nodes-base.scheduleTrigger',typeVersion:1.4,position:[448,368],parameters:{rule:{interval:[{field:'seconds',secondsInterval:3}]}}},
    {id:randomUUID(),name:claim,type:incoming.type,typeVersion:incoming.typeVersion,position:[672,368],credentials:structuredClone(incoming.credentials),parameters:{operation:'executeQuery',query:'select public.panellist_sale_claim_reply_batch() as result',options:{}}}
  );
  graph.connections[tick]={main:[[edge(claim)]]};
  graph.connections[claim]={main:[[edge(guard)]]};
  return {nodes:graph.nodes,connections:graph.connections};
}
