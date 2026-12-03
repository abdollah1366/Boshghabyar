import { Router } from 'express';

import { FOODS, entryPrice } from '@boshghabyar/core';
import type { Food } from '@boshghabyar/core';

import { roleRequired } from '../auth.js';
import type { AuthRequest } from '../auth.js';
import { config } from '../config.js';
import { db, planOf } from '../db.js';
import { audit, clientIp, sharedFoods } from '../domain.js';

export const analyticsRouter = Router();
analyticsRouter.use(roleRequired(['research_admin']));

// اگر بعداً بسته پولی شد، فقط research_admin یا Pro باید وارد شود (فعلاً رایگان)
analyticsRouter.use((req: AuthRequest, res, next) => {
  if (config.analyticsPaid && req.user!.role !== 'research_admin' && req.user!.role !== 'admin' && planOf(req.user!) !== 'pro') {
    res.status(403).json({ error: 'دسترسی به بستهٔ آماری پیشرفته نیازمند اشتراک است', upgradeRequired: true });
    return;
  }
  next();
});

const AGE_CASE = `CASE
  WHEN age IS NULL THEN 'نامشخص'
  WHEN age < 18 THEN 'زیر ۱۸'
  WHEN age BETWEEN 18 AND 29 THEN '۱۸-۲۹'
  WHEN age BETWEEN 30 AND 44 THEN '۳۰-۴۴'
  WHEN age BETWEEN 45 AND 59 THEN '۴۵-۵۹'
  ELSE '۶۰+' END`;

function regionFilter(req: AuthRequest, alias = 'u'): { where: string; params: string[] } {
  const province = typeof req.query.province === 'string' ? req.query.province.trim() : '';
  const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
  const parts: string[] = [];
  const params: string[] = [];
  if (province) { parts.push(`${alias}.province = ?`); params.push(province); }
  if (city) { parts.push(`${alias}.city = ?`); params.push(city); }
  return { where: parts.length ? ` AND ${parts.join(' AND ')}` : '', params };
}

function foodMap(): Map<string, Food> {
  const map = new Map<string, Food>(FOODS.map((f) => [f.id, f]));
  for (const f of sharedFoods()) map.set(f.id, f);
  return map;
}

interface MealJoin { food_id: string; grams: number; user_id: string }
function mealsJoin(filter: { where: string; params: string[] }): MealJoin[] {
  return db.prepare(`SELECT m.food_id, m.grams, m.user_id FROM meals m JOIN users u ON u.id = m.user_id WHERE 1=1${filter.where}`)
    .all(...filter.params) as unknown as MealJoin[];
}

// ---------- جمعیت‌شناسی ----------
analyticsRouter.get('/demographics', (req: AuthRequest, res) => {
  const total = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
  const byGender = db.prepare("SELECT COALESCE(sex, 'نامشخص') AS k, COUNT(*) AS n FROM users GROUP BY COALESCE(sex, 'نامشخص')").all();
  const byAgeGroup = db.prepare(`SELECT ${AGE_CASE} AS k, COUNT(*) AS n FROM users GROUP BY k ORDER BY n DESC`).all();
  const byProvince = db.prepare("SELECT COALESCE(NULLIF(province, ''), 'نامشخص') AS k, COUNT(*) AS n FROM users GROUP BY k ORDER BY n DESC LIMIT 20").all();
  const byCity = db.prepare("SELECT COALESCE(NULLIF(city, ''), 'نامشخص') AS k, COUNT(*) AS n FROM users GROUP BY k ORDER BY n DESC LIMIT 20").all();
  audit(req.user!.id, 'analytics.demographics', null, {}, clientIp(req));
  res.json({ total, byGender, byAgeGroup, byProvince, byCity });
});

// ---------- پرمصرف‌ترین غذاها در منطقه ----------
analyticsRouter.get('/foods', (req: AuthRequest, res) => {
  const filter = regionFilter(req);
  const limit = Math.min(30, Math.max(5, Number(req.query.limit ?? 15) || 15));
  const map = foodMap();
  const rows = mealsJoin(filter);
  const agg = new Map<string, { count: number; grams: number; users: Set<string>; price: number }>();
  for (const m of rows) {
    const food = map.get(m.food_id);
    if (!food) continue;
    const a = agg.get(m.food_id) ?? { count: 0, grams: 0, users: new Set<string>(), price: 0 };
    a.count += 1;
    a.grams += m.grams;
    a.users.add(m.user_id);
    a.price += entryPrice({ id: '', userId: m.user_id, foodId: m.food_id, grams: m.grams, mealType: 'lunch', date: '', createdAt: '' }, [...map.values()]);
    agg.set(m.food_id, a);
  }
  const foods = [...agg.entries()]
    .map(([id, a]) => ({
      foodId: id,
      nameFa: map.get(id)?.nameFa ?? id,
      count: a.count,
      grams: a.grams,
      users: a.users.size,
      totalPriceIRR: Math.round(a.price),
    }))
    .sort((x, y) => y.count - x.count)
    .slice(0, limit);
  res.json({ foods, totalMeals: rows.length });
});

