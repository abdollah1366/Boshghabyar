import { randomUUID } from 'node:crypto';

import express, { Router } from 'express';
import { z } from 'zod';

import { authRequired } from '../auth.js';
import type { AuthRequest } from '../auth.js';
import { db, findUserById, now, trackEvent } from '../db.js';
import { parse } from '../domain.js';
import { MESSAGE_ATTACHMENT_MAX_BYTES, readMessageAttachment, saveMessageAttachment } from '../messageAttachments.js';
import { notify, unreadNotifications } from '../notify.js';

export const messagesRouter = Router();

// پیوست‌ها: نام فایل UUID و حدس‌نشدنی؛ فقط گفت‌وگوی خصوصی به آن ارجاع می‌دهد
messagesRouter.get('/messages/attachments/:file', (req, res) => {
  const file = readMessageAttachment(String(req.params.file));
  if (!file) {
    res.status(404).json({ error: 'فایل پیدا نشد' });
    return;
  }
  res.setHeader('Content-Type', file.mime);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.name)}"`);
  res.send(file.buffer);
});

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
  return me.nutritionist_id === otherId || other.nutritionist_id === meId;
}

function dmJson(m: Record<string, unknown>) {
  return {
    id: m.id, senderId: m.sender_id, recipientId: m.recipient_id, body: m.body, read: Boolean(m.read_at), createdAt: m.created_at,
    attachment: m.attachment_path
      ? { path: m.attachment_path, name: m.attachment_name, mime: m.attachment_mime, kind: m.attachment_kind }
      : null,
  };
}

messagesRouter.get('/messages/threads', (req: AuthRequest, res) => {
  const me = req.user!;
  const unreadDm = (db.prepare('SELECT COUNT(*) AS n FROM direct_messages WHERE recipient_id = ? AND read_at IS NULL').get(me.id) as { n: number }).n;
  const partnerIds = new Set<string>();
  for (const r of db.prepare('SELECT id FROM users WHERE nutritionist_id = ?').all(me.id) as unknown as Array<{ id: string }>) partnerIds.add(r.id);
  if (me.nutritionist_id) partnerIds.add(me.nutritionist_id);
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

// ---------- پیام با پیوست (متن + تصویر/فایل کمتر از ۳ مگابایت) ----------
messagesRouter.post(
  '/messages/with/:userId/attachment',
  express.raw({ type: () => true, limit: MESSAGE_ATTACHMENT_MAX_BYTES + 1024 }),
  (req: AuthRequest, res) => {
    const otherId = String(req.params.userId);
    if (!canChat(req.user!.id, otherId)) {
      res.status(403).json({ error: 'گفت‌وگو فقط بین متخصص و مراجعِ وصل‌شده ممکن است' });
      return;
    }
    const buffer = req.body as unknown;
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      res.status(400).json({ error: 'فایل معتبر ارسال نشده است' });
      return;
    }
    if (buffer.length >= MESSAGE_ATTACHMENT_MAX_BYTES) {
      res.status(413).json({ error: 'حجم فایل باید کمتر از ۳ مگابایت باشد' });
      return;
    }
    const me = req.user!;
    // هدر HTTP باید ASCII باشد؛ متن و نام فایل base64 (UTF-8) می‌شوند
    const decodeB64 = (v: string): string => {
      try { return Buffer.from(v, 'base64').toString('utf8'); } catch { return v; }
    };
    const body = decodeB64(String(req.header('x-body') ?? '')).slice(0, 2000);
    const mime = String(req.header('x-mime') ?? 'application/octet-stream').slice(0, 120);
    const fileName = decodeB64(String(req.header('x-file-name') ?? 'file')).slice(0, 160);
    const id = randomUUID();
    try {
      const att = saveMessageAttachment(id, buffer, fileName, mime);
      db.prepare(`INSERT INTO direct_messages (id, sender_id, recipient_id, body, created_at, attachment_path, attachment_name, attachment_mime, attachment_kind)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, me.id, otherId, body, now(), att.path, att.name, att.mime, att.kind);
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'ذخیرهٔ فایل ناموفق بود' });
      return;
    }
    const isNutritionistSender = me.role === 'nutritionist' || me.role === 'admin';
    notify(otherId, 'message', isNutritionistSender ? `پیام جدید از متخصص (${me.name})` : `پیام جدید از مراجع (${me.name})`, (body || '📎 پیوست').slice(0, 120), { withUserId: me.id });
    res.status(201).json({ ok: true, id });
  },
);
