import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';

import { EmptyState, Notice, PageHead, Skeleton } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { useApi, useDocumentTitle } from '../lib/hooks';

interface Thread { userId: string; name: string; role: string; lastBody: string | null; lastAt: string | null; unread: number }
interface Msg { id: string; senderId: string; recipientId: string; body: string; read: boolean; createdAt: string }
interface Notification { id: string; type: string; title: string; body: string; read: boolean; createdAt: string; data: { withUserId?: string; clientId?: string; nutritionistId?: string } }

export function Messages() {
  useDocumentTitle('پیام‌ها');
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const withId = params.get('with') ?? '';
  const threads = useApi<{ threads: Thread[]; unreadDm: number }>('/api/messages/threads');
  const notifications = useApi<{ unread: number; notifications: Notification[] }>('/api/notifications');
  const conversation = useApi<{ other: { id: string; name: string; role: string }; messages: Msg[] }>(withId ? `/api/messages/with/${withId}` : null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (withId) {
      // اعلان‌ها را خوانده علامت بزن و گفت‌وگو را زنده نگه دار
      void api('/api/notifications/read', { method: 'POST', json: {} }).then(() => notifications.reload()).catch(() => undefined);
      const t = setInterval(() => { conversation.reload(); threads.reload(); }, 10_000);
      return () => clearInterval(t);
    }
    return undefined;
  }, [withId]); // eslint-disable-line react-hooks/exhaustive-deps

  const openThread = (id: string) => { setParams({ with: id }); setBody(''); };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!withId || !body.trim()) return;
    setBusy(true);
    try {
      await api(`/api/messages/with/${withId}`, { method: 'POST', json: { body: body.trim() } });
      setBody('');
      conversation.reload();
      threads.reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <div className="page">
      <PageHead title="پیام‌ها" subtitle="گفت‌وگوی مستقیم متخصص و مراجع + اعلان‌ها" />

      <div className="grid grid-2" style={{ alignItems: 'start' }}>
        <div className="stack">
          <section className="card stack-sm" aria-label="گفت‌وگوها">
            <h2 style={{ fontSize: 'var(--text-md)' }}>گفت‌وگوها</h2>
            {!threads.data ? <Skeleton height={100} radius={12} /> : threads.data.threads.length === 0 ? (
              <EmptyState icon="user" text="هنوز گفت‌وگویی ندارید. از صفحهٔ متخصصان به یک متخصص وصل شوید." />
            ) : threads.data.threads.map((t) => (
              <button key={t.userId} className={`card ${withId === t.userId ? 'card-hero' : ''}`} style={{ textAlign: 'start', width: '100%', padding: 12 }} onClick={() => openThread(t.userId)}>
                <div className="row between">
                  <strong>{t.name}</strong>
                  <span className="badge">{t.role === 'nutritionist' ? 'متخصص' : t.role === 'admin' ? 'مدیر' : 'مراجع'}</span>
                </div>
                <div className="tiny muted truncate">{t.lastBody ?? 'گفت‌وگو را شروع کنید…'}</div>
                <div className="row between tiny faint">
                  <span>{t.lastAt ? formatDateTime(t.lastAt) : ''}</span>
                  {t.unread > 0 && <span className="badge badge-info">{t.unread} جدید</span>}
                </div>
              </button>
            ))}
          </section>

          <section className="card stack-sm" aria-label="اعلان‌ها">
            <div className="row between">
              <h2 style={{ fontSize: 'var(--text-md)' }}>اعلان‌ها</h2>
              {notifications.data && notifications.data.unread > 0 && <span className="badge badge-info">{notifications.data.unread} جدید</span>}
            </div>
            {!notifications.data ? <Skeleton height={80} radius={12} /> : notifications.data.notifications.length === 0 ? (
              <p className="small muted">اعلانی نیست.</p>
            ) : notifications.data.notifications.slice(0, 12).map((n) => (
              <button
                key={n.id}
                className="row"
                style={{ textAlign: 'start', opacity: n.read ? 0.6 : 1, gap: 8, border: 0, background: 'none', padding: 6 }}
                onClick={() => { const id = n.data.withUserId ?? n.data.clientId ?? n.data.nutritionistId; if (id) openThread(id); }}
              >
                <span style={{ fontSize: 20 }}>{n.type === 'message' ? '💬' : n.type === 'client-connected' ? '🎉' : '🔔'}</span>
                <span className="grow">
                  <strong className="small">{n.title}</strong>
                  <span className="tiny muted" style={{ display: 'block' }}>{n.body}</span>
                  <span className="tiny faint">{formatDateTime(n.createdAt)}</span>
                </span>
              </button>
            ))}
          </section>
        </div>

        <section className="card stack" aria-label="گفت‌وگو">
          {!withId ? <EmptyState icon="share" text="یک گفت‌وگو یا اعلان را انتخاب کنید." /> : !conversation.data ? <Skeleton height={200} radius={12} /> : (
            <>
              <h2 style={{ fontSize: 'var(--text-md)' }}>{conversation.data.other.name}</h2>
              <div className="stack-xs" style={{ maxHeight: 420, overflow: 'auto' }}>
                {conversation.data.messages.length === 0 && <p className="small muted">پیامی نیست؛ اولین پیام را بنویسید.</p>}
                {conversation.data.messages.map((m) => {
                  const mine = m.senderId !== withId;
                  return (
                    <div key={m.id} className={mine ? 'card card-hero' : 'card'} style={{ padding: 10, maxWidth: '85%', marginInlineStart: mine ? 'auto' : 0 }}>
                      <div style={{ whiteSpace: 'pre-wrap' }}>{m.body}</div>
                      <div className="tiny faint">{formatDateTime(m.createdAt)}</div>
                    </div>
                  );
                })}
              </div>
              <form onSubmit={send} className="stack-sm">
                <textarea className="input" rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="پیام…" maxLength={2000} />
                <button className="btn" type="submit" disabled={busy || !body.trim()}>{busy ? 'در حال ارسال…' : 'ارسال پیام'}</button>
              </form>
              <Notice>وقتی پیام بفرستید، برای طرف مقابل اعلان می‌آید (در وب و اپ).</Notice>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
