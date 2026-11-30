import { randomUUID } from 'node:crypto';

import { db, now } from './db.js';

/** پیام/اعلان درون‌برنامه‌ای برای کاربر (وب و اپ) */
export function notify(userId: string, type: string, title: string, body = '', data: Record<string, unknown> = {}): void {
  db.prepare('INSERT INTO notifications (id, user_id, type, title, body, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), userId, type, title, body, JSON.stringify(data), now());
}

export function unreadNotifications(userId: string): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL').get(userId) as { n: number }).n;
}
