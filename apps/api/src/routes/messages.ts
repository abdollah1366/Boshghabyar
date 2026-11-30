import { randomUUID } from 'node:crypto';

import { Router } from 'express';
import { z } from 'zod';

import { authRequired } from '../auth.js';
import type { AuthRequest } from '../auth.js';
import { db, findUserById, now, trackEvent } from '../db.js';
import { notify, unreadNotifications } from '../notify.js';
import { parse } from '../domain.js';

export const messagesRouter = Router();
messagesRouter.use(authRequired);

// ---------- اعلان‌ها ----------

messagesRouter.get('/notifications', (req: AuthRequest, res) => {
  const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').all(req.user!.id) as unknown as Array<Record<string, unknown>>;
  res.json({
    unread: unreadNotifications(req.user!.id),
    notifications: rows.map((n) => ({
      id: n.id, type: n.type, title: n.title, body: n.body, data: JSON.parse(String(n.data)),
      read: Boolean(n.read_at), createdAt: n.created_at,
    })),
  });
});

messagesRouter.get('/notifications/unread-count', (req: AuthRequest, res) => {
  const unreadDm = (db.prepare('SELECT COUNT(*) AS n FROM direct_messages WHERE recipient_id = ? AND read_at IS NULL').get(req.user!.id) as { n: number }).n;
  res.json({ unread: unreadNotifications(req.user!.id) + unreadDm });
});

messagesRouter.post('/notifications/read', (req: AuthRequest, res) => {
  db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(now(), req.user!.id);
  res.json({ ok: true });
});

// ---------- پیام مستقیم متخصص ↔ مراجع ----------

/** آیا این دو کاربر اجازهٔ گفت‌وگو دارند؟ (متخصص و مراجعِ وصل‌شده، یا مدیر) */
function canChat(meId: string, otherId: string): boolean {
  const me = findUserById(meId);
  const other = findUserById(otherId);
  if (!me || !other) return false;
  if (me.role === 'admin' || other.role === 'admin') return true;
  // من مراجعِ متخصصِ مقابل هستم یا متخصصِ مراجعِ مقابل
  return me.nutritionist_id === otherId || other.nutritionist_id === meId;
}

function dmJson(m: Record<string, unknown>) {
  return { id: m.id, senderId: m.sender_id, recipientId: m.recipient_id, body: m.body, read: Boolean(m.read_at), createdAt: m.created_at };
}

messagesRouter.get('/messages/threads', (req: AuthRequest, res) => {
  const me = req.user!;
  const unreadDm = (db.prepare('SELECT COUNT(*) AS n FROM direct_messages WHERE recipient_id = ? AND read_at IS NULL').get(me.id) as { n: number }).n;
  const partnerIds = new Set<string>();
  // مراجعانِ من
  for (const r of db.prepare('SELECT id FROM users WHERE nutritionist_id = ?').all(me.id) as unknown as Array<{ id: string }>) partnerIds.add(r.id);
  // متخصصِ من
  if (me.nutritionist_id) partnerIds.add(me.nutritionist_id);
  // کسانی که قبلاً با آن‌ها پیام ردوبدل شده
  for (const r of db.prepare('SELECT DISTINCT CASE WHEN sender_id = ? THEN recipient_id ELSE sender_id END AS pid FROM direct_messages WHERE sender_id = ? OR recipient_id = ?').all(me.id, me.id, me.id) as unknown as Array<{ pid: string }>) {
    partnerIds.add(r.pid);
  }
  partnerIds.delete(me.id);

  const threads = [...partnerIds].map((pid) => {
    const other = findUserById(pid);
    if (!other) return null;
    const last = db.prepare(
      'SELECT body, created_at FROM direct_messages WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?) ORDER BY created_at DESC LIMIT 1',
    ).get(me.id, pid, pid, me.id) as { body: string; created_at: string } | undefined;
    const unread = (db.prepare('SELECT COUNT(*) AS n FROM direct_messages WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL').get(pid, me.id) as { n: number }).n;
    return { userId: pid, name: other.name, role: other.role, lastBody: last?.body ?? null, lastAt: last?.created_at ?? null, unread };
  }).filter((t): t is NonNullable<typeof t> => t !== null)
    .sort((a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? ''));

  res.json({ threads, unreadDm });
});

messagesRouter.get('/messages/with/:userId', (req: AuthRequest, res) => {
  const otherId = String(req.params.userId);
  if (!canChat(req.user!.id, otherId)) {
    res.status(403).json({ error: 'گفت‌وگو فقط بین متخصص و مراجعِ وصل‌شده ممکن است' });
    return;
  }
  const other = findUserById(otherId)!;
  const rows = db.prepare(
    `SELECT * FROM direct_messages WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?) ORDER BY created_at ASC LIMIT 200`,
  ).all(req.user!.id, otherId, otherId, req.user!.id) as unknown as Array<Record<string, unknown>>;
  db.prepare('UPDATE direct_messages SET read_at = ? WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL').run(now(), otherId, req.user!.id);
  res.json({ other: { id: other.id, name: other.name, role: other.role }, messages: rows.map(dmJson) });
});

messagesRouter.post('/messages/with/:userId', (req: AuthRequest, res) => {
  const input = parse(z.object({ body: z.string().trim().min(1).max(2000) }), req.body);
  const otherId = String(req.params.userId);
  if (!canChat(req.user!.id, otherId)) {
    res.status(403).json({ error: 'گفت‌وگو فقط بین متخصص و مراجعِ وصل‌شده ممکن است' });
    return;
  }
  const me = req.user!;
  const other = findUserById(otherId)!;
  const id = randomUUID();
  db.prepare('INSERT INTO direct_messages (id, sender_id, recipient_id, body, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, me.id, otherId, input.body, now());
  const isNutritionistSender = me.role === 'nutritionist' || me.role === 'admin';
  notify(
    otherId,
    'message',
    isNutritionistSender ? `پیام جدید از متخصص (${me.name})` : `پیام جدید از مراجع (${me.name})`,
    input.body.slice(0, 120),
    { withUserId: me.id },
  );
  trackEvent('message.sent', me.id, { to: otherId, role: me.role });
  res.status(201).json({ ok: true, id });
});
