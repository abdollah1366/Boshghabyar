import { randomUUID } from 'node:crypto';

import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { z } from 'zod';

import { TOKEN_RULES, computeIntakeRecommendation, isValidProvinceCity, normalizeIranPhone, toLatinDigits } from '@boshghabyar/core';

import { authRequired, createSession, publicUser, revokeAllSessions, revokeSession } from '../auth.js';
import type { AuthRequest } from '../auth.js';
import { addTokens, createUser } from '../club.js';
import { config } from '../config.js';
import { db, findUserByEmail, findUserById, findUserByPhone, now, trackEvent } from '../db.js';
import { BAD_REQUEST, asyncHandler, clientIp, parse } from '../domain.js';
import { OtpError, requestOtp, verifyOtp } from '../otp.js';
import { notify } from '../notify.js';

export const authRouter = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'تعداد تلاش‌ها زیاد است؛ کمی صبر کنید و دوباره امتحان کنید' },
});

const DEFAULT_NAME = 'کاربر بشقاب‌یار';

const phoneSchema = z.string().min(10).max(24).transform((value, ctx) => {
  const phone = normalizeIranPhone(value);
  if (!phone) {
    ctx.addIssue({ code: 'custom', message: 'شمارهٔ موبایل معتبر نیست' });
    return z.NEVER;
  }
  return phone;
});

function sendOtpError(res: import('express').Response, error: unknown): boolean {
  if (error instanceof OtpError) {
    if (error.retryAfterSec) res.setHeader('Retry-After', String(error.retryAfterSec));
    res.status(error.status).json({ error: error.message, retryAfterSec: error.retryAfterSec });
    return true;
  }
  return false;
}

authRouter.post(
  '/otp/request',
  authLimiter,
  asyncHandler(async (req, res) => {
    const { phone } = parse(z.object({ phone: phoneSchema }), req.body);
    try {
      const result = await requestOtp(phone, clientIp(req));
      res.json({ ok: true, ...result });
    } catch (error) {
      if (!sendOtpError(res, error)) throw error;
    }
  }),
);

const verifySchema = z.object({
  phone: phoneSchema,
  code: z.string().transform((v) => toLatinDigits(v).replace(/\D/g, '')).pipe(z.string().regex(/^\d{4}$/)),
  name: z.string().trim().min(2).max(60).optional(),
  referralCode: z.string().max(20).optional(),
  researchConsent: z.boolean().optional(),
});

authRouter.post('/otp/verify', authLimiter, (req, res) => {
  const input = parse(verifySchema, req.body);
  try {
    verifyOtp(input.phone, input.code);
  } catch (error) {
    if (sendOtpError(res, error)) return;
    throw error;
  }

  let user = findUserByPhone(input.phone);
  let isNew = false;
  if (user?.status === 'blocked') {
    res.status(403).json({ error: 'دسترسی این حساب مسدود شده است' });
    return;
  }
  if (!user) {
    user = createUser({
      name: input.name ?? DEFAULT_NAME,
      phone: input.phone,
      referralCode: input.referralCode,
      researchConsent: input.researchConsent ?? false,
    });
    isNew = true;
  } else if (input.name && user.name === DEFAULT_NAME) {
    db.prepare('UPDATE users SET name = ? WHERE id = ?').run(input.name, user.id);
    user = findUserById(user.id)!;
  }
  trackEvent('user.logged_in', user.id, { via: 'otp', isNew });
  res.json({ token: createSession(user, req.header('user-agent')), user: publicUser(user), isNew });
});

authRouter.post('/demo', authLimiter, (req, res) => {
  if (!config.enableDemo) {
    res.status(404).json({ error: 'ورود آزمایشی در این محیط فعال نیست' });
    return;
  }
  const user = findUserByEmail('demo@boshghabyar.ir');
  if (!user) {
    res.status(404).json({ error: 'حساب آزمایشی پیدا نشد' });
    return;
  }
  trackEvent('user.logged_in', user.id, { via: 'demo' });
  res.json({ token: createSession(user, req.header('user-agent')), user: publicUser(user), isNew: false });
});

authRouter.post('/register', authLimiter, (_req, res) => {
  // ثبت‌نام با ایمیل/رمز غیرفعال شده است؛ کاربران فقط با شمارهٔ موبایل و کد پیامکی ثبت‌نام می‌کنند.
  res.status(404).json({ error: 'ثبت‌نام با ایمیل غیرفعال است؛ با شمارهٔ موبایل وارد شوید' });
});

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

