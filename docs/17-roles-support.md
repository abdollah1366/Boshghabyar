# ۱۷) نقش‌ها، مدیریت‌ها و سیستم تیکت پشتیبانی

## نقش‌ها (Roles)

نقش‌های سیستم (`packages/core/src/roles.ts`، `ROLES`):

| نقش | کلید | دسترسی |
|---|---|---|
| کاربر | `user` | پنل کاربر، ثبت وعده، باشگاه، تیکت پشتیبانی، ثبت‌نام متخصص |
| **متخصص تغذیه** | `nutritionist` | پنل مراجعان (`/nutritionist`)، پروفایل عمومی در `/nutritionists`، کد معرف متخصص، پاسخ به مراجعان، تیکت |
| **مدیر کل** | `admin` | همهٔ دسترسی‌ها |
| **مدیر پشتیبانی** | `support_admin` | `/api/admin/support/*` تیکت‌ها + پنل «پشتیبانی و تیکت» |
| **مدیر وبلاگ** | `blog_admin` | `/api/admin/blog` مدیریت مطالب + پنل «مدیریت وبلاگ» |
| **مدیر روابط عمومی** | `pr_admin` | مدیریت وبلاگ + ساخت سوال مسابقه + پنل PR |
| **مدیر متخصصان** | `nutritionist_admin` | `/api/admin/nutritionists` تأیید/ویرایش متخصصان + دادن نقش `nutritionist` + پنل «مدیریت متخصصان» |
| **ناظر محتوا** | `moderator` | ساخت سوال مسابقه |
| **مدیر پژوهش** | `research_admin` | نقش رزروشده |
| **مدیر مالی** | `finance_admin` | نقش رزروشده |

`admin` همیشه همهٔ بررسی‌های `hasAnyRole` را رد می‌کند. تغییر نقش فقط با `PATCH /api/admin/users/:id` `{ role }` توسط مدیر کل. فهرست نقش‌ها در پنل «کاربران و نقش‌ها».

پنل مدیریت `/admin` برای هر کارمند (`isStaffRole`) باز می‌شود ولی هر نقش فقط تب‌های مجازش را می‌بیند.

## ثبت‌نام متخصص تغذیه (متخصص → قابل رویت برای مراجعان)

1. متخصص با همان ورود با شمارهٔ موبایل + کد ورود وارد می‌شود.
2. `/nutritionist-register` یا `POST /api/nutritionist/apply` پروفایل (بیوگرافی، تخصص، شهر، هزینه، شمارهٔ نظام پزشکی، سابقه، تلفن تماس) ارسال می‌کند → `nutritionist_profiles.verified=0`.
3. **مدیر متخصصان** در `/admin` → «مدیریت متخصصان» درخواست را می‌بیند و تأیید می‌کند:
   - `POST /api/admin/nutritionists/:id/approve` → `users.role='nutritionist'` + `verified=1`
   - یا `PUT /api/admin/nutritionists/:id` `{ verified, ... }`
4. پروفایل در **`GET /api/nutritionists`** و صفحهٔ عمومی `/nutritionists` قابل رویت می‌شود؛ مراجع می‌تواند با **کد معرف** (`POST /api/nutritionist/me/connect`) به متخصص وصل شود؛ متخصص مراجعان و شاخص‌های سلامتی را (با اجازه) می‌بیند.

## سیستم تیکت پشتیبانی (مشتریان و متخصصان)

جدول‌ها: `support_tickets`, `ticket_messages`. وضعیت: `open → answered → closed`. اولویت: `low/normal/high/urgent`. دسته: `general/technical/payment/nutrition/nutritionist/bug/feature/account`.

### کاربر (`/support`, authRequired)
- `POST /api/support/tickets` `{ subject, message, category, priority }`
- `GET /api/support/tickets`
- `GET /api/support/tickets/:id`
- `POST /api/support/tickets/:id/messages` `{ message }` (پاسخ کاربر؛ تیکت بسته/پاسخ‌داده را دوباره باز می‌کند)
- `POST /api/support/tickets/:id/close`

### مدیر پشتیبانی (`/api/admin/support`, `support_admin`/`admin`)
- `GET /api/admin/support/tickets?status=`
- `GET /api/admin/support/tickets/:id`
- `POST /api/admin/support/tickets/:id/messages` `{ message }` → وضعیت `answered`
- `PATCH /api/admin/support/tickets/:id` `{ status, priority }`

پنل: `/admin` → «پشتیبانی و تیکت». کاربران و متخصصان هر دو می‌توانند تیکت ثبت کنند.

## احراز هویت
`adminRequired` (فقط `admin`), `roleRequired([...])`, `staffRequired`, `nutritionistRequired`, `hasAnyRole`, `isStaffRole`, `ROLE_LABELS_FA`.
