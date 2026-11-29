import { randomUUID } from 'node:crypto';

import { Router } from 'express';
import { z } from 'zod';

import { authRequired, roleRequired } from '../auth.js';
import type { AuthRequest } from '../auth.js';
import { db, now, trackEvent } from '../db.js';
import { audit, clientIp, parse } from '../domain.js';

export const supportRouter = Router();
export const supportAdminRouter = Router();

const CATEGORIES = ['general', 'technical', 'payment', 'nutrition', 'nutritionist', 'bug', 'feature', 'account'] as const;
const PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
const STATUSES = ['open', 'answered', 'closed'] as const;

interface TicketRow {
  id: string;
  user_id: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  created_at: string;
  updated_at: string;
}

function messageRows(ticketId: string) {
  return (db.prepare('SELECT * FROM ticket_messages WHERE ticket_id = ? ORDER BY created_at ASC').all(ticketId) as unknown as Array<Record<string, unknown>>)
    .map((m) => ({
      id: m.id,
      senderType: m.sender_type,
      senderId: m.sender_id,
      message: m.message,
      createdAt: m.created_at,
    }));
}

function ticketJson(t: TicketRow) {
  return {
    id: t.id,
    subject: t.subject,
    category: t.category,
    priority: t.priority,
    status: t.status,
    createdAt: t.created_at,
    updatedAt: t.updated_at,
  };
}

// ================= کاربر (مشتری یا متخصص) =================

const createSchema = z.object({
  subject: z.string().trim().min(3).max(200),
  message: z.string().trim().min(3).max(4000),
  category: z.enum(CATEGORIES).default('general'),
  priority: z.enum(PRIORITIES).default('normal'),
});

supportRouter.use(authRequired);