authRouter.post('/login', authLimiter, (req, res) => {
  const input = parse(loginSchema, req.body);
  const user = findUserByEmail(input.email);
  if (!user?.password_hash || !bcrypt.compareSync(input.password, user.password_hash)) {
    res.status(401).json({ error: 'ایمیل یا رمز عبور درست نیست' });
    return;
  }
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'ورود با ایمیل و رمز فقط برای مدیران است؛ کاربران با شمارهٔ موبایل وارد می‌شوند' });
    return;
  }
  if (user.status === 'blocked') {
    res.status(403).json({ error: 'دسترسی این حساب مسدود شده است' });
    return;
  }
  trackEvent('user.logged_in', user.id, { via: 'password' });
  res.json({ token: createSession(user, req.header('user-agent')), user: publicUser(user) });
});

authRouter.post('/logout', authRequired, (req: AuthRequest, res) => {
  revokeSession(req.sessionId!);
  res.status(204).end();
});

authRouter.post('/logout-all', authRequired, (req: AuthRequest, res) => {
  revokeAllSessions(req.user!.id);
  res.status(204).end();
});

export const meRouter = Router();
meRouter.use(authRequired);

meRouter.get('/', (req: AuthRequest, res) => {
  res.json({ user: publicUser(findUserById(req.user!.id)!) });
});

meRouter.patch('/', (req: AuthRequest, res) => {
  const input = parse(
    z.object({
      name: z.string().trim().min(2).max(60).optional(),
      researchConsent: z.boolean().optional(),
      province: z.string().trim().max(60).optional(),
      city: z.string().trim().max(60).optional(),
    }),
    req.body,
  );
  if (input.name === undefined && input.researchConsent === undefined && input.province === undefined && input.city === undefined) {
    res.status(400).json({ error: BAD_REQUEST });
    return;
  }
  if (input.name !== undefined) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(input.name, req.user!.id);
  if (input.province !== undefined || input.city !== undefined) {
    const province = input.province ?? req.user!.province ?? '';
    const city = input.city ?? req.user!.city ?? '';
    if (!isValidProvinceCity(province, city)) {
      res.status(400).json({ error: 'استان یا شهر معتبر نیست' });
      return;
    }
    db.prepare('UPDATE users SET province = ?, city = ? WHERE id = ?').run(province || null, city || null, req.user!.id);
  }
  if (input.researchConsent !== undefined) {
    db.prepare('UPDATE users SET research_consent = ? WHERE id = ?').run(input.researchConsent ? 1 : 0, req.user!.id);
    trackEvent('research.consent_changed', req.user!.id, { consent: input.researchConsent });
    if (input.researchConsent) addTokens(req.user!.id, TOKEN_RULES.researchConsent, 'research-consent', req.user!.id);
  }
  res.json({ user: publicUser(findUserById(req.user!.id)!) });
});

// ---------- پروفایل پیش‌فرض مراجع + محاسبهٔ انرژی پیشنهادی ----------
const intakeSchema = z.object({
  sex: z.enum(['male', 'female']),
  age: z.number().int().min(10).max(100),
  heightCm: z.number().int().min(100).max(230),
  weightKg: z.number().min(25).max(300),
  activity: z.enum(['sedentary', 'light', 'moderate', 'active', 'very-active']),
  goal: z.enum(['weight-loss', 'balance', 'weight-gain', 'muscle-gain']),
  fastingGlucose: z.number().min(30).max(600).optional(),
  hba1c: z.number().min(3).max(18).optional(),
  apply: z.boolean().default(true),
});

