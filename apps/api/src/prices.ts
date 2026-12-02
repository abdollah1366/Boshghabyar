import { randomUUID } from 'node:crypto';

import type { Food } from '@boshghabyar/core';

import { db, now } from './db.js';

export interface CrowdPrice {
  avg: number;
  count: number;
  myPrice: number | null;
}

/**
 * قیمت جمعی غذاها: اگر دست‌کم یک نفر قیمت ثبت کرده باشد، میانگین نمایش داده می‌شود.
 * اگر فقط خود کاربر قیمت داده باشد، همان قیمت خودش. اگر هیچ‌کس نداده، غذای سفارشی
 * بدون قیمت است و غذای پیش‌فرض، قیمت عرفی جدول را نگه می‌دارد.
 */
export function applyCrowdPrices(foods: Food[], userId: string, defaultIds: Set<string>): Food[] {
  if (foods.length === 0) return foods;
  const keys = foods.map((f) => f.id);
  const placeholders = keys.map(() => '?').join(',');
  const rows = db.prepare(
    `SELECT food_key, COUNT(*) AS cnt, AVG(price_irr) AS avg_price,
            MAX(CASE WHEN user_id = ? THEN price_irr END) AS my_price
     FROM food_price_reports WHERE food_key IN (${placeholders}) GROUP BY food_key`,
  ).all(userId, ...keys) as unknown as Array<{ food_key: string; cnt: number; avg_price: number; my_price: number | null }>;
  const map = new Map(rows.map((r) => [r.food_key, r]));

  return foods.map((f) => {
    const r = map.get(f.id);
    if (r && r.cnt > 0) {
      return { ...f, estimatedPriceIRR: Math.round(r.avg_price), priceVotes: r.cnt, priceSource: 'crowd' as const };
    }
    if (r?.my_price) {
      return { ...f, estimatedPriceIRR: r.my_price, priceVotes: 0, priceSource: 'own' as const };
    }
    if (defaultIds.has(f.id)) {
      return { ...f, priceVotes: 0, priceSource: 'default' as const };
    }
    // غذای کاربری بدون هیچ قیمتی: قیمت نمایش داده نمی‌شود
    return { ...f, estimatedPriceIRR: 0, priceVotes: 0, priceSource: 'none' as const };
  });
}

/** ثبت/به‌روزرسانی قیمت مصرف‌کننده توسط کاربر (بدون ضریب؛ قیمت همان روی بسته/مغازه) */
export function reportPrice(userId: string, foodKey: string, priceIRR: number): CrowdPrice {
  const ts = now();
  db.prepare(
    `INSERT INTO food_price_reports (id, food_key, user_id, price_irr, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(food_key, user_id) DO UPDATE SET price_irr = excluded.price_irr, updated_at = excluded.updated_at`,
  ).run(randomUUID(), foodKey, userId, priceIRR, ts, ts);
  const agg = db.prepare('SELECT COUNT(*) AS cnt, AVG(price_irr) AS avg_price FROM food_price_reports WHERE food_key = ?').get(foodKey) as { cnt: number; avg_price: number };
  return { avg: Math.round(agg.avg_price), count: agg.cnt, myPrice: priceIRR };
}
