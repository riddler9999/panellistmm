import { workflow, node, trigger, newCredential } from '@n8n/workflow-sdk';

const request = trigger({
  type: 'n8n-nodes-base.executeWorkflowTrigger',
  version: 1.1,
  config: { name: 'Receive catalogue request', parameters: { inputSource: 'passthrough' } },
});

const manual = trigger({
  type: 'n8n-nodes-base.manualTrigger',
  version: 1,
  config: { name: 'Verify live catalogue' },
});

const read = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: 'Read active Panellist services',
    credentials: { postgres: newCredential('Panellst', 'j1mRvDCfnGpgDZPN') },
    parameters: {
      operation: 'executeQuery',
      query: `select fact_key as "factKey", category, title, price_mmk as "priceMMK",
        access_term as "accessTerm", answer_my as "answerMy", answer_en as "answerEn",
        reply_style as "replyStyle", active as "isActive"
      from public.panellist_sale_catalog where active order by fact_key`,
      options: {},
    },
  },
});

export default workflow('panellist-live-sales-catalogue', 'Panellist — Read live sales catalogue')
  .add(request)
  .to(read)
  .add(manual)
  .to(read);
