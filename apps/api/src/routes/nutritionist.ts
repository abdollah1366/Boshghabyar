import express, { Router } from 'express';
import { z } from 'zod';

import { buildBasicReport, buildTrend, isValidProvinceCity, summarizeDay } from '@boshghabyar/core';

import { authRequired, nutritionistRequired } from '../auth.js';
import type { AuthRequest } from '../auth.js';
import { saveAvatar } from '../avatars.js';
import { config } from '../config.js';
import { db, findUserByNutritionistCode, findUserById, now, today, trackEvent } from '../db.js';
import { foodsFor, goalOf, mealsOf, parse } from '../domain.js';
import { sniffImageMime } from '../vision.js';
import { notify } from '../notify.js';

export const nutritionistRouter = Router();

// ---------- ثبت‌نام متخصص (درخواست؛ تأیید توسط مدیر متخصصان) ----------
const applySchema = z.object({
  bio: z.string().trim().max(1000).optional(),
  specialties: z.string().trim().max(400).optional(),
  province: z.string().trim().max(60).optional(),
  city: z.string().trim().max(80).optional(),
  priceIRR: z.number().int().min(0).max(10_000_000).optional(),
  avatarEmoji: z.string().max(8).optional(),
  contactPhone: z.string().trim().max(20).optional(),
  licenseNumber: z.string().trim().max(60).optional(),
  yearsExperience: z.number().int().min(0).max(70).optional(),
});

nutritionistRouter.post('/apply', authRequired, (req: AuthRequest, res) => {
  const input = parse(applySchema, req.body);
  const user = req.user!;
  if (!isValidProvinceCity(input.province ?? '', input.city ?? '')) {
    res.status(400).json({ error: 'استان یا شهر معتبر نیست' });
    return;
  }
  const existing = db.prepare('SELECT verified FROM nutritionist_profiles WHERE user_id = ?').get(user.id) as { verified: number } | undefined;
  const bio = [input.bio ?? '', input.licenseNumber ? `شماره پروانه/نظام پزشکی: ${input.licenseNumber}` : '', input.yearsExperience ? `سابقه: ${input.yearsExperience} سال` : '']
    .filter(Boolean).join('\n');
  const province = input.province ?? '';
  if (existing) {
    db.prepare('UPDATE nutritionist_profiles SET bio=?, specialties=?, province=?, city=?, price_irr=?, avatar_emoji=?, contact_phone=? WHERE user_id=?')
      .run(bio, input.specialties ?? '', province, input.city ?? '', input.priceIRR ?? 0, input.avatarEmoji ?? '👩‍⚕️', input.contactPhone ?? null, user.id);
  } else {
    db.prepare('INSERT INTO nutritionist_profiles (user_id, bio, specialties, province, city, price_irr, avatar_emoji, contact_phone, verified, created_at) VALUES (?,?,?,?,?,?,?,?,0,?)')
      .run(user.id, bio, input.specialties ?? '', province, input.city ?? '', input.priceIRR ?? 0, input.avatarEmoji ?? '👩‍⚕️', input.contactPhone ?? null, now());
  }
  trackEvent('nutritionist.apply', user.id, {});
  res.status(201).json({
    ok: true,
    pending: user.role !== 'nutritionist' && user.role !== 'admin',
    messageFa: user.role === 'nutritionist' || user.role === 'admin'
      ? 'پروفایل متخصص به‌روزرسانی شد.'
      : 'درخواست شما ثبت شد؛ پس از بررسی و تأیید مدیر متخصصان، پروفایل شما قابل رویت می‌شود.',
  });
});

// ---------- آپلود عکس متخصص ----------
nutritionistRouter.post(
  '/me/avatar',
  authRequired,
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: Math.min(config.maxImageBytes, 2 * 1024 * 1024) }),
  (req: AuthRequest, res) => {
    const user = req.user!;
    const hasProfile = db.prepare('SELECT 1 AS x FROM nutritionist_profiles WHERE user_id = ?').get(user.id);
    if (user.role !== 'nutritionist' && user.role !== 'admin' && !hasProfile) {
      res.status(403).json({ error: 'ابتدا فرم ثبت‌نام متخصص را ارسال کنید' });
      return;
    }
    const body = req.body as unknown;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      res.status(400).json({ error: 'تصویر معتبر ارسال نشده است' });
      return;
    }
    const mime = sniffImageMime(body);
    if (!mime) {
      res.status(400).json({ error: 'فقط تصویر JPEG، PNG یا WebP پذیرفته می‌شود' });
      return;
    }
    const avatarUrl = saveAvatar(user.id, body, mime);
    db.prepare('UPDATE nutritionist_profiles SET avatar_url = ? WHERE user_id = ?').run(avatarUrl, user.id);
    trackEvent('nutritionist.avatar', user.id, {});
    res.json({ ok: true, avatarUrl });
  },
);

