# ۲۰) شناسایی غذا با OpenRouter، قیمت جمعی، بودجه، بانک غذا و پالت جدید

## ۱. شناسایی خودکار غذا (OpenRouter)
- `AI_PROVIDER=openrouter`, `OPENROUTER_API_KEY` (یا `AI_API_KEY`), `AI_MODEL` (اختیاری), `OPENROUTER_MODEL` (پیش‌فرض `google/gemma-4-31b-it:free`), `OPENROUTER_SITE_URL`, `OPENROUTER_APP_NAME`, `AI_TIMEOUT_MS`.
- `apps/api/src/vision.ts` → `OpenRouterProvider` (OpenAI-compatible chat completions + تصویر base64).
- فقط `foodId` از فهرست غذای کاربر + `confidence` + `suggestedGrams` + جایگزین‌ها. کالری/قیمت توسط سرور محاسبه می‌شود نه AI.
- `GET /api/recognize/status` → `available/provider/limit/used`.
- مدل‌های پیشنهادی: رایگان `google/gemma-4-31b-it:free` یا `nvidia/nemotron-3.5-super-vl:free`؛ ارزان `google/gemini-2.5-flash-lite` یا `openai/gpt-4o-mini`؛ دقت بالا `qwen/qwen3-vl-235b-a22b-instruct` یا `google/gemini-3-flash-preview`.
- برای فعال‌سازی روی سرور در `deploy/.env`:
```
AI_PROVIDER=openrouter
OPENROUTER_API_KEY=sk-or-...
OPENROUTER_MODEL=google/gemini-2.5-flash-lite
```
بعد `docker compose up -d --build`.

## ۲. قیمت مصرف‌کننده + قیمت جمعی (ضریب حذف شد)
- واردکننده **قیمت مصرف‌کننده روی بسته/مغازه** را می‌زند؛ هیچ ضریبی نیست.
- جدول `food_price_reports` (یک رأی به ازای هر کاربر/غذا، upsert).
- `POST /api/foods/scan` و `POST /api/foods/custom` ← `priceIRR` (قیمت مصرف‌کننده) → ثبت گزارش قیمت.
- `POST /api/foods/:foodId/price {priceIRR}` → `{avgPriceIRR, priceVotes, myPriceIRR}`.
- قانون نمایش: تا وقتی هیچ‌کس قیمت نداده، غذای کاربری بدون قیمت است (`priceSource:'none'`). یک نفر → همان قیمت؛ چند نفر → **میانگین + تعداد رأی** (`priceSource:'crowd'`). غذاهای پیش‌فرض جدول عرفی را نگه می‌دارند مگر اینکه کاربران قیمت بدهند.
- `applyCrowdPrices` در `foodsFor` اعمال می‌شود، پس برنامهٔ غذایی و گزارش هزینه هم از میانگین استفاده می‌کند.

## ۳. بودجهٔ هفتگی/ماهانه + پیشنهاد انرژی جمعی
`POST /api/me/budget {weeklyBudgetIRR}` → `dailyBudgetIRR = هفتگی ÷ ۷`، `monthlyBudgetIRR = روزانه × ۳۰` و `suggestedDailyCalories` = میانگین هدف کالری کاربران با بودجهٔ مشابه (±۲۵٪) وگرنه میانگین کل، با `sampleSize`.
وب: `/intake` (۵/۱۰/۱۵/۲۰ میلیون یا دلخواه) · اپ: «پروفایل انرژی».

## ۴. بانک غذا
از ۲۵ به **۱۴۵ غذا** (۱۴۱ رایگان): خورشت‌ها، پلوها، کباب‌ها، نان‌ها، لبنیات، صبحانه، آش‌ها، میوه‌ها، حبوبات، غذاهای محلی آذربایجان و شیرینی‌ها. `packages/core/src/foods.ts`.

## ۵. باگ بارکد
`ScanOptions.setOrientationLocked(true)` + `android:screenOrientation="portrait"` برای `CaptureActivity` + `configChanges` → صفحه برای بارکد افقی نمی‌چرخد و نتیجه حذف نمی‌شود.

## ۶. پالت رنگی ColorHunt
`#E00000 #FFA97B #FFECCB #9FED72`:
- وب: `apps/web/src/styles/tokens.css` (روشن کرم + قرمز اصلی + هلویی + سبز) و `index.html` theme-color.
- اندروید: `Theme.kt` (`AppColors`, `LightScheme`, `DarkScheme`) — تم روشن/تیره هر دو به‌روز شد.
