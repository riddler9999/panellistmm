import { workflow, node, trigger, ifElse, expr, newCredential } from '@n8n/workflow-sdk';

const incoming = trigger({
  type: 'n8n-nodes-base.telegramTrigger',
  version: 1.2,
  config: {
    name: 'Receive Panellist Telegram message',
    credentials: { telegramApi: newCredential('Panellist', 'MZ5TV9o52jDNFAMz') },
    parameters: { updates: ['message'], additionalFields: {} },
  },
});

const encodeUpdate = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Encode Telegram update',
    parameters: {
      mode: 'runOnceForEachItem',
      jsCode: 'return { json: { payload: Buffer.from(JSON.stringify($json), "utf8").toString("hex") } };',
    },
  },
});

const record = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: 'Record Telegram event',
    credentials: { postgres: newCredential('Panellst', 'j1mRvDCfnGpgDZPN') },
    parameters: {
      operation: 'executeQuery',
      query: "select public.panellist_sale_receive(convert_from(decode($1, 'hex'), 'UTF8')::jsonb) as result",
      options: { queryReplacement: expr('{{ $json.payload }}') },
    },
  },
});

const isSlip = ifElse({
  version: 2.4,
  config: {
    name: 'Is a payment screenshot',
    parameters: {
      conditions: {
        combinator: 'and',
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' },
        conditions: [{
          leftValue: expr('{{ $json.result.action }}'),
          rightValue: 'photo',
          operator: { type: 'string', operation: 'equals' },
        }],
      },
    },
  },
});

const download = node({
  type: 'n8n-nodes-base.telegram',
  version: 1.2,
  config: {
    name: 'Download original payment screenshot',
    credentials: { telegramApi: newCredential('Panellist', 'MZ5TV9o52jDNFAMz') },
    retryOnFail: true,
    maxTries: 2,
    parameters: {
      resource: 'file',
      operation: 'get',
      fileId: expr('{{ $json.result.file_id }}'),
      download: true,
      additionalFields: {},
    },
  },
});

const encodeSlip = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Encode the private payment screenshot',
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: `const attachment = $input.first().binary;
const property = Object.keys(attachment ?? {})[0];
const original = $('Record Telegram event').first().json.result;
if (!property) throw new Error('Payment screenshot download did not return a file');
const screenshot = await this.helpers.getBinaryDataBuffer(0, property);
let type;
if (screenshot[0] === 255 && screenshot[1] === 216 && screenshot[2] === 255) type = 'image/jpeg';
if (screenshot.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) type = 'image/png';
if (screenshot.toString('ascii', 0, 4) === 'RIFF' && screenshot.toString('ascii', 8, 12) === 'WEBP') type = 'image/webp';
if (!type) throw new Error('Payment screenshot format is unsupported');
const payload = JSON.stringify({ order: original.order_id, file: original.file_id, type, data: screenshot.toString('base64') });
return [{ json: { payload: Buffer.from(payload, 'utf8').toString('hex') } }];`,
    },
  },
});

const storeSlip = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: 'Attach screenshot and open payment review',
    credentials: { postgres: newCredential('Panellst', 'j1mRvDCfnGpgDZPN') },
    parameters: {
      operation: 'executeQuery',
      query: `with input as (select convert_from(decode($1, 'hex'), 'UTF8')::jsonb as p)
select public.panellist_sale_save_slip((p->>'order')::uuid, p->>'file', p->>'type', p->>'data') as stored from input`,
      options: { queryReplacement: expr('{{ $json.payload }}') },
    },
  },
});

const shouldReply = ifElse({
  version: 2.4,
  config: {
    name: 'Is an automatic reply needed',
    parameters: {
      conditions: {
        combinator: 'and',
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' },
        conditions: [{
          leftValue: expr('{{ $json.result.action }}'),
          rightValue: 'agent',
          operator: { type: 'string', operation: 'equals' },
        }],
      },
    },
  },
});

const ask = node({
  type: 'n8n-nodes-base.messageAnAgent',
  version: 3.1,
  config: {
    name: 'Ask the existing Panellist Sale Agent',
    parameters: {
      agentSource: 'referenced',
      agentId: { __rl: true, mode: 'id', value: 'C6bpfRDvLGaKpHce' },
      message: expr('{{ $json.result.body }}'),
      advanced: {
        enableStreaming: false,
        invokeMode: 'perItem',
        session: { session: { sessionIdType: 'customKey', sessionKey: expr('{{ $json.result.chat_id }}') } },
      },
    },
  },
});

const prepareReply = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Prepare Sale Agent reply',
    parameters: {
      mode: 'runOnceForEachItem',
      jsCode: `const original = $('Record Telegram event').first().json.result;
const body = $json.text ?? $json.response;
if (typeof body !== 'string' || !body.trim()) return { json: { payload: '' } };
const payload = JSON.stringify({ chat: original.chat_id, event: original.ref, body });
return { json: { payload: Buffer.from(payload, 'utf8').toString('hex') } };`,
    },
  },
});

const queueReply = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: 'Queue reply while the agent is running',
    credentials: { postgres: newCredential('Panellst', 'j1mRvDCfnGpgDZPN') },
    parameters: {
      operation: 'executeQuery',
      query: `with input as (
  select convert_from(decode(nullif($1, ''), 'hex'), 'UTF8')::jsonb as p
)
select public.panellist_sale_agent_reply(p->>'chat', p->>'event', p->>'body') as queued from input`,
      options: { queryReplacement: expr('{{ $json.payload || "6e756c6c" }}') },
    },
  },
});

export default workflow('panellist-live-telegram-gateway', 'Panellist — Telegram Sales inbox')
  .add(incoming).to(encodeUpdate).to(record).to(isSlip
    .onTrue(download.to(encodeSlip).to(storeSlip))
    .onFalse(shouldReply.onTrue(ask.to(prepareReply).to(queueReply))));