/** قطع اتصال مراجع از متخصص */
nutritionistRouter.post('/me/disconnect', authRequired, (req: AuthRequest, res) => {
  db.prepare('UPDATE users SET nutritionist_id = NULL WHERE id = ?').run(req.user!.id);
  res.json({ ok: true });
});

/** کاربر با کد متخصص، خودش را به متخصص وصل می‌کند */
nutritionistRouter.post('/me/connect', authRequired, (req: AuthRequest, res) => {
  const input = parse(z.object({ code: z.string().trim().min(4).max(20) }), req.body);
  const nutritionist = findUserByNutritionistCode(input.code.trim().toUpperCase());
  if (!nutritionist) {
    res.status(404).json({ error: 'کد متخصص تغذیه معتبر نیست' });
    return;
  }
  if (nutritionist.id === req.user!.id) {
    res.status(400).json({ error: 'نمی‌توانید به خودتان وصل شوید' });
    return;
  }
  db.prepare('UPDATE users SET nutritionist_id = ? WHERE id = ?').run(nutritionist.id, req.user!.id);
  trackEvent('nutritionist.connected', req.user!.id, { nutritionistId: nutritionist.id });
  notify(nutritionist.id, 'client-connected', 'مراجع جدید به شما وصل شد 🎉', `${req.user!.name} با کد معرف به شما وصل شد.`, { clientId: req.user!.id });
  notify(req.user!.id, 'connected', `به ${nutritionist.name} وصل شدید`, 'حالا می‌توانید با متخصص خود گفت‌وگو کنید.', { nutritionistId: nutritionist.id });
  res.json({ ok: true, nutritionist: { id: nutritionist.id, name: nutritionist.name } });
});

nutritionistRouter.get('/me/status', authRequired, (req: AuthRequest, res) => {
  const user = req.user!;
  const nutritionist = user.nutritionist_id ? findUserById(user.nutritionist_id) : null;
  res.json({
    isNutritionist: user.role === 'nutritionist',
    connected: Boolean(nutritionist),
    nutritionist: nutritionist ? { id: nutritionist.id, name: nutritionist.name } : null,
  });
});

// ---------- پنل متخصص (فقط نقش nutritionist یا admin) ----------

function clientSummary(clientId: string) {
  const user = findUserById(clientId)!;
  const foods = foodsFor(user);
  const entries = mealsOf(clientId);
  const summary = summarizeDay(entries, goalOf(user), today(), foods);
  const from = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
  const trend = buildTrend(entries, from, 7, foods);
  const basic = buildBasicReport(entries, from, 7, foods);
  return {
    id: user.id,
    name: user.name,
    plan: user.plan,
    goalType: user.goal_type,
    goal: goalOf(user),
    today: { kcal: summary.totals.kcal, entryCount: summary.entryCount, status: summary.status },
    week: { averageKcal: basic.averageKcal, activeDays: basic.activeDays, totalMeals: basic.totalMeals },
    trend: trend.map((p) => ({ date: p.date, kcal: p.kcal, protein: p.protein, budget: p.budget, entryCount: p.entryCount })),
    lastMeals: entries.slice(0, 5).map((m) => ({ id: m.id, foodId: m.foodId, foodName: foods.find((f) => f.id === m.foodId)?.nameFa ?? m.foodId, grams: m.grams, mealType: m.mealType, date: m.date })),
  };
}

nutritionistRouter.get('/clients', nutritionistRequired, (req: AuthRequest, res) => {
  const me = req.user!;
  const rows = db.prepare('SELECT id FROM users WHERE nutritionist_id = ? ORDER BY created_at DESC').all(me.id) as unknown as Array<{ id: string }>;
  res.json({ clients: rows.map((r) => clientSummary(r.id)) });
});

nutritionistRouter.get('/clients/:id', nutritionistRequired, (req: AuthRequest, res) => {
  const me = req.user!;
  const client = findUserById(String(req.params.id));
  if (!client || (client.nutritionist_id !== me.id && me.role !== 'admin')) {
    res.status(404).json({ error: 'مراجع پیدا نشد' });
    return;
  }
  res.json({ client: clientSummary(client.id) });
});
