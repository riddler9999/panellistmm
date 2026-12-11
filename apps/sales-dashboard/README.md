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

## HR Knowledge Base

`/sales/knowledge` မှာ title နဲ့ရှာတာ၊ artifact category အလိုက်ကြည့်တာ၊ entry အသစ်ထည့်တာနဲ့ ဖျက်တာတွေ လုပ်နိုင်ပါတယ်။ Delete ကို အတည်ပြုရင် သက်ဆိုင်ရာ row ကို database ကနေ အပြီးဖျက်ပါတယ်။

- Panellist Supabase ရဲ့ HR project ref က `apnvkmwcmfpkkifzmdfc` ပါ။ Published Agent လေးခုက `public.hr_kb` ကို ဖတ်ပါတယ်။ HR Consultant က categories အားလုံးရှာပြီး SOP၊ Organization Chart နဲ့ HR Form က သက်ဆိုင်ရာ artifact category နဲ့ `contextnote` ကိုသုံးကာ query language ကို ranking မှာ ဦးစားပေးပါတယ်။
- `SALES_PREVIEW=1` မှာ signed test session အလိုက် သီးခြား SQLite rows သာ ဖတ်/ရေးပါတယ်။ Preview က Supabase နဲ့ embedding providers ကို မခေါ်ပါ။
- Supabase mode အတွက် server မှာ `HR_KB_MODE=supabase`၊ `SUPABASE_URL`၊ `SUPABASE_SERVICE_ROLE_KEY`၊ `SUPABASE_PUBLISHABLE_KEY` နဲ့ `HR_KB_DASHBOARD_ORIGIN` သတ်မှတ်ရပါမယ်။ Dashboard ကို email/password ဖြင့်သာဝင်နိုင်ပြီး Supabase Auth ရဲ့ server-managed Dashboard Admin role ကို request တစ်ခုစီမှာ စစ်ပါတယ်။ Pocket HR passcode session က Dashboard access မပေးတော့ပါ။ Service key နဲ့ embedding key ကို server မှာပဲ ထားပါ။
- Entry အသစ်အတွက် `gemini-embedding-001` 1536-dimensional document embedding တည်ဆောက်ပြီးမှ row ထည့်ပါတယ်။ Live schema၊ grants နဲ့ retrieval ကို read-only စစ်ထားပါတယ်။ Vercel မှာ `SUPABASE_SERVICE_ROLE_KEY` ကို Sensitive production variable အဖြစ် ထားပါ။ Knowledge entry အသစ်ထည့်ဖို့ ပုံမှန်အားဖြင့် `GEMINI_API_KEY` ကို သုံးပါတယ်။ OpenRouter ပြောင်းသုံးချင်ရင် `HR_KB_EMBEDDING_PROVIDER=openrouter` နဲ့ `OPENROUTER_API_KEY` ထည့်ပြီး redeploy လုပ်ပါ။

## Dashboard Admin accounts

Dashboard Superadmin က သီးသန့် email/password account နဲ့ ဝင်ပါတယ်။ Server က `DASHBOARD_SUPERADMIN_EMAIL` နဲ့ Supabase ရဲ့ server-managed role ကို စစ်ပါတယ်။ Superadmin က sidebar ရှိ သီးခြား **Admin Accounts** page မှာ email နဲ့ အနည်းဆုံး 12 လုံးရှိ password ထည့်ကာ Dashboard Admin account ဖွင့်နိုင်ပါတယ်။

Dashboard က ဖွင့်ပေးတဲ့ Admin တွေက **Sign in with email and password** နဲ့ ဝင်နိုင်ပြီး Knowledge Base ကို သုံးနိုင်ပါတယ်။ Admin account ဖွင့်ခွင့်ကို Superadmin account အတွက် server က စစ်ပါတယ်။ Account ဖွင့်တဲ့အခါ email အလိုအလျောက် ပို့ခြင်းမရှိပါ။ Live runtime မှာ `SUPABASE_PUBLISHABLE_KEY` နဲ့ ရှိပြီးသား server-side service key လိုပါတယ်။

