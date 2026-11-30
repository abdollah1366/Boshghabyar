# ۱۹) اتصال دامنهٔ www.boshghabyar.ir با کلادفلر + HTTPS

## ۱. DNS در کلادفلر (انجام شد)
- رکورد `A` با نام `@` → `130.185.75.111` (Proxied 🟠)
- رکورد `A` با نام `www` → `130.185.75.111` (Proxied 🟠)

## ۲. تنظیمات کلادفلر
- **SSL/TLS → Overview:** حالت **Full** (اگر گواهی Origin نصب کردید: Full (strict)). اگر فعلاً گواهی ندارید: **Flexible** (HTTPS برای بازدیدکننده، HTTP بین کلادفلر و سرور).
- **SSL/TLS → Edge Certificates:** `Always Use HTTPS` = On، `Minimum TLS Version` = 1.2.
- **Caching:** مسیر `/api/*` را Cache نکنید (Rule: Bypass cache for `/api/*`).

## ۳. تغییرات انجام‌شده در پروژه
- `deploy/nginx.conf`: `server_name www.boshghabyar.ir` + هدایت `boshghabyar.ir` → `www` + پروکسی `/api/` و کش عکس متخصصان.
- `deploy/docker-compose.yml`: پیش‌فرض `CORS_ORIGIN=https://www.boshghabyar.ir,https://boshghabyar.ir`.
- اپ اندروید: آدرس پیش‌فرض API = **`https://boshghabyar.ir`** (بدون www). علت: روی سرور/کلادفلر یک ریدایرکت `www → apex` وجود داشت که برای POST اندروید مشکل می‌ساخت (OkHttp بعد از ۳۰۱ متد را GET می‌کند و بدنهٔ OTP از بین می‌رود). **هر ریدایرکت دامنه‌ای را برای `/api/*` حذف کنید.**

### نکتهٔ مهم دربارهٔ ریدایرکت و اپ اندروید
اگر `curl -i -X POST https://www.boshghabyar.ir/api/auth/otp/request` جواب `301` داد اما `https://boshghabyar.ir/...` جواب JSON داد، اپ باید به دامنه‌ای وصل شود که **بدون ریدایرکت** JSON می‌دهد. برای حذف ریدایرکت:
- در کلادفلر: Rules → Redirect Rules / Page Rules را بررسی و ریدایرکت `www ↔ apex` را برای `/api/*` خاموش کنید.
- روی هاست: اگر nginx جداگانه‌ای (خارج از docker) دارید، ریدایرکت دامنه را از آن حذف کنید و فقط پروکسی کنید.
- `deploy/nginx.conf` هر دو دامنه را بدون ریدایرکت سرو می‌کند.

### مسیر درست APK
`apps/android/app/build/outputs/apk/release/app-release.apk` (کپی در `apps/android/app/release/app-release.apk`). نسخهٔ دیباگ در `app/build/outputs/apk/debug/`.
- `deploy/nginx-https.conf`: نسخهٔ HTTPS برای Full/Full-strict (گواهی Origin کلادفلر).
- تبلیغ تپسل از قبل روی `www.boshghabyar.ir` بود و حالا فعال می‌شود.

## ۴. بروزرسانی سرور
```bash
cd /opt/Boshghabyar && git pull
cd deploy
# CORS را روی دامنه تنظیم کنید
sed -i 's#^CORS_ORIGIN=.*#CORS_ORIGIN=https://www.boshghabyar.ir,https://boshghabyar.ir#' .env
# اگر خط CORS_ORIGIN در .env نبود:
grep -q '^CORS_ORIGIN=' .env || echo 'CORS_ORIGIN=https://www.boshghabyar.ir,https://boshghabyar.ir' >> .env
docker compose up -d --build
```

## ۵. بررسی
```bash
curl -s https://www.boshghabyar.ir/api/health
curl -s https://www.boshghabyar.ir/api/nutritionists | head -c 400
```
سایت: `https://www.boshghabyar.ir` و API: `https://www.boshghabyar.ir/api`.

## ۶. HTTPS کامل بین کلادفلر و سرور (Full / Full-strict)
1. کلادفلر → SSL/TLS → Origin Server → Create Certificate (مدت ۱۵ سال).
2. روی سرور:
```bash
mkdir -p /opt/Boshghabyar/deploy/certs
# محتوای Certificate را در origin.pem و Private key را در origin-key.pem بگذارید
nano /opt/Boshghabyar/deploy/certs/origin.pem
nano /opt/Boshghabyar/deploy/certs/origin-key.pem
chmod 600 /opt/Boshghabyar/deploy/certs/origin-key.pem
cd /opt/Boshghabyar/deploy
cp nginx-https.conf nginx.conf
```
3. در `docker-compose.yml` پورت `"443:443"` و volume `./certs:/etc/nginx/certs:ro` را از حالت کامنت خارج کنید.
4. `docker compose up -d --build` و حالت کلادفلر را **Full (strict)** کنید.

## ۷. نکتهٔ اپ اندروید
APK جدید با `https://boshghabyar.ir` ساخته شده است؛ APK قدیمی را حذف و جدید را نصب کنید. اگر روزی به HTTP برگشتید، `usesCleartextTraffic` در Manifest باید true بماند (الان true است).
