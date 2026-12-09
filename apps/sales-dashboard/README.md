# Panellist Sale Agent Dashboard — OrbynAdmin အခြေခံ

UI ကို အစကနေ ပြန်မရေးဘဲ [OrbynAdmin](https://github.com/masondevx/orbynadmin) ရဲ့ မူရင်း React/Next.js source ကို ယူထားပါတယ်။ မူရင်း commit: [`6c2796f7baf7330ca9f4e8260a92af59cb97070d`](https://github.com/masondevx/orbynadmin/commit/6c2796f7baf7330ca9f4e8260a92af59cb97070d)။ MIT လိုင်စင်ကို `LICENSE` မှာ မူရင်းအတိုင်း ထည့်ထားပါတယ်။

## Sales test preview

`/sales` မှာ OrbynAdmin sidebar၊ header၊ cards နဲ့ tables ကို ပြန်သုံးထားပါတယ်။ Preview session တစ်ခုစီမှာ SQLite ထဲက test workflow ရလဒ်တွေကို သီးခြားသိမ်းပါတယ်။ ငွေလွှဲစစ်ခြင်းနဲ့ account တောင်းခြင်းကို ထပ်ခေါ်လျှင် အရင်ရလဒ်ကို ပြန်ပေးပါတယ်။ Account ကို အတည်ပြုပြီးမှသာ ready ဖြစ်ကြောင်း ပြပါတယ်။ Preview ထဲမှာ activation request အသစ်တွေက confirmation စောင့်နေပါမယ်။

Node.js 24 ဖြင့် local preview စရန်

```sh
npm ci
export SALES_PREVIEW=1
export SALES_PREVIEW_SESSION_KEY="$(openssl rand -hex 32)"
export SALES_PREVIEW_ORIGIN=http://127.0.0.1:3000
npm run build
npm run start -- --hostname 0.0.0.0 --port 3000
```

Hosted Preview သုံးလျှင် `SALES_PREVIEW_ORIGIN` မှာ hosted URL ရဲ့ origin ကိုထည့်ပါ။ `SALES_PREVIEW_DB` ဖြင့် SQLite ဖိုင်နေရာ သတ်မှတ်နိုင်ပါတယ်။ `SALES_PREVIEW`၊ key သို့မဟုတ် valid session မရှိလျှင် server က sales data ကို ပိတ်ထားပါတယ်။ Test sign-in ကို synthetic workspace အတွက် သီးသန့်ဖွင့်ထားပါတယ်။ May Thazin (PN-1042) နဲ့ flow အပြည့်၊ Kyaw Zin (PN-1041) နဲ့ review fail၊ Aung Myat (PN-1039) နဲ့ MMQR ကို စမ်းနိုင်ပါတယ်။

```sh
npx tsc --noEmit
CHROMIUM_PATH=/usr/bin/chromium node --test tests/sales-preview.test.mjs
```

## Live data နဲ့ workflow စစ်ဆေးချက်

- Supabase `apnvkmwcmwpkkifzmdfc` schema ဖတ်ရန် ချိတ်ထားသော accounts များကို connector က ခွင့်မပြုပါ။ Sales role ကို စစ်မည့် identity mapping၊ customer/conversation message history၊ order/payment join၊ private slip download နဲ့ activation status ကို ဖတ်နိုင်သည့် source လိုပါတယ်။
- Published Panellist Sale Agent `C6bpfRDvLGaKpHce` က MMQR `AKXCeBd2hGnDIz9J`၊ receipt review `kfnyIUBJUrx4h3RR` နဲ့ activation `YAHPLI1h3Gtlb46Q` ကို သုံးပါတယ်။ သုံးခုလုံးမှာ **Execute Workflow Trigger** ပါပါတယ်။ Dashboard က သုံးနိုင်တဲ့ authenticated invocation၊ idempotency key နဲ့ async completion record ကို အတည်ပြုရန် ကျန်ပါတယ်။
- MMQR က `customer_chat_id` ယူပြီး `mmqr_sent` သို့မဟုတ် `invalid_customer_chat_id` ပြန်ပေးပါတယ်။ Receipt review က `customer_chat_id`၊ `photo_file_id`၊ `product_title`၊ `amount_mmk` ယူပြီး `payment_confirmed`၊ `payment_not_confirmed` သို့မဟုတ် `not_configured` ပြန်ပေးပါတယ်။ Activation က `customer_chat_id`၊ `customer_name`၊ `customer_email`၊ `product_title` ယူပြီး `account_ready`၊ `account_pending` သို့မဟုတ် `not_configured` ပြန်ပေးပါတယ်။ Preview က ဒီ status တွေရဲ့ အဓိပ္ပာယ်အတိုင်း test state ပြောင်းပါတယ်။
- n8n မှာ `panellist_v2_orders`၊ `panellist_v2_payments` နဲ့ `panellist_v2_payment_events` တို့ရဲ့ schema metadata ကို တွေ့ပါတယ်။ Order/payment ကို `order_ref` နဲ့ တွဲနိုင်ပြီး payments မှာ `slip_file_id` ပါပါတယ်။ Sale Agent V2 က unpublished ဖြစ်ပါတယ်။ `panellist_sale_account_handoffs` မှာ `request_ref`၊ `customer_chat_id`၊ `slip_file_id` နဲ့ `status` ပါပြီး Telegram handoff workflow က inactive draft ဖြစ်ပါတယ်။ လက်ရှိ published agent ကို ကိုယ်စားပြုသည့် canonical records နဲ့ join mapping အဖြစ် အတည်ပြုရန် ကျန်ပါတယ်။

## Admin လုပ်ဆောင်ချက်များ

- **Services** မှာ service name၊ MMK price၊ description နဲ့ customer reply style ကို ထည့်ပြီး `Save and activate` နှိပ်နိုင်ပါတယ်။ Save ပြီးတာနဲ့ preview agent catalogue က နောက်ဆုံးတန်ဖိုးတွေကို ဖတ်နိုင်ပါတယ်။ Published n8n agent ရဲ့ live catalogue ကို preview က မရေးပါ။
- **Chat** မှာ conversation တစ်ခုစီကို pause/resume လုပ်နိုင်ပါတယ်။ Admin reply က preview thread ထဲမှာ မှတ်တမ်းတက်ပြီး test agent ကို အလိုအလျောက် pause လုပ်ပါတယ်။
- **Orders** မှာ screenshot ကို နှိပ်သည့်အခါမှ load လုပ်ပါတယ်။ Approve/Reject ကို တစ်ကြိမ်သာ အတည်ပြုနိုင်ပါတယ်။ ငွေလွှဲ approved ဖြစ်ပြီး email ရှိရင် activation queue ထဲ ပေါ်ပါတယ်။
- **Account Activation** မှာ customer email၊ test password နဲ့ Done ကို သုံးနိုင်ပါတယ်။ Preview က password ကို validate လုပ်ပြီး စွန့်ပစ်ကာ test completion status ကိုသာ သိမ်းပါတယ်။ Live activation အတွက် account provisioning နဲ့ credential delivery interface လိုပါတယ်။
