# Sale Agent စာမပြန်မှု စစ်ဆေးချက် — 2026-12-11

- Supabase `panellist_sale_messages` မှာ Telegram customer message တစ်ခု ဝင်ထားပြီး `panellist_sale_delivery` မှာ reply မရှိကြောင်း တွေ့ရသည်။ ထို message အတွက် Agent session မတွေ့ရ။ ယခင် inbox workflow က success/error execution data မသိမ်းထားသဖြင့် ရပ်သွားသော node အတိအကျကို နောက်ကြောင်းပြန် အတည်မပြုနိုင်ပါ။
- `Panellist Sale Agent` ကို သီးသန့်ခေါ်ရာတွင် reply ထွက်သည်။ Inbox workflow ကို pinned Telegram/DB data ဖြင့် စမ်းရာတွင် Agent reply → payload ပြင်ဆင်ခြင်း အောင်မြင်သည်။ Customer reply style ကို dashboard နဲ့ Agent tool နှစ်ဖက်လုံးက `public.panellist_sale_catalog.reply_style` မှ ဖတ်သည်။
- Inbox workflow `4ZNtBTe6uE02VDOP` တွင် Agent session key ကို project အတွင်း မတိုက်စေရန် prefix ထည့်၊ Agent call retry/fallback reply ထည့်ပြီး error execution data ကိုသာ သိမ်းသည်။ Normal/fallback pinned tests နှင့် workflow validation အောင်မြင်ပြီး live version `b00eaf90-9af4-4dc2-b266-3b0a67cbdd65` ကို publish လုပ်ထားသည်။
- Customer message အဟောင်းကို အလိုအလျောက် ပြန်ပို့ခြင်း မလုပ်ခဲ့ပါ။ Live Telegram message အသစ်တစ်ခု ဖြတ်သန်းမှုနှင့် delivery status ကို ထပ်စစ်ရန် လိုသေးသည်။
