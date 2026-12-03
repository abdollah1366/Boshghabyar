import { randomInt, randomUUID } from 'node:crypto';

import { Router } from 'express';
import { z } from 'zod';

import { TOKEN_RULES, hasAnyRole, isValidProvinceCity, levelFor } from '@boshghabyar/core';

import { authRequired } from '../auth.js';
import type { AuthRequest } from '../auth.js';
import { readAvatar } from '../avatars.js';
import { addTokens } from '../club.js';
import { db, findUserById, now, today, trackEvent } from '../db.js';
import { audit, clientIp, parse } from '../domain.js';
import { notify } from '../notify.js';

export const engagementRouter = Router();

// ---------- برترین‌ها (عمومی) ----------
engagementRouter.get('/leaderboard', (_req, res) => {
  const rows = db.prepare(
    `SELECT id, name, tokens_earned FROM users
     WHERE tokens_earned > 0 AND status = 'active' AND role = 'user'
     ORDER BY tokens_earned DESC LIMIT 25`,
  ).all() as unknown as Array<{ id: string; name: string; tokens_earned: number }>;
  const leaderboard = rows.map((r, i) => {
    const level = levelFor(r.tokens_earned);
    return {
      rank: i + 1,
      name: r.name,
      points: r.tokens_earned,
      level: level.level.labelFa,
    };
  });
  res.json({ leaderboard });
});

// ---------- پاس روزانه (Quiz) ----------

function pickTodayQuestion(): { id: string; question: string; options: string[]; explanation: string; articleSlug: string | null } | null {
  const rows = db.prepare('SELECT * FROM quiz_questions ORDER BY id').all() as unknown as Array<{
    id: string; question: string; options: string; correct_index: number; explanation: string; article_slug: string | null;
  }>;
  if (rows.length === 0) return null;
  const dayNum = Math.floor(Date.now() / 86_400_000);
  const row = rows[dayNum % rows.length]!;
  return { id: row.id, question: row.question, options: JSON.parse(row.options), explanation: row.explanation, articleSlug: row.article_slug ?? null };
}

engagementRouter.get('/quiz/today', authRequired, (req: AuthRequest, res) => {
  const q = pickTodayQuestion();
  if (!q) {
    res.status(404).json({ error: 'مسابقهٔ امروز هنوز آماده نیست' });
    return;
  }
  const answered = db.prepare('SELECT correct FROM quiz_answers WHERE user_id = ? AND day = ?').get(req.user!.id, today());
  res.json({
    question: { id: q.id, question: q.question, options: q.options, articleSlug: q.articleSlug },
    alreadyAnswered: Boolean(answered),
    wasCorrect: answered ? Boolean(answered.correct) : null,
    explanation: answered ? q.explanation : null,
  });
});

const quizAnswerSchema = z.object({ questionId: z.string().min(1).max(80), answerIndex: z.number().int().min(0).max(10) });