supportRouter.post('/tickets', (req: AuthRequest, res) => {
  const input = parse(createSchema, req.body);
  const id = randomUUID();
  const ts = now();
  db.prepare('INSERT INTO support_tickets (id, user_id, subject, category, priority, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(id, req.user!.id, input.subject, input.category, input.priority, 'open', ts, ts);
  db.prepare('INSERT INTO ticket_messages (id, ticket_id, sender_type, sender_id, message, created_at) VALUES (?,?,?,?,?,?)')
    .run(randomUUID(), id, 'user', req.user!.id, input.message, ts);
  trackEvent('ticket.created', req.user!.id, { ticketId: id });
  res.status(201).json({ ticket: ticketJson(db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(id) as unknown as TicketRow) });
});

supportRouter.get('/tickets', (req: AuthRequest, res) => {
  const rows = db.prepare('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100').all(req.user!.id) as unknown as TicketRow[];
  res.json({ tickets: rows.map(ticketJson) });
});

supportRouter.get('/tickets/:id', (req: AuthRequest, res) => {
  const t = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(String(req.params.id)) as unknown as TicketRow | undefined;
  if (!t || t.user_id !== req.user!.id) {
    res.status(404).json({ error: 'تیکت پیدا نشد' });
    return;
  }
  res.json({ ticket: ticketJson(t), messages: messageRows(t.id) });
});

supportRouter.post('/tickets/:id/messages', (req: AuthRequest, res) => {
  const input = parse(z.object({ message: z.string().trim().min(1).max(4000) }), req.body);
  const t = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(String(req.params.id)) as unknown as TicketRow | undefined;
  if (!t || t.user_id !== req.user!.id) {
    res.status(404).json({ error: 'تیکت پیدا نشد' });
    return;
  }
  db.prepare('INSERT INTO ticket_messages (id, ticket_id, sender_type, sender_id, message, created_at) VALUES (?,?,?,?,?,?)')
    .run(randomUUID(), t.id, 'user', req.user!.id, input.message, now());
  // پاسخ کاربر روی تیکت بسته/پاسخ‌داده، دوباره باز می‌کند
  db.prepare("UPDATE support_tickets SET status = CASE WHEN status = 'closed' THEN 'open' WHEN status = 'answered' THEN 'open' ELSE status END, updated_at = ? WHERE id = ?").run(now(), t.id);
  res.status(201).json({ ok: true });
});

supportRouter.post('/tickets/:id/close', (req: AuthRequest, res) => {
  const t = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(String(req.params.id)) as unknown as TicketRow | undefined;
  if (!t || t.user_id !== req.user!.id) {
    res.status(404).json({ error: 'تیکت پیدا نشد' });
    return;
  }
  db.prepare("UPDATE support_tickets SET status = 'closed', updated_at = ? WHERE id = ?").run(now(), t.id);
  res.json({ ok: true });
});

// ================= مدیر پشتیبانی =================

supportAdminRouter.use(roleRequired(['support_admin']));

supportAdminRouter.get('/tickets', (req: AuthRequest, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const where = status && (STATUSES as readonly string[]).includes(status) ? 'WHERE t.status = ?' : '';
  const params: string[] = where ? [status] : [];
  const rows = db.prepare(
    `SELECT t.*, u.name AS user_name, u.phone AS user_phone, u.role AS user_role,
            (SELECT COUNT(*) FROM ticket_messages m WHERE m.ticket_id = t.id) AS message_count
     FROM support_tickets t JOIN users u ON u.id = t.user_id ${where}
     ORDER BY t.updated_at DESC LIMIT 200`,
  ).all(...params) as unknown as Array<Record<string, unknown>>;
  res.json({
    tickets: rows.map((t) => ({
      ...ticketJson(t as unknown as TicketRow),
      userId: t.user_id,
      userName: t.user_name,
      userPhone: t.user_phone,
      userRole: t.user_role,
      messageCount: t.message_count,
    })),
  });
});

supportAdminRouter.get('/tickets/:id', (req: AuthRequest, res) => {
  const t = db.prepare(
    `SELECT t.*, u.name AS user_name, u.phone AS user_phone, u.role AS user_role
     FROM support_tickets t JOIN users u ON u.id = t.user_id WHERE t.id = ?`,
  ).get(String(req.params.id)) as unknown as (TicketRow & { user_name: string; user_phone: string | null; user_role: string }) | undefined;
  if (!t) {
    res.status(404).json({ error: 'تیکت پیدا نشد' });
    return;
  }
  res.json({
    ticket: { ...ticketJson(t), userId: t.user_id, userName: t.user_name, userPhone: t.user_phone, userRole: t.user_role },
    messages: messageRows(t.id),
  });
});

supportAdminRouter.post('/tickets/:id/messages', (req: AuthRequest, res) => {
  const input = parse(z.object({ message: z.string().trim().min(1).max(4000) }), req.body);
  const t = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(String(req.params.id)) as unknown as TicketRow | undefined;
  if (!t) {
    res.status(404).json({ error: 'تیکت پیدا نشد' });
    return;
  }
  db.prepare('INSERT INTO ticket_messages (id, ticket_id, sender_type, sender_id, message, created_at) VALUES (?,?,?,?,?,?)')
    .run(randomUUID(), t.id, 'staff', req.user!.id, input.message, now());
  db.prepare("UPDATE support_tickets SET status = 'answered', updated_at = ? WHERE id = ?").run(now(), t.id);
  audit(req.user!.id, 'admin.ticket.reply', t.id, {}, clientIp(req));
  res.status(201).json({ ok: true });
});

supportAdminRouter.patch('/tickets/:id', (req: AuthRequest, res) => {
  const input = parse(z.object({ status: z.enum(STATUSES).optional(), priority: z.enum(PRIORITIES).optional() }), req.body);
  const t = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(String(req.params.id)) as unknown as TicketRow | undefined;
  if (!t) {
    res.status(404).json({ error: 'تیکت پیدا نشد' });
    return;
  }
  if (input.status) db.prepare('UPDATE support_tickets SET status = ?, updated_at = ? WHERE id = ?').run(input.status, now(), t.id);
  if (input.priority) db.prepare('UPDATE support_tickets SET priority = ?, updated_at = ? WHERE id = ?').run(input.priority, now(), t.id);
  audit(req.user!.id, 'admin.ticket.update', t.id, input, clientIp(req));
  res.json({ ok: true });
});
