import { useState } from 'react';
import type { FormEvent } from 'react';

import { EmptyState, ErrorState, Notice, Skeleton } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { api, errorMessage, query } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { useApi } from '../lib/hooks';

const CATEGORY_LABELS: Record<string, string> = {
  general: 'عمومی', technical: 'فنی', payment: 'پرداخت', nutrition: 'تغذیه', nutritionist: 'متخصص', bug: 'باگ', feature: 'پیشنهاد', account: 'حساب',
};
const PRIORITY_LABELS: Record<string, string> = { low: 'کم', normal: 'عادی', high: 'زیاد', urgent: 'فوری' };
const STATUS_LABELS: Record<string, string> = { open: 'باز', answered: 'پاسخ‌داده', closed: 'بسته' };

interface AdminTicket {
  id: string; subject: string; category: string; priority: string; status: string; createdAt: string; updatedAt: string;
  userId: string; userName: string; userPhone: string | null; userRole: string; messageCount: number;
}
interface Msg { id: string; senderType: string; senderId: string; message: string; createdAt: string }

export function AdminSupport() {
  const toast = useToast();
  const [status, setStatus] = useState('');
  const tickets = useApi<{ tickets: AdminTicket[] }>(`/api/admin/support/tickets${query({ status })}`);
  const [openId, setOpenId] = useState<string | null>(null);
  const detail = useApi<{ ticket: AdminTicket; messages: Msg[] }>(openId ? `/api/admin/support/tickets/${openId}` : null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!openId || !reply.trim()) return;
    setBusy(true);
    try {
      await api(`/api/admin/support/tickets/${openId}/messages`, { method: 'POST', json: { message: reply.trim() } });
      setReply('');
      detail.reload();
      tickets.reload();
      toast.success('پاسخ ارسال شد');
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  const setTicket = async (field: 'status' | 'priority', value: string) => {
    if (!openId) return;
    try {
      await api(`/api/admin/support/tickets/${openId}`, { method: 'PATCH', json: { [field]: value } });
      detail.reload();
      tickets.reload();
    } catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <div className="grid grid-2" style={{ alignItems: 'start' }}>
      <section className="stack" aria-labelledby="sup-list">
        <div className="row between">
          <h2 id="sup-list" style={{ fontSize: 'var(--text-md)' }}>تیکت‌های پشتیبانی</h2>
          <select className="select" style={{ maxWidth: 160 }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">همه</option>
            <option value="open">باز</option>
            <option value="answered">پاسخ‌داده</option>
            <option value="closed">بسته</option>
          </select>
        </div>
        {tickets.error && !tickets.data ? <ErrorState message={tickets.error} onRetry={tickets.reload} /> : !tickets.data ? <Skeleton height={160} radius={14} /> : tickets.data.tickets.length === 0 ? (
          <div className="card"><EmptyState icon="check" text="تیکتی نیست." /></div>
        ) : (
          <div className="stack-xs" style={{ maxHeight: 520, overflow: 'auto' }}>
            {tickets.data.tickets.map((t) => (
              <button key={t.id} className={`card clickable-row ${openId === t.id ? 'card-hero' : ''}`} style={{ textAlign: 'start', width: '100%', padding: 12 }} onClick={() => { setOpenId(t.id); setReply(''); }}>
                <div className="row between"><strong className="truncate">{t.subject}</strong><span className="badge">{STATUS_LABELS[t.status] ?? t.status}</span></div>
                <div className="tiny muted">{t.userName} · {t.userRole === 'nutritionist' ? 'متخصص' : 'مشتری'} · {CATEGORY_LABELS[t.category] ?? t.category} · {PRIORITY_LABELS[t.priority] ?? t.priority}</div>
                <div className="tiny faint">{formatDateTime(t.updatedAt)} · {t.messageCount} پیام</div>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="card stack" aria-labelledby="sup-detail">
        <h2 id="sup-detail" style={{ fontSize: 'var(--text-md)' }}>جزئیات</h2>
        {!openId ? <p className="small muted">یک تیکت را انتخاب کنید.</p> : !detail.data ? <Skeleton height={160} radius={14} /> : (
          <div className="stack-sm">
            <div><strong>{detail.data.ticket.subject}</strong><div className="tiny muted">{detail.data.ticket.userName} · {detail.data.ticket.userPhone ?? ''}</div></div>
            <div className="row">
              <select className="select" style={{ maxWidth: 140 }} value={detail.data.ticket.status} onChange={(e) => setTicket('status', e.target.value)}>
                <option value="open">باز</option><option value="answered">پاسخ‌داده</option><option value="closed">بسته</option>
              </select>
              <select className="select" style={{ maxWidth: 140 }} value={detail.data.ticket.priority} onChange={(e) => setTicket('priority', e.target.value)}>
                <option value="low">کم</option><option value="normal">عادی</option><option value="high">زیاد</option><option value="urgent">فوری</option>
              </select>
            </div>
            <div className="stack-xs" style={{ maxHeight: 300, overflow: 'auto' }}>
              {detail.data.messages.map((m) => (
                <div key={m.id} className={m.senderType === 'staff' ? 'card card-hero' : 'card'} style={{ padding: 10 }}>
                  <div className="tiny muted">{m.senderType === 'staff' ? 'پشتیبانی' : 'کاربر'} · {formatDateTime(m.createdAt)}</div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{m.message}</div>
                </div>
              ))}
            </div>
            <form onSubmit={send} className="stack-sm">
              <textarea className="input" rows={3} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="پاسخ…" maxLength={4000} />
              <button className="btn" type="submit" disabled={busy || !reply.trim()}>ارسال پاسخ</button>
            </form>
            <Notice>پاسخ کارشناس تیکت را «پاسخ‌داده» می‌کند؛ کاربر می‌تواند ادامه دهد.</Notice>
          </div>
        )}
      </section>
    </div>
  );
}