engagementRouter.post('/quiz/answer', authRequired, (req: AuthRequest, res) => {
  const input = parse(quizAnswerSchema, req.body);
  const user = req.user!;
  const existing = db.prepare('SELECT 1 AS x FROM quiz_answers WHERE user_id = ? AND day = ?').get(user.id, today());
  if (existing) {
    res.status(409).json({ error: 'امروز قبلاً به مسابقه جواب داده‌اید' });
    return;
  }
  const q = pickTodayQuestion();
  if (!q || q.id !== input.questionId) {
    res.status(400).json({ error: 'سوال مسابقه تغییر کرده است' });
    return;
  }
  const row = db.prepare('SELECT correct_index, explanation FROM quiz_questions WHERE id = ?').get(q.id) as { correct_index: number; explanation: string };
  const correct = input.answerIndex === row.correct_index;
  db.prepare('INSERT INTO quiz_answers (id, user_id, question_id, correct, day, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), user.id, q.id, correct ? 1 : 0, today(), now());
  const amount = correct ? TOKEN_RULES.quizCorrect : TOKEN_RULES.quizWrong;
  const reward = addTokens(user.id, amount, correct ? 'quiz-correct' : 'quiz-wrong', today());
  trackEvent('quiz.answered', user.id, { correct });
  res.json({
    correct,
    explanation: row.explanation,
    tokensEarned: reward.ok ? amount : 0,
    balance: reward.balance,
  });
});

// ---------- هدیهٔ شانسی روزانه (متغیر برای درگیری بیشتر) ----------
engagementRouter.post('/club/surprise', authRequired, (req: AuthRequest, res) => {
  const user = req.user!;
  const amount = randomInt(1, 6);
  const reward = addTokens(user.id, amount, 'surprise-gift', today());
  if (!reward.ok) {
    res.json({ ok: false, alreadyDone: true, amount: 0, balance: reward.balance });
    return;
  }
  trackEvent('club.surprise', user.id, { amount });
  res.json({ ok: true, alreadyDone: false, amount, balance: reward.balance });
});

// ---------- عکس متخصصان (عمومی) ----------
engagementRouter.get('/avatars/:file', (req, res) => {
  const avatar = readAvatar(String(req.params.file));
  if (!avatar) {
    res.status(404).json({ error: 'تصویر پیدا نشد' });
    return;
  }
  res.setHeader('Content-Type', avatar.mime);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(avatar.buffer);
});

// ---------- فهرست متخصصان تغذیه (عمومی) ----------
engagementRouter.get('/nutritionists', (req, res) => {
  const province = typeof req.query.province === 'string' ? req.query.province.trim() : '';
  const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
  const where: string[] = ["u.role = 'nutritionist'", "u.status = 'active'"];
  const params: string[] = [];
  if (province) { where.push('p.province = ?'); params.push(province); }
  if (city) { where.push('p.city = ?'); params.push(city); }
  const rows = db.prepare(
    `SELECT u.id, u.name, p.bio, p.specialties, p.province, p.city, p.price_irr, p.avatar_emoji, p.avatar_url, p.contact_phone, p.verified, u.created_at,
            COALESCE(r.avg_stars, 0) AS avg_rating, COALESCE(r.cnt, 0) AS rating_count
     FROM users u JOIN nutritionist_profiles p ON p.user_id = u.id
     LEFT JOIN (SELECT nutritionist_id, AVG(stars) AS avg_stars, COUNT(*) AS cnt FROM nutritionist_ratings GROUP BY nutritionist_id) r
       ON r.nutritionist_id = u.id
     WHERE ${where.join(' AND ')}
     ORDER BY p.verified DESC, avg_rating DESC, rating_count DESC, u.created_at DESC LIMIT 100`,
  ).all(...params) as unknown as Array<Record<string, unknown>>;
  res.json({
    nutritionists: rows.map((r) => ({
      id: r.id,
      name: r.name,
      bio: r.bio,
      specialties: r.specialties,
      province: r.province,
      city: r.city,
      priceIRR: r.price_irr,
      avatarEmoji: r.avatar_emoji,
      avatarUrl: r.avatar_url,
      contactPhone: r.contact_phone,
      verified: Boolean(r.verified),
      avgRating: Math.round(Number(r.avg_rating) * 10) / 10,
      ratingCount: Number(r.rating_count),
    })),
  });
});

// ---------- اتصال آسان مراجع به متخصص (بدون نیاز به کد) ----------
engagementRouter.post('/nutritionists/:id/connect', authRequired, (req: AuthRequest, res) => {
  const target = findUserById(String(req.params.id));
  if (!target || target.role !== 'nutritionist' || target.status !== 'active') {
    res.status(404).json({ error: 'متخصص تغذیه پیدا نشد' });
    return;
  }
  if (target.id === req.user!.id) {
    res.status(400).json({ error: 'نمی‌توانید به خودتان وصل شوید' });
    return;
  }
  db.prepare('UPDATE users SET nutritionist_id = ? WHERE id = ?').run(target.id, req.user!.id);
  trackEvent('nutritionist.connected', req.user!.id, { nutritionistId: target.id, via: 'directory' });
  // پیام برای متخصص: مراجع جدید وصل شد
  notify(target.id, 'client-connected', 'مراجع جدید به شما وصل شد 🎉', `${req.user!.name} به لیست مراجعان شما اضافه شد. می‌توانید از بخش پیام‌ها برایش پیام بفرستید.`, { clientId: req.user!.id });
  // پیام برای مراجع
  notify(req.user!.id, 'connected', `به ${target.name} وصل شدید`, 'حالا می‌توانید با متخصص خود گفت‌وگو کنید و نمره بدهید.', { nutritionistId: target.id });
  res.json({ ok: true, nutritionist: { id: target.id, name: target.name } });
});

// ---------- نمرهٔ ستاره‌ای مراجع به متخصص ----------
engagementRouter.post('/nutritionists/:id/rate', authRequired, (req: AuthRequest, res) => {
  const input = parse(z.object({ stars: z.number().int().min(1).max(5), comment: z.string().trim().max(300).optional() }), req.body);
  const target = findUserById(String(req.params.id));
  if (!target || target.role !== 'nutritionist') {
    res.status(404).json({ error: 'متخصص تغذیه پیدا نشد' });
    return;
  }
  if (target.id === req.user!.id) {
    res.status(400).json({ error: 'نمی‌توانید به خودتان نمره بدهید' });
    return;
  }
  if (req.user!.nutritionist_id !== target.id) {
    res.status(403).json({ error: 'فقط مراجعانی که به این متخصص وصل شده‌اند می‌توانند نمره بدهند' });
    return;
  }
  const ts = now();
  db.prepare(
    `INSERT INTO nutritionist_ratings (id, nutritionist_id, rater_id, stars, comment, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(nutritionist_id, rater_id) DO UPDATE SET stars = excluded.stars, comment = excluded.comment, updated_at = excluded.updated_at`,
  ).run(randomUUID(), target.id, req.user!.id, input.stars, input.comment ?? '', ts, ts);
  trackEvent('nutritionist.rated', req.user!.id, { nutritionistId: target.id, stars: input.stars });
  const agg = db.prepare('SELECT AVG(stars) AS avg_stars, COUNT(*) AS cnt FROM nutritionist_ratings WHERE nutritionist_id = ?').get(target.id) as { avg_stars: number; cnt: number };
  res.json({ ok: true, avgRating: Math.round(agg.avg_stars * 10) / 10, ratingCount: agg.cnt, myRating: input.stars });
});

engagementRouter.get('/nutritionists/:id/my-rating', authRequired, (req: AuthRequest, res) => {
  const row = db.prepare('SELECT stars, comment FROM nutritionist_ratings WHERE nutritionist_id = ? AND rater_id = ?')
    .get(String(req.params.id), req.user!.id) as { stars: number; comment: string } | undefined;
  res.json({ myRating: row?.stars ?? null, myComment: row?.comment ?? '' });
});

// آخرین نظرهای متخصص (عمومی، بدون نام مراجع)
engagementRouter.get('/nutritionists/:id/ratings', (req, res) => {
  const rows = db.prepare('SELECT stars, comment, created_at FROM nutritionist_ratings WHERE nutritionist_id = ? ORDER BY updated_at DESC LIMIT 20')
    .all(String(req.params.id)) as unknown as Array<{ stars: number; comment: string; created_at: string }>;
  const agg = db.prepare('SELECT AVG(stars) AS avg_stars, COUNT(*) AS cnt FROM nutritionist_ratings WHERE nutritionist_id = ?').get(String(req.params.id)) as { avg_stars: number | null; cnt: number };
  res.json({
    avgRating: agg.avg_stars ? Math.round(agg.avg_stars * 10) / 10 : 0,
    ratingCount: agg.cnt,
    ratings: rows.map((r) => ({ stars: r.stars, comment: r.comment, createdAt: r.created_at })),
  });
});

// ---------- پروفایل متخصص (خودش) ----------
engagementRouter.get('/me/profile', authRequired, (req: AuthRequest, res) => {
  const user = req.user!;
  if (user.role !== 'nutritionist' && user.role !== 'admin') {
    res.status(403).json({ error: 'فقط متخصص تغذیه' });
    return;
  }
  const profile = db.prepare('SELECT * FROM nutritionist_profiles WHERE user_id = ?').get(user.id) as Record<string, unknown> | undefined;
  res.json({ profile: profile ?? null, referralCode: user.referral_code });
});

const profileSchema = z.object({
  bio: z.string().max(1000).optional(),
  specialties: z.string().max(400).optional(),
  province: z.string().max(60).optional(),
  city: z.string().max(80).optional(),
  priceIRR: z.number().int().min(0).max(10_000_000).optional(),
  avatarEmoji: z.string().max(8).optional(),
  contactPhone: z.string().max(20).optional(),
});

engagementRouter.put('/me/profile', authRequired, (req: AuthRequest, res) => {
  const user = req.user!;
  if (user.role !== 'nutritionist' && user.role !== 'admin') {
    res.status(403).json({ error: 'فقط متخصص تغذیه' });
    return;
  }
  const input = parse(profileSchema, req.body);
  if (!isValidProvinceCity(input.province ?? '', input.city ?? '')) {
    res.status(400).json({ error: 'استان یا شهر معتبر نیست' });
    return;
  }
  const existing = db.prepare('SELECT verified FROM nutritionist_profiles WHERE user_id = ?').get(user.id) as { verified: number } | undefined;
  profileUpsert(user.id, input, existing?.verified ?? 0);
  res.json({ ok: true });
});

// ---------- ساخت سوال مسابقه (admin) ----------
const quizCreateSchema = z.object({
  question: z.string().min(5).max(400),
  options: z.array(z.string().min(1).max(120)).min(2).max(6),
  correctIndex: z.number().int().min(0),
  explanation: z.string().max(500).optional(),
});

engagementRouter.post('/admin/quiz', authRequired, (req: AuthRequest, res) => {
  if (!hasAnyRole(req.user!.role, ['moderator', 'pr_admin'])) {
    res.status(403).json({ error: 'فقط مدیر محتوا' });
    return;
  }
  const input = parse(quizCreateSchema, req.body);
  if (input.correctIndex >= input.options.length) {
    res.status(400).json({ error: 'شاخص پاسخ درست از بازه بیرون است' });
    return;
  }
  const id = randomUUID();
  db.prepare('INSERT INTO quiz_questions (id, question, options, correct_index, explanation, created_at) VALUES (?,?,?,?,?,?)')
    .run(id, input.question, JSON.stringify(input.options), input.correctIndex, input.explanation ?? '', now());
  audit(req.user!.id, 'admin.quiz.create', id, { question: input.question }, clientIp(req));
  res.status(201).json({ id });
});

// ---------- مدیریت متخصصان (مدیر متخصصان/مدیر کل) ----------
const nutritionistAdmin = authRequired;

function canManageNutritionists(role: string): boolean {
  return hasAnyRole(role, ['nutritionist_admin']);
}

function profileUpsert(targetId: string, p: z.infer<typeof profileSchema>, verified: number): void {
  const province = p.province ?? '';
  const city = p.city ?? '';
  const existing = db.prepare('SELECT 1 AS x FROM nutritionist_profiles WHERE user_id = ?').get(targetId);
  if (existing) {
    // avatar_url فقط از مسیر آپلود عوض می‌شود و در ویرایش متنی حفظ می‌شود
    db.prepare('UPDATE nutritionist_profiles SET bio=?, specialties=?, province=?, city=?, price_irr=?, avatar_emoji=?, contact_phone=?, verified=? WHERE user_id=?')
      .run(p.bio ?? '', p.specialties ?? '', province, city, p.priceIRR ?? 0, p.avatarEmoji ?? '👩‍⚕️', p.contactPhone ?? null, verified, targetId);
  } else {
    db.prepare('INSERT INTO nutritionist_profiles (user_id, bio, specialties, province, city, price_irr, avatar_emoji, contact_phone, verified, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(targetId, p.bio ?? '', p.specialties ?? '', province, city, p.priceIRR ?? 0, p.avatarEmoji ?? '👩‍⚕️', p.contactPhone ?? null, verified, now());
  }
}

// فهرست درخواست‌های معلق + متخصصان برای مدیر متخصصان
engagementRouter.get('/admin/nutritionists', nutritionistAdmin, (req: AuthRequest, res) => {
  if (!canManageNutritionists(req.user!.role)) {
    res.status(403).json({ error: 'دسترسی مدیر متخصصان وجود ندارد' });
    return;
  }
  const rows = db.prepare(
    `SELECT u.id, u.name, u.phone, u.role, u.status, u.created_at,
            p.bio, p.specialties, p.province, p.city, p.price_irr, p.avatar_emoji, p.avatar_url, p.contact_phone, p.verified
     FROM nutritionist_profiles p JOIN users u ON u.id = p.user_id
     ORDER BY p.verified ASC, u.created_at DESC LIMIT 200`,
  ).all() as unknown as Array<Record<string, unknown>>;
  res.json({
    nutritionists: rows.map((r) => ({
      id: r.id,
      name: r.name,
      phone: r.phone,
      role: r.role,
      status: r.status,
      createdAt: r.created_at,
      bio: r.bio,
      specialties: r.specialties,
      province: r.province,
      city: r.city,
      priceIRR: r.price_irr,
      avatarEmoji: r.avatar_emoji,
      avatarUrl: r.avatar_url,
      contactPhone: r.contact_phone,
      verified: Boolean(r.verified),
    })),
  });
});

engagementRouter.put('/admin/nutritionists/:id', nutritionistAdmin, (req: AuthRequest, res) => {
  if (!canManageNutritionists(req.user!.role)) {
    res.status(403).json({ error: 'دسترسی مدیر متخصصان وجود ندارد' });
    return;
  }
  const input = parse(profileSchema.extend({ verified: z.boolean().optional(), makeNutritionist: z.boolean().optional() }), req.body);
  const targetId = String(req.params.id);
  const target = findUserById(targetId);
  if (!target) {
    res.status(404).json({ error: 'کاربر پیدا نشد' });
    return;
  }
  if (!isValidProvinceCity(input.province ?? '', input.city ?? '')) {
    res.status(400).json({ error: 'استان یا شهر معتبر نیست' });
    return;
  }
  const existingVerified = db.prepare('SELECT verified FROM nutritionist_profiles WHERE user_id = ?').get(targetId) as { verified: number } | undefined;
  const verified = input.verified === undefined ? (existingVerified?.verified ?? 0) : (input.verified ? 1 : 0);
  profileUpsert(targetId, input, verified);
  // با تأیید، نقش متخصص تغذیه به کاربر داده می‌شود تا برای مراجعان قابل رویت باشد
  const makeNutritionist = input.makeNutritionist === true || verified === 1;
  if (makeNutritionist && target.role !== 'nutritionist' && target.role !== 'admin') {
    db.prepare("UPDATE users SET role = 'nutritionist' WHERE id = ?").run(targetId);
  }
  audit(req.user!.id, 'admin.nutritionist.update', targetId, { verified, makeNutritionist }, clientIp(req));
  res.json({ ok: true });
});

// تأیید متخصص + دادن نقش + قابل رویت کردن
engagementRouter.post('/admin/nutritionists/:id/approve', nutritionistAdmin, (req: AuthRequest, res) => {
  if (!canManageNutritionists(req.user!.role)) {
    res.status(403).json({ error: 'دسترسی مدیر متخصصان وجود ندارد' });
    return;
  }
  const targetId = String(req.params.id);
  const target = findUserById(targetId);
  if (!target) {
    res.status(404).json({ error: 'کاربر پیدا نشد' });
    return;
  }
  const existing = db.prepare('SELECT bio, specialties, province, city, price_irr, avatar_emoji, contact_phone FROM nutritionist_profiles WHERE user_id = ?').get(targetId) as
    | { bio: string; specialties: string; province: string; city: string; price_irr: number; avatar_emoji: string; contact_phone: string | null }
    | undefined;
  profileUpsert(targetId, {
    bio: existing?.bio ?? '',
    specialties: existing?.specialties ?? '',
    province: existing?.province ?? '',
    city: existing?.city ?? '',
    priceIRR: existing?.price_irr ?? 0,
    avatarEmoji: existing?.avatar_emoji ?? '👩‍⚕️',
    contactPhone: existing?.contact_phone ?? undefined,
  }, 1);
  if (target.role !== 'admin') db.prepare("UPDATE users SET role = 'nutritionist' WHERE id = ?").run(targetId);
  audit(req.user!.id, 'admin.nutritionist.approve', targetId, {}, clientIp(req));
  trackEvent('nutritionist.approved', targetId, { by: req.user!.id });
  notify(targetId, 'approved', 'حساب متخصص شما تأیید شد ✅', 'پروفایل شما حالا برای مراجعان قابل رویت است و می‌توانید مراجع بپذیرید.', {});
  res.json({ ok: true });
});
