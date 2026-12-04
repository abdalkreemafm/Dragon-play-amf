# Supabase foundation

هذه migration تجهز حدودًا أولية للحساب والحفظ ومحفظة AMF. لا يتم تطبيقها تلقائيًا على أي مشروع Supabase من هذا المستودع.

قبل التطبيق، يجب ربط مشروع Supabase الصحيح وتشغيل مراجعة SQL وSupabase advisors. واجهة اللعبة تستخدم `player_saves` كمصدر الحفظ الدائم الوحيد؛ حالة عدم تسجيل الدخول تبقى في الذاكرة ولا تُكتب إلى تخزين المتصفح.

يربط التطبيق مستخدم Telegram الموثق بحساب Supabase Auth، ويحفظ GameState في `player_saves` مع optimistic version check. حالة اللعبة غير المسجلة تبقى في الذاكرة فقط، وتُحفظ الحالة الدائمة عند توفر هوية مصادق عليها. يجب تنفيذ تغييرات الرصيد عبر خادم موثوق أو RPC ذري، وعدم وضع `service_role` أو مفاتيح سرية في الواجهة.

بسبب تغيير Supabase الحالي، لا تفترض أن جداول `public` الجديدة مكشوفة تلقائيًا عبر Data API. عند الحاجة إلى وصول مباشر من عميل مصادق، راجع إعدادات Data API وRLS معًا، ولا تفتح الجدول لمجرد أن التطبيق يحتاجه.

## إعداد عميل المتصفح

يستخدم العميل رابط المشروع ومفتاح `publishable` فقط. لا تضع
`SUPABASE_SECRET_KEY` أو `TELEGRAM_BOT_TOKEN` داخل متغير يبدأ بـ `VITE_` أو
داخل الحزمة المنشورة أو مستودع GitHub.

قبل تفعيل مسار جلسة العميل في النشر:

1. افتح **Authentication → Providers** في مشروع `dragon-play-amf`.
2. فعّل **Anonymous Sign-Ins**. الجلسة المجهولة المؤقتة تسمح بربط
   `profiles.id` و`player_saves.player_id` و`wallets.player_id` مع `auth.uid()`.
3. أبقِ سياسات RLS الحالية مفعّلة. المستخدم المجهول يستخدم دور قاعدة البيانات
   `authenticated`، لذلك يجب أن تتضمن السياسات دائمًا شرط ملكية الصف؛ لا تضف
   سياسة عامة من نوع `to authenticated using (true)`.
4. أضف المفتاح العام إلى بيئة النشر باسم
   `VITE_SUPABASE_PUBLISHABLE_KEY`.

Anonymous Auth هوية مؤقتة فقط إلى أن يتحقق الخادم من Telegram `initData` ويربط `telegram_user_id` الموثق بحساب Auth. لا يحتفظ عميل المتصفح بجلسة Auth؛ لذلك يجب أن يعيد مسار Telegram الموثق تهيئة الهوية عند بدء الجلسة.
