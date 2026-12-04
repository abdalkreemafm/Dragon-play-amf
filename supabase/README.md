# Supabase foundation and relational game schema

يستخدم المشروع حاليًا مسارين متوازيين:

- `player_saves`: لقطة `GameState` كاملة بصيغة JSONB، وهي حد التوافق الانتقالي حتى لا تتوقف اللعبة أثناء نقل الميزات.
- الجداول العلائقية الجديدة: الأساس طويل الأجل لكل نظام لعبة، وتُرحّل إليها الميزات تدريجيًا بدل الاعتماد النهائي على JSONB.

تم تطبيق migration `202612040004_relational_game_schema.sql` على مشروع `dragon-play-amf`. وهي تنشئ:

- `player_wallets` للعملات الخمس فقط: `corn`, `stars`, `amf`, `alliance_coins`, `medals`.
- `dragons` و`inventory`.
- `missions` و`player_missions`.
- `battles` و`battle_results`.
- `leaderboard_snapshots`.
- `auctions` و`auction_bids`.
- `ad_sessions` و`ad_rewards` مع مفاتيح idempotency.
- `admin_roles` و`admin_audit_log`.

تم تفعيل RLS على كل جدول جديد. قراءة بيانات اللاعب مقيدة بـ `auth.uid()`، بينما العمليات الحساسة مثل منح المكافآت، تسوية المزادات، تعديل الأرصدة وسجل الإدارة يجب أن تمر عبر خادم موثوق باستخدام المفتاح السري غير المكشوف للمتصفح.

## الحالة الحالية

واجهة اللعبة ما زالت تقرأ وتكتب `player_saves` للحفاظ على التشغيل أثناء مرحلة الترحيل. إضافة الجداول لا تعني أن كل إجراء في الواجهة أصبح يستخدمها بعد؛ المرحلة التالية هي بناء repositories وعمليات خادمية لكل نطاق، ثم نقل البيانات والتحقق من المعاملات قبل إيقاف الاعتماد على JSONB.

لا يتم استخدام `localStorage` أو `sessionStorage`. حالة اللاعب غير المرتبط بهوية مصادق عليها تبقى في الذاكرة فقط.

## إعداد عميل المتصفح

يستخدم العميل رابط المشروع ومفتاح `publishable` فقط. لا تضع
`SUPABASE_SECRET_KEY` أو `TELEGRAM_BOT_TOKEN` داخل متغير يبدأ بـ `VITE_` أو
داخل الحزمة المنشورة أو مستودع GitHub.

قبل تفعيل مسار جلسة العميل في النشر:

1. افتح **Authentication → Providers** في مشروع `dragon-play-amf`.
2. فعّل **Anonymous Sign-Ins**. الجلسة المجهولة المؤقتة تسمح بربط
   `profiles.id` و`player_saves.player_id` و`wallets.player_id` مع `auth.uid()`.
3. أبقِ سياسات RLS الحالية مفعّلة. المستخدم المجهول يستخدم دور قاعدة البيانات
   `authenticated`، لذلك يجب أن تتضمن السياسات دائمًا شرط ملكية الصف؛ لا تضف سياسة عامة من نوع `to authenticated using (true)`.
4. أضف المفتاح العام إلى بيئة النشر باسم
   `VITE_SUPABASE_PUBLISHABLE_KEY`.

Anonymous Auth هوية مؤقتة فقط إلى أن يتحقق الخادم من Telegram `initData` ويربط `telegram_user_id` الموثق بحساب Auth. لا يحتفظ عميل المتصفح بجلسة Auth؛ لذلك يجب أن يعيد مسار Telegram الموثق تهيئة الهوية عند بدء الجلسة.