meRouter.post('/recommended-profile', (req: AuthRequest, res) => {
  const input = parse(intakeSchema, req.body);
  const user = req.user!;
  const rec = computeIntakeRecommendation(input);
  if (input.apply) {
    db.prepare('UPDATE users SET sex = ?, age = ?, height_cm = ?, weight_kg = ?, activity_level = ? WHERE id = ?')
      .run(input.sex, input.age, input.heightCm, input.weightKg, input.activity, user.id);
    db.prepare('UPDATE users SET calorie_target = ?, protein_target = ?, carbs_target = ?, fat_target = ?, fiber_target = ?, goal_type = ? WHERE id = ?')
      .run(rec.calorieTarget, rec.proteinTarget, rec.carbsTarget, rec.fatTarget, rec.fiberTarget, rec.goalType, user.id);
    // شاخص‌های سلامتی هم ثبت شود (برای نمودارها و BMI)
    const insertHealth = db.prepare('INSERT INTO health_measurements (id, user_id, type, value, unit, measured_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const day = new Date().toISOString().slice(0, 10);
    insertHealth.run(randomUUID(), user.id, 'weight', input.weightKg, 'kg', day, now());
    insertHealth.run(randomUUID(), user.id, 'height', input.heightCm, 'cm', day, now());
    if (input.fastingGlucose !== undefined) insertHealth.run(randomUUID(), user.id, 'blood_sugar', input.fastingGlucose, 'mg/dL', day, now());
    if (input.hba1c !== undefined) insertHealth.run(randomUUID(), user.id, 'hba1c', input.hba1c, '%', day, now());
    trackEvent('profile.recommended', user.id, { goal: input.goal, bmi: rec.bmi });
  }
  res.json({ recommendation: rec, user: input.apply ? publicUser(findUserById(user.id)!) : null });
});

// ---------- بودجهٔ هفتگی/ماهانه + پیشنهاد انرژی بر اساس انتخاب کاربران دیگر ----------
meRouter.post('/budget', (req: AuthRequest, res) => {
  const input = parse(z.object({ weeklyBudgetIRR: z.number().int().min(0).max(200_000_000) }), req.body);
  const user = req.user!;
  const daily = Math.round(input.weeklyBudgetIRR / 7);
  db.prepare('UPDATE users SET daily_budget_irr = ? WHERE id = ?').run(daily, user.id);
  // پیشنهاد انرژی روزانه: میانگین هدف کالری کاربرانی که بودجهٔ مشابه دارند
  const similar = db.prepare('SELECT AVG(calorie_target) AS avg_kcal, COUNT(*) AS n FROM users WHERE id != ? AND daily_budget_irr BETWEEN ? AND ?')
    .get(user.id, Math.round(daily * 0.75), Math.round(daily * 1.25)) as { avg_kcal: number | null; n: number };
  const fallback = db.prepare('SELECT AVG(calorie_target) AS avg_kcal, COUNT(*) AS n FROM users WHERE id != ?').get(user.id) as { avg_kcal: number | null; n: number };
  const suggested = Math.round((similar.avg_kcal ?? fallback.avg_kcal ?? 2000) / 10) * 10;
  trackEvent('profile.budget', user.id, { weekly: input.weeklyBudgetIRR, daily });
  res.json({
    dailyBudgetIRR: daily,
    weeklyBudgetIRR: input.weeklyBudgetIRR,
    monthlyBudgetIRR: daily * 30,
    suggestedDailyCalories: suggested,
    sampleSize: similar.n > 0 ? similar.n : fallback.n,
    user: publicUser(findUserById(user.id)!),
  });
});

const goalSchema = z.object({
  calorieTarget: z.number().int().min(800).max(6000).optional(),
  proteinTarget: z.number().int().min(10).max(400).optional(),
  carbsTarget: z.number().int().min(10).max(800).optional(),
  fatTarget: z.number().int().min(5).max(300).optional(),
  fiberTarget: z.number().int().min(0).max(100).optional(),
  dailyBudgetIRR: z.number().int().min(0).max(100_000_000).optional(),
  goalType: z.enum(['balance', 'weight-loss', 'muscle-gain', 'budget']).optional(),
});

const GOAL_COLUMNS: Record<string, string> = {
  calorieTarget: 'calorie_target',
  proteinTarget: 'protein_target',
  carbsTarget: 'carbs_target',
  fatTarget: 'fat_target',
  fiberTarget: 'fiber_target',
  dailyBudgetIRR: 'daily_budget_irr',
  goalType: 'goal_type',
};

meRouter.patch('/goal', (req: AuthRequest, res) => {
  const input = parse(goalSchema, req.body);
  const entries = Object.entries(input).filter(([key]) => key in GOAL_COLUMNS);
  if (entries.length === 0) {
    res.status(400).json({ error: BAD_REQUEST });
    return;
  }
  const set = entries.map(([key]) => `${GOAL_COLUMNS[key]} = ?`).join(', ');
  db.prepare(`UPDATE users SET ${set} WHERE id = ?`).run(...entries.map(([, value]) => value as number | string), req.user!.id);
  trackEvent('goal.updated', req.user!.id, { fields: entries.map(([key]) => key) });
  res.json({ user: publicUser(findUserById(req.user!.id)!) });
});

meRouter.delete('/', (req: AuthRequest, res) => {
  const input = parse(z.object({ confirm: z.literal(true) }), req.body);
  void input;
  if (req.user!.role === 'admin') {
    res.status(403).json({ error: 'حساب مدیر از این مسیر حذف نمی‌شود' });
    return;
  }
  const userId = req.user!.id;
  db.prepare('DELETE FROM events WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  trackEvent('user.deleted', null, {});
  res.status(204).end();
});


// ---------- ??????? ?????? ????? + ????? ?????? ----------

// ---------- هدف‌های ارسالی متخصص + تأیید خودکار ----------
meRouter.get('/prescriptions', (req: AuthRequest, res) => {
  const rows = db.prepare('SELECT * FROM nutritionist_prescriptions WHERE client_id = ? ORDER BY created_at DESC LIMIT 20').all(req.user!.id) as unknown as Array<Record<string, unknown>>;
  res.json({
    prescriptions: rows.map((p) => ({
      id: p.id, nutritionistId: p.nutritionist_id, status: p.status,
      calorieTarget: p.calorie_target, proteinTarget: p.protein_target, carbsTarget: p.carbs_target, fatTarget: p.fat_target, fiberTarget: p.fiber_target,
      dailyBudgetIRR: p.daily_budget_irr, goalType: p.goal_type, note: p.note, durationDays: p.duration_days, createdAt: p.created_at, respondedAt: p.responded_at,
    })),
  });
});

meRouter.post('/prescriptions/:id/accept', (req: AuthRequest, res) => {
  const p = db.prepare('SELECT * FROM nutritionist_prescriptions WHERE id = ? AND client_id = ?').get(String(req.params.id), req.user!.id) as Record<string, unknown> | undefined;
  if (!p) {
    res.status(404).json({ error: 'هدف پیدا نشد' });
    return;
  }
  if (p.status !== 'pending') {
    res.status(409).json({ error: 'این هدف قبلاً پاسخ داده شده است' });
    return;
  }
  const num = (v: unknown, cur: number): number => (typeof v === 'number' ? v : cur);
  const user = req.user!;
  const calorieTarget = num(p.calorie_target, user.calorie_target);
  const proteinTarget = num(p.protein_target, user.protein_target);
  const carbsTarget = num(p.carbs_target, user.carbs_target);
  const fatTarget = num(p.fat_target, user.fat_target);
  const fiberTarget = num(p.fiber_target, user.fiber_target);
  const dailyBudgetIRR = num(p.daily_budget_irr, user.daily_budget_irr);
  const goalType = typeof p.goal_type === 'string' ? p.goal_type : user.goal_type;
  db.prepare('UPDATE users SET calorie_target = ?, protein_target = ?, carbs_target = ?, fat_target = ?, fiber_target = ?, daily_budget_irr = ?, goal_type = ? WHERE id = ?')
    .run(calorieTarget, proteinTarget, carbsTarget, fatTarget, fiberTarget, dailyBudgetIRR, goalType, user.id);
  db.prepare("UPDATE nutritionist_prescriptions SET status = 'accepted', responded_at = ? WHERE id = ?").run(now(), String(p.id));
  notify(String(p.nutritionist_id), 'prescription-accepted', `${user.name} هدف شما را پذیرفت`, 'اهداف خودکار اعمال شد.', { prescriptionId: String(p.id) });
  res.json({ ok: true, user: publicUser(findUserById(user.id)!) });
});

meRouter.post('/prescriptions/:id/reject', (req: AuthRequest, res) => {
  const p = db.prepare('SELECT * FROM nutritionist_prescriptions WHERE id = ? AND client_id = ?').get(String(req.params.id), req.user!.id) as Record<string, unknown> | undefined;
  if (!p) {
    res.status(404).json({ error: 'هدف پیدا نشد' });
    return;
  }
  db.prepare("UPDATE nutritionist_prescriptions SET status = 'rejected', responded_at = ? WHERE id = ?").run(now(), String(p.id));
  notify(String(p.nutritionist_id), 'prescription-rejected', `${req.user!.name} هدف را رد کرد`, '', { prescriptionId: String(p.id) });
  res.json({ ok: true });
});
