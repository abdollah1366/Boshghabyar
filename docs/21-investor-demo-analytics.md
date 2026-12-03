# ۲۱) دمو سرمایه‌گذار، عکس دمو، ۳ کاربر ماه‌پر، مسابقه+مقاله، آمار پیشرفته، دانلود اپ، آیکون

## ۱. پرداخت
فعلاً **حالت آزمایشی**: `BAZAAR_TEST_MODE=true`, `ALLOW_MOCK_UPGRADE=true`. مسیر واقعی کافه‌بازار (Poolakey + `POST /api/payments/bazaar/verify`, محصولات `1000`/`1001`) مستند است؛ برای فروش واقعی `BAZAAR_TEST_MODE=false`, `ALLOW_MOCK_UPGRADE=false`.

## ۲. قسمت عکس دمو (AI_PROVIDER=demo)
`DemoProvider`: هر عکسی → **قورمه سبزی** (`ghormeh-sabzi`) با confidence ~0.92، **۲۵۰ گرم**، جایگزین‌های قیمه/فسنجان، کالری و قیمت از جدول/جمعی، برچسب «نمایش دمو» (`demo:true`) و ثبت وعده. تولید واقعی با `AI_PROVIDER=openrouter`/`openai`. env `AI_PROVIDER=demo`.

## ۳. سه کاربر نمایشی (یک ماه پر)
`node scripts/seed-investor-demo.mjs` (یا `docker compose exec api node scripts/seed-investor-demo.mjs` روی سرور):
- علی رضایی ۲۸ تهران ۵میلیون/هفته · مریم حسینی ۴۵ تبریز ۱۰میلیون · رضا کریمی ۶۲ اصفهان ۲۰میلیون
- ۳۰ روز × ۳-۴ وعده + شاخص سلامتی + هدف انرژی + بودجهٔ روزانه + شهر + سن + جنسیت
- شماره‌ها: 09130000001 / 09130000002 / 09130000003 (ورود OTP) · `research_consent=1`

## ۴. مسابقهٔ روزانه + مقالات
`quiz_questions.article_slug` + ۸ مقالهٔ بلاگ + متن «پاسخ در مقالات سایت هست؛ قبل از جواب بخوانید» + دکمهٔ «مطالعهٔ مقالهٔ امروز» (وب `/blog/:slug` + اپ). `GET /api/quiz/today` → `question.articleSlug`.

## ۵. بستهٔ آماری پیشرفته (`/api/analytics/*`)
نقش `research_admin` (فعلاً رایگان؛ `ANALYTICS_PAID=true` برای پولی). تب `/admin` → «تحلیل پیشرفته». **تجمیعی، گروه ≥۳**.
- `/demographics` سن/جنسیت/استان/شهر
- `/foods?province&city&limit` پرمصرف‌ترین غذاهای منطقه
- `/spend?groupBy=province|city` هزینهٔ منطقه
- `/food-by-age?foodId` غذا × دستهٔ سنی
- `/food-health?foodId` غذا × وزن/BMI/فشار/قند/HbA1c (مصرف‌کنندگان در برابر بقیه)
- `/foods-list`
پفک (`pofak`) به بانک غذا اضافه شد.

## ۶. دانلود اپ
APK در `apps/web/public/app-release.apk` → `https://boshghabyar.ir/app-release.apk` + صفحهٔ `/download` + دکمهٔ «دانلود اپ اندروید».

## ۷. آیکون
آیکون مفهومی: بشقاب (قرمز) + برگ (سبز) + سکهٔ تومان (طلایی) روی پالت کرم. `mipmap-anydpi-v26` adaptive + PNG در همه dpi + `ic_launcher-playstore.png` + `favicon.svg`. SVG منبع: `apps/android/app/src/main/ic_launcher.svg`.