Email/password နဲ့ ဝင်ပြီးနောက် Dashboard session က စဝင်ချိန်မှ **၇ ရက်** တိတိ သက်တမ်းရှိပါတယ်။ Supabase access token သက်တမ်းကုန်ခါနီး server က refresh token အသစ်ယူပြီး session expiry မရွှေ့ဘဲ ဆက်သုံးစေပါတယ်။ Refresh token ကို signed, HTTP-only, Secure cookie ထဲမှာ ထားပြီး Admin role ကို refresh တိုင်း ပြန်စစ်ပါတယ်။ Sign out နှိပ်လျှင် access နဲ့ refresh cookies နှစ်ခုလုံးကို ချက်ချင်းဖျက်ပါတယ်။ ယခင် one-hour cookie နဲ့ ဝင်ထားပြီးသားသူများက feature အသစ်အတွက် တစ်ကြိမ် ပြန်ဝင်ရန် လိုပါတယ်။


## Production Sales workspace

`/sales` မှာ Overview၊ Chat၊ Orders၊ Services၊ Account Activation၊ Knowledge Base နဲ့ သီးခြား Admin Accounts page ကို သုံးနိုင်ပါတယ်။ Admin Accounts ကို Superadmin ကသာ ဖွင့်နိုင်ပါတယ်။ Services မှာ ပြင်လိုက်တဲ့ နာမည်၊ MMK ဈေး၊ အကြောင်းအရာနဲ့ reply style ကို Sale Agent က Panellist Supabase ထဲကနေ ပြန်ဖတ်ပါတယ်။

- **Services** မှာ `Delete service` ကို အတည်ပြုလိုက်ရင် service ကို database ကနေ အပြီးဖျက်ပြီး Agent စာရင်းကနေ ဖယ်ပါတယ်။ အရင် order တွေမှာ ဝယ်ခဲ့တဲ့ service နာမည်နဲ့ ဈေး မပျောက်ပါဘူး။
- **Chat** မှာ customer ရှာ၊ Agent ကို pause/resume လုပ်ပြီး Admin က ဝင်စာပြန်နိုင်ပါတယ်။ Agent ကို pause ထားချိန်မှာလည်း ဝင်စာနဲ့ ငွေလွှဲစလစ်တွေကို ဆက်မှတ်ထားပါတယ်။
- **Orders** မှာ Telegram ကနေ ဝင်လာတဲ့ order နဲ့ payment screenshot ကို တွဲကြည့်ပြီး Approve သို့မဟုတ် Reject လုပ်နိုင်ပါတယ်။ Screenshot ကို Admin account နဲ့ပဲ ဖွင့်နိုင်ပါတယ်။ ဘဏ်ထဲ ငွေဝင်တာ စစ်ပြီးမှ ဆုံးဖြတ်ပါ။ Payments page အဟောင်းရဲ့ URL တွေကို Orders သို့ ပြောင်းပေးပါတယ်။ Overview မှာ နောက်ဆုံး orders နဲ့ chats widget များကို ပြထားပါတယ်။
- **Account Activation** မှာ အတည်ပြုပြီးတဲ့ order အတွက် customer ပေးလာတဲ့ email ပေါ်ပါတယ်။ အဲဒီ email နဲ့ account ဖွင့်ပြီးမှ initial password ထည့်ကာ Done နှိပ်ပါ။ Login အချက်အလက် ပို့ပြီး၊ ပို့နေဆဲ သို့မဟုတ် ပို့လို့မရတဲ့ အခြေအနေကို ကြည့်နိုင်ပါတယ်။
- Telegram inbox workflow က customer ရဲ့ message ကို လက်ခံပြီး delivery workflow က reply နဲ့ MMQR ကို ပို့ပါတယ်။ ရှိပြီးသား MMQR workflow ကို ပြန်သုံးထားပါတယ်။ Login password ကို ပို့မယ့်အချိန်အထိ Vault key နဲ့ encrypt လုပ်ထားပါတယ်။ n8n မှာ successful execution data မသိမ်းပါ။ Failed execution data ကို ပြဿနာရှာရန် သိမ်းထားနိုင်သဖြင့် n8n access ကို ကန့်သတ်ထားရပါမယ်။
