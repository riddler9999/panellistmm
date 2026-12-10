import { workflow, node, trigger, ifElse, expr, newCredential } from '@n8n/workflow-sdk';

const interval = trigger({
  type: 'n8n-nodes-base.scheduleTrigger',
  version: 1.4,
  config: {
    name: 'Check pending real deliveries',
    parameters: { rule: { interval: [{ field: 'seconds', secondsInterval: 3 }] } },
  },
});

const claim = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: 'Claim one pending delivery',
    credentials: { postgres: newCredential('Panellst', 'j1mRvDCfnGpgDZPN') },
    parameters: { operation: 'executeQuery', query: 'select * from public.panellist_sale_claim_delivery()', options: {} },
  },
});

const sendMessage = node({
  type: 'n8n-nodes-base.telegram',
  version: 1.2,
  config: {
    name: 'Deliver Telegram message',
    onError: 'continueErrorOutput',
    credentials: { telegramApi: newCredential('Panellist', 'MZ5TV9o52jDNFAMz') },
    parameters: {
      resource: 'message',
      operation: 'sendMessage',
      chatId: expr('{{ $json.chat_id }}'),
      text: expr('{{ $json.body }}'),
      additionalFields: { appendAttribution: false },
    },
  },
});

const needsQr = ifElse({
  version: 2.4,
  config: {
    name: 'Does this delivery need an MMQR',
    parameters: {
      conditions: {
        combinator: 'and',
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' },
        conditions: [{
          leftValue: expr('{{ $("Claim one pending delivery").first().json.kind }}'),
          rightValue: 'mmqr',
          operator: { type: 'string', operation: 'equals' },
        }],
      },
    },
  },
});

const sendQr = node({
  type: 'n8n-nodes-base.executeWorkflow',
  version: 1.4,
  config: {
    name: 'Send the existing Panellist MMQR',
    onError: 'continueErrorOutput',
    parameters: {
      source: 'database',
      workflowId: { __rl: true, mode: 'id', value: 'AKXCeBd2hGnDIz9J' },
      workflowInputs: {
        mappingMode: 'defineBelow',
        value: { customer_chat_id: expr('{{ $("Claim one pending delivery").first().json.chat_id }}') },
        schema: [{ id: 'customer_chat_id', displayName: 'customer_chat_id', type: 'string' }],
      },
      options: { waitForSubWorkflow: true },
    },
  },
});

const confirmMessage = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: 'Confirm Telegram delivery',
    credentials: { postgres: newCredential('Panellst', 'j1mRvDCfnGpgDZPN') },
    parameters: {
      operation: 'executeQuery',
      query: 'select public.panellist_sale_finish_delivery($1::uuid, true) as finished',
      options: { queryReplacement: expr('{{ $("Claim one pending delivery").first().json.id }}') },
    },
  },
});

const confirmQr = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: 'Record the actual MMQR result',
    credentials: { postgres: newCredential('Panellst', 'j1mRvDCfnGpgDZPN') },
    parameters: {
      operation: 'executeQuery',
      query: 'select public.panellist_sale_finish_delivery($1::uuid, $2::boolean) as finished',
      options: {
        queryReplacement: expr('{{ $("Claim one pending delivery").first().json.id + "," + ($json.status === "mmqr_sent") }}'),
      },
    },
  },
});

const deliveryFailed = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: 'Record failed Telegram delivery',
    credentials: { postgres: newCredential('Panellst', 'j1mRvDCfnGpgDZPN') },
    parameters: {
      operation: 'executeQuery',
      query: 'select public.panellist_sale_finish_delivery($1::uuid, false) as finished',
      options: { queryReplacement: expr('{{ $("Claim one pending delivery").first().json.id }}') },
    },
  },
});

export default workflow('panellist-live-telegram-delivery', 'Panellist — Telegram Sales delivery')
  .add(interval).to(claim).to(sendMessage.onError(deliveryFailed).to(needsQr
    .onTrue(sendQr.onError(deliveryFailed).to(confirmQr))
    .onFalse(confirmMessage)));
