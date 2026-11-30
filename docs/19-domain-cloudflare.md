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
- اپ اندروید: آدرس پیش‌فرض API = `https://www.boshghabyar.ir` (APK جدید).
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
APK جدید با `https://www.boshghabyar.ir` ساخته شده است؛ نصب APK قدیمی (با IP) را حذف و جدید را نصب کنید. اگر روزی به HTTP برگشتید، `usesCleartextTraffic` در Manifest باید true بماند (الان true است).
