// سه کاربر نمایشی برای ارائه به سرمایه‌گذاران، هر کدام با یک ماه وعده و شاخص سلامتی.
// اجرا روی سرور: docker compose exec api node scripts/seed-investor-demo.mjs
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { FOODS, computeIntakeRecommendation, referralCodeFromBytes } from '../packages/core/dist/index.js';
import { randomBytes } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const dbPath = resolve(process.env.DATABASE_PATH ?? resolve(here, '../apps/api/data/boshghabyar.db'));
mkdirSync(dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON;');
const now = () => new Date().toISOString();
const day = (offset) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);

const PERSONAS = [
  {
    phone: '09130000001', name: 'علی رضایی', sex: 'male', age: 28, province: 'تهران', city: 'تهران',
    height: 180, weight: 78, activity: 'moderate', goal: 'muscle-gain', weekly: 5_000_000,
    glucose: 92, hba1c: 5.2, systolic: 118, diastolic: 76,
  },
  {
    phone: '09130000002', name: 'مریم حسینی', sex: 'female', age: 45, province: 'آذربایجان شرقی', city: 'تبریز',
    height: 163, weight: 82, activity: 'light', goal: 'weight-loss', weekly: 10_000_000,
    glucose: 104, hba1c: 5.9, systolic: 126, diastolic: 82,
  },
  {
    phone: '09130000003', name: 'رضا کریمی', sex: 'male', age: 62, province: 'اصفهان', city: 'اصفهان',
    height: 172, weight: 88, activity: 'sedentary', goal: 'balance', weekly: 20_000_000,
    glucose: 132, hba1c: 6.8, systolic: 138, diastolic: 88,
  },
];

const mealTypes = ['breakfast', 'lunch', 'dinner', 'snack'];
const insertUser = db.prepare(`INSERT INTO users (
  id, name, phone, role, plan, referral_code, research_consent,
  calorie_target, protein_target, carbs_target, fat_target, fiber_target, daily_budget_irr, goal_type,
  sex, age, height_cm, weight_kg, activity_level, province, city, created_at, last_login_at
) VALUES (?, ?, ?, 'user', 'free', ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
const insertMeal = db.prepare('INSERT INTO meals (id, user_id, food_id, grams, meal_type, date, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
const insertHealth = db.prepare('INSERT INTO health_measurements (id, user_id, type, value, unit, measured_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');

for (const p of PERSONAS) {
  const existing = db.prepare('SELECT id FROM users WHERE phone = ?').get(p.phone);
  if (existing) {
    console.log(`skip (exists): ${p.name}`);
    continue;
  }
  const rec = computeIntakeRecommendation({
    sex: p.sex, age: p.age, heightCm: p.height, weightKg: p.weight, activity: p.activity, goal: p.goal,
    fastingGlucose: p.glucose, hba1c: p.hba1c,
  });
  const userId = randomUUID();
  const createdAt = day(35) + 'T08:00:00.000Z';
  insertUser.run(
    userId, p.name, p.phone, referralCodeFromBytes(randomBytes(8)),
    rec.calorieTarget, rec.proteinTarget, rec.carbsTarget, rec.fatTarget, rec.fiberTarget,
    Math.round(p.weekly / 7), p.goal, p.sex, p.age, p.height, p.weight, p.activity,
    p.province, p.city, createdAt, now(),
  );

  // ۳۰ روز وعده: الگوی قطعی از غذاها برای تنوع واقعی‌نما
  for (let d = 30; d >= 1; d -= 1) {
    const mealsToday = 3 + ((d + p.age) % 2); // ۳ یا ۴ وعده
    for (let m = 0; m < mealsToday; m += 1) {
      const food = FOODS[(d * 7 + m * 11 + p.age) % FOODS.length];
      const grams = Math.round(food.serving.grams * (0.8 + ((d + m) % 4) * 0.2));
      insertMeal.run(randomUUID(), userId, food.id, grams, mealTypes[m % mealTypes.length], day(d), 'manual', `${day(d)}T0${8 + m}:15:00.000Z`);
    }
  }

  // شاخص‌های سلامتی در چند تاریخ
  for (const d of [30, 21, 14, 7, 1]) {
    const wobble = ((d + p.age) % 5) - 2;
    insertHealth.run(randomUUID(), userId, 'weight', p.weight + wobble * 0.3, 'kg', day(d), now());
    insertHealth.run(randomUUID(), userId, 'blood_sugar', p.glucose + wobble * 2, 'mg/dL', day(d), now());
    insertHealth.run(randomUUID(), userId, 'systolic_bp', p.systolic + wobble, 'mmHg', day(d), now());
    insertHealth.run(randomUUID(), userId, 'diastolic_bp', p.diastolic + wobble, 'mmHg', day(d), now());
    insertHealth.run(randomUUID(), userId, 'height', p.height, 'cm', day(d), now());
    insertHealth.run(randomUUID(), userId, 'hba1c', p.hba1c, '%', day(d), now());
  }
  console.log(`created: ${p.name} (${p.phone}) — ${p.city} — بودجه هفتگی ${p.weekly.toLocaleString('fa-IR')} تومان`);
}
console.log('done. ورود با همان شمارهٔ موبایل + کد پیامکی.');