// ---------- هزینهٔ غذا بر اساس استان/شهر ----------
analyticsRouter.get('/spend', (req: AuthRequest, res) => {
  const groupBy = req.query.groupBy === 'city' ? 'city' : 'province';
  const map = foodMap();
  const rows = db.prepare(`SELECT u.${groupBy} AS region, m.food_id, m.grams, m.user_id FROM meals m JOIN users u ON u.id = m.user_id`).all() as unknown as Array<{ region: string | null; food_id: string; grams: number; user_id: string }>;
  const agg = new Map<string, { users: Set<string>; meals: number; price: number }>();
  for (const r of rows) {
    const food = map.get(r.food_id);
    if (!food) continue;
    const key = r.region && r.region.trim() ? r.region : 'نامشخص';
    const a = agg.get(key) ?? { users: new Set<string>(), meals: 0, price: 0 };
    a.users.add(r.user_id);
    a.meals += 1;
    a.price += entryPrice({ id: '', userId: r.user_id, foodId: r.food_id, grams: r.grams, mealType: 'lunch', date: '', createdAt: '' }, [...map.values()]);
    agg.set(key, a);
  }
  const regions = [...agg.entries()].map(([region, a]) => ({
    region,
    users: a.users.size,
    meals: a.meals,
    totalPriceIRR: Math.round(a.price),
    avgPricePerUserIRR: a.users.size ? Math.round(a.price / a.users.size) : 0,
  })).sort((x, y) => y.avgPricePerUserIRR - x.avgPricePerUserIRR);
  res.json({ groupBy, regions });
});

// ---------- مصرف یک غذا در دسته‌های سنی ----------
analyticsRouter.get('/food-by-age', (req: AuthRequest, res) => {
  const foodId = String(req.query.foodId ?? '');
  const rows = db.prepare(`SELECT ${AGE_CASE} AS age_group, COUNT(*) AS n, SUM(m.grams) AS grams, COUNT(DISTINCT m.user_id) AS users
    FROM meals m JOIN users u ON u.id = m.user_id WHERE m.food_id = ? GROUP BY age_group ORDER BY n DESC`).all(foodId);
  res.json({ foodId, nameFa: foodMap().get(foodId)?.nameFa ?? foodId, groups: rows });
});

// ---------- غذا و شاخص‌های سلامتی (مصرف‌کنندگان در برابر بقیه) ----------
analyticsRouter.get('/food-health', (req: AuthRequest, res) => {
  const foodId = String(req.query.foodId ?? '');
  const consumerIds = new Set((db.prepare('SELECT DISTINCT user_id FROM meals WHERE food_id = ?').all(foodId) as unknown as Array<{ user_id: string }>).map((r) => r.user_id));
  const allUsers = db.prepare('SELECT id, age, sex, province, city, weight_kg, height_cm FROM users').all() as unknown as Array<{
    id: string; age: number | null; sex: string | null; province: string | null; city: string | null; weight_kg: number | null; height_cm: number | null;
  }>;
  const latest = new Map<string, Map<string, number>>();
  const healthRows = db.prepare("SELECT user_id, type, value, measured_at FROM health_measurements WHERE type IN ('weight', 'blood_sugar', 'systolic_bp', 'diastolic_bp', 'hba1c') ORDER BY measured_at ASC").all() as unknown as Array<{ user_id: string; type: string; value: number; measured_at: string }>;
  for (const h of healthRows) {
    if (!latest.has(h.user_id)) latest.set(h.user_id, new Map());
    latest.get(h.user_id)!.set(h.type, h.value);
  }

  function statsFor(ids: Set<string>) {
    const out: Record<string, number | null> = {};
    const users = allUsers.filter((u) => ids.has(u.id));
    const bmis = users.filter((u) => u.weight_kg && u.height_cm).map((u) => u.weight_kg! / ((u.height_cm! / 100) ** 2));
    out.users = users.length;
    out.bmi = bmis.length ? Math.round((bmis.reduce((a, b) => a + b, 0) / bmis.length) * 10) / 10 : null;
    for (const type of ['weight', 'blood_sugar', 'systolic_bp', 'diastolic_bp', 'hba1c']) {
      const values = users.map((u) => latest.get(u.id)?.get(type)).filter((v): v is number => typeof v === 'number');
      out[type] = values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null;
    }
    return out;
  }

  const consumers = statsFor(consumerIds);
  const others = statsFor(new Set(allUsers.filter((u) => !consumerIds.has(u.id)).map((u) => u.id)));
  const MIN_GROUP = 3;
  res.json({
    foodId,
    nameFa: foodMap().get(foodId)?.nameFa ?? foodId,
    minGroup: MIN_GROUP,
    consumers: (consumers.users ?? 0) >= MIN_GROUP ? consumers : { users: consumers.users ?? 0, suppressed: true },
    others: (others.users ?? 0) >= MIN_GROUP ? others : { users: others.users ?? 0, suppressed: true },
  });
});

// ---------- فهرست غذاها برای فیلتر ----------
analyticsRouter.get('/foods-list', (_req, res) => {
  const map = foodMap();
  res.json({ foods: [...map.values()].map((f) => ({ id: f.id, nameFa: f.nameFa, category: f.category })) });
});
