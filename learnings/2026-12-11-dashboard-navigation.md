# Dashboard navigation စမ်းသပ်မှု

- Payments page သီးခြားရှိနေခြင်းကြောင့် Order ထဲမှာ ရှိပြီးသား payment review ကို ထပ်ရှာရသည်။ Navigation က Payments ကို ဖယ်ပြီး URL အဟောင်းကို Orders သို့ redirect လုပ်ကာ review controls ကို Order ထဲမှာပဲ ထားသည်။
- Overview widget ကို စမ်းသပ်ရာတွင် `CardTitle` ကို HTML heading ဟု test က ယူဆသဖြင့် browser test နှစ်ခု timeout ဖြစ်သည်။ Render ဖြစ်သော text ကို တိုက်ရိုက်စစ်ရန် test ကို ပြင်ခဲ့သည်။ နောက် UI test များတွင် component အမည်အပေါ် မူတည်၍ semantic role ကို မယူဆဘဲ browser DOM ကို အတည်ပြုရန် လိုသည်။
