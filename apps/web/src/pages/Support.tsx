import { useState } from 'react';
import type { FormEvent } from 'react';

import { EmptyState, Notice, PageHead } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { useApi } from '../lib/hooks';
import { useDocumentTitle } from '../lib/hooks';

const CATEGORIES = [
  { v: 'general', label: 'عمومی' },
  { v: 'technical', label: 'فنی' },
  { v: 'payment', label: 'پرداخت' },
  { v: 'nutrition', label: 'تغذیه' },
  { v: 'nutritionist', label: 'متخصص' },
  { v: 'bug', label: 'گزارش باگ' },
  { v: 'feature', label: 'پیشنهاد قابلیت' },
  { v: 'account', label: 'حساب کاربری' },
];
const STATUS_LABELS: Record<string, string> = { open: 'باز', answered: 'پاسخ‌داده', closed: 'بسته' };

interface Ticket { id: string; subject: string; category: string; priority: string; status: string; createdAt: string; updatedAt: string }
interface Msg { id: string; senderType: string; message: string; createdAt: string }

export function Support() {
  useDocumentTitle('پشتیبانی');
  const toast = useToast();
  const tickets = useApi<{ tickets: Ticket[] }>('/api/support/tickets');
  const [openId, setOpenId] = useState<string | null>(null);
  const detail = useApi<{ ticket: Ticket; messages: Msg[] }>(openId ? `/api/support/tickets/${openId}` : null);

  // فرم تیکت جدید
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState('general');
  const [priority, setPriority] = useState('normal');
  const [creating, setCreating] = useState(false);

  // پاسخ کاربر
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (subject.trim().length < 3 || message.trim().length < 3) return;
    setCreating(true);
    try {
      const r = await api<{ ticket: Ticket }>('/api/support/tickets', { method: 'POST', json: { subject: subject.trim(), message: message.trim(), category, priority } });
      toast.success('تیکت ثبت شد');
      setSubject(''); setMessage(''); setCategory('general'); setPriority('normal');
      tickets.reload(); setOpenId(r.ticket.id);
    } catch (err) { toast.error(errorMessage(err)); } finally { setCreating(false); }
  };

  const sendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!openId || !reply.trim()) return;
    setSending(true);
    try { await api(`/api/support/tickets/${openId}/messages`, { method: 'POST', json: { message: reply.trim() } }); setReply(''); detail.reload(); tickets.reload(); }
    catch (err) { toast.error(errorMessage(err)); } finally { setSending(false); }
  };

  const close = async () => {
    if (!openId) return;
    try { await api(`/api/support/tickets/${openId}/close`, { method: 'POST', json: {} }); detail.reload(); tickets.reload(); toast.success('تیکت بسته شد'); }
    catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <div className="page">
      <PageHead title="پشتیبانی" subtitle="تیکت ثبت کنید؛ تیم پشتیبانی پاسخ می‌دهد" />

      <div className="grid grid-2" style={{ alignItems: 'start' }}>
        <form className="card stack" onSubmit={create} aria-label="تیکت جدید">
          <h2 style={{ fontSize: 'var(--text-md)' }}>تیکت جدید</h2>
          <div className="field"><label>موضوع</label><input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} required /></div>
          <div className="row">
            <div className="field grow"><label>دسته</label><select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}</select></div>
            <div className="field grow"><label>اولویت</label><select className="select" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="low">کم</option><option value="normal">عادی</option><option value="high">زیاد</option><option value="urgent">فوری</option>
            </select></div>
          </div>
          <div className="field"><label>پیام</label><textarea className="input" rows={5} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={4000} required /></div>
          <button className="btn" type="submit" disabled={creating}>ثبت تیکت</button>
        </form>

        <section className="card stack" aria-label="تیکت‌های من">
          <h2 style={{ fontSize: 'var(--text-md)' }}>تیکت‌های من</h2>
          {!tickets.data ? <p className="small muted">در حال بارگذاری…</p> : tickets.data.tickets.length === 0 ? <EmptyState icon="check" text="هنوز تیکتی ثبت نکرده‌اید." /> : (
            <div className="stack-xs" style={{ maxHeight: 420, overflow: 'auto' }}>
              {tickets.data.tickets.map((t) => (
                <button key={t.id} className={`card ${openId === t.id ? 'card-hero' : ''}`} style={{ textAlign: 'start', width: '100%', padding: 12 }} onClick={() => { setOpenId(t.id); setReply(''); }}>
                  <div className="row between"><strong className="truncate">{t.subject}</strong><span className="badge">{STATUS_LABELS[t.status] ?? t.status}</span></div>
                  <div className="tiny muted">{formatDateTime(t.updatedAt)}</div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {openId && detail.data && (
        <section className="card stack" style={{ marginTop: 'var(--space-4)' }} aria-label="گفت‌وگو">
          <div className="row between"><h2 style={{ fontSize: 'var(--text-md)' }}>{detail.data.ticket.subject}</h2><span className="badge">{STATUS_LABELS[detail.data.ticket.status] ?? detail.data.ticket.status}</span></div>
          <div className="stack-xs" style={{ maxHeight: 360, overflow: 'auto' }}>
            {detail.data.messages.map((m) => (
              <div key={m.id} className={m.senderType === 'staff' ? 'card card-hero' : 'card'} style={{ padding: 10 }}>
                <div className="tiny muted">{m.senderType === 'staff' ? 'پشتیبانی' : 'شما'} · {formatDateTime(m.createdAt)}</div>
                <div style={{ whiteSpace: 'pre-wrap' }}>{m.message}</div>
              </div>
            ))}
          </div>
          <form onSubmit={sendReply} className="stack-sm">
            <textarea className="input" rows={3} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="پاسخ شما…" maxLength={4000} />
            <div className="row">
              <button className="btn" type="submit" disabled={sending || !reply.trim()}>ارسال</button>
              {detail.data.ticket.status !== 'closed' && <button className="btn btn-secondary" type="button" onClick={close}>بستن تیکت</button>}
            </div>
          </form>
          {detail.data.ticket.status === 'closed' && <Notice>این تیکت بسته شده؛ اگر پیام جدیدی بنویسید، دوباره باز می‌شود.</Notice>}
        </section>
      )}
    </div>
  );
}

