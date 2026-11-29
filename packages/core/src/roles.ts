// نقش‌های سیستم. 'admin' = مدیر کل (همهٔ دسترسی‌ها). بقیهٔ نقش‌های مدیریتی
// محدودهٔ خاصی دارند. متخصص تغذیه (nutritionist) برای پنل مراجعان است، نه مدیریت.
export const ROLES = [
  'user',
  'admin',
  'nutritionist',
  // مدیریت‌های محدوده
  'support_admin', // مدیر پشتیبانی (تیکت‌ها)
  'blog_admin', // مدیر وبلاگ
  'pr_admin', // مدیر روابط عمومی (اطلاع‌رسانی/محتوای بازاریابی)
  'nutritionist_admin', // مدیر متخصصان (تأیید و مدیریت متخصصان)
  'moderator', // ناظر محتوا
  'research_admin', // مدیر پژوهش
  'finance_admin', // مدیر مالی/پرداخت
] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS_FA: Record<Role, string> = {
  user: 'کاربر',
  admin: 'مدیر کل',
  nutritionist: 'متخصص تغذیه',
  support_admin: 'مدیر پشتیبانی',
  blog_admin: 'مدیر وبلاگ',
  pr_admin: 'مدیر روابط عمومی',
  nutritionist_admin: 'مدیر متخصصان',
  moderator: 'ناظر محتوا',
  research_admin: 'مدیر پژوهش',
  finance_admin: 'مدیر مالی',
};

/** نقش‌های کارکنان (دسترسی به پنل مدیریت) */
export const STAFF_ROLES: Role[] = ROLES.filter((r) => r !== 'user' && r !== 'nutritionist');

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

/** مدیر کل؟ */
export function isAdminRole(role: string | null | undefined): boolean {
  return role === 'admin';
}

/** مدیر کل است یا یکی از نقش‌های مجاز محدوده؟ */
export function hasAnyRole(role: string | null | undefined, allowed: readonly string[]): boolean {
  if (!role) return false;
  return role === 'admin' || allowed.includes(role);
}

/** کارمند پنل مدیریت است (هر نقش مدیریتی)؟ */
export function isStaffRole(role: string | null | undefined): boolean {
  return hasAnyRole(role, STAFF_ROLES);
}
