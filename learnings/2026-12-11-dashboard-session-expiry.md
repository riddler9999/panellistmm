# Dashboard session expiry

- ယခင် Dashboard login က Supabase access token cookie ကို အများဆုံး `3600` seconds ပဲ သိမ်းခဲ့သောကြောင့် login ဝင်ထားပြီး တစ်နာရီခန့်အကြာတွင် session ပြတ်တောက်သည်။
- Refresh token မသိမ်းထားလျှင် access token ကုန်ပြီးနောက် server က session ဆက်မပေးနိုင်ပါ။ Signed refresh cookie၊ token rotation နဲ့ စဝင်ချိန်မှ ၇ ရက် expiry ကို ထည့်ပြီး ပြင်ခဲ့သည်။
- Unit tests တွင် expiry၊ signature tampering၊ role recheck ကို စစ်သည်။ Synthetic Supabase Auth server နှင့် integration test တွင် access cookie မရှိချိန် refresh လုပ်၍ protected Admin Accounts page ဖွင့်နိုင်ခြင်း၊ မူလ expiry မရွှေ့ခြင်းနှင့် Sign out က cookies နှစ်ခုလုံး ဖျက်ခြင်းကို စစ်သည်။
