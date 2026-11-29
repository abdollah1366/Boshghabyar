import { useState } from 'react';
import type { FormEvent } from 'react';

import { EmptyState, ErrorState, Skeleton } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { useApi } from '../lib/hooks';

interface Post { id: string; slug: string; title: string; excerpt: string; bodyMd: string; coverEmoji: string; author: string; publishedAt: string }

const EMPTY = { title: '', excerpt: '', bodyMd: '', coverEmoji: '📝', author: 'بشقاب‌یار' };

export function AdminBlog() {
  const toast = useToast();
  const posts = useApi<{ posts: Post[] }>('/api/blog');
  const [form, setForm] = useState({ ...EMPTY });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reset = () => { setForm({ ...EMPTY }); setEditingId(null); };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (form.title.trim().length < 3 || form.bodyMd.trim().length < 10) { toast.error('عنوان و متن را کامل کنید'); return; }
    setBusy(true);
    try {
      const json = { title: form.title.trim(), excerpt: form.excerpt.trim(), bodyMd: form.bodyMd, coverEmoji: form.coverEmoji || '📝', author: form.author.trim() || 'بشقاب‌یار' };
      if (editingId) await api(`/api/admin/blog/${editingId}`, { method: 'PUT', json });
      else await api('/api/admin/blog', { method: 'POST', json });
      toast.success(editingId ? 'مطلب ویرایش شد' : 'مطلب ساخته شد'); reset(); posts.reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  const edit = (p: Post) => { setEditingId(p.id); setForm({ title: p.title, excerpt: p.excerpt, bodyMd: p.bodyMd, coverEmoji: p.coverEmoji, author: p.author }); };

  const remove = async (id: string) => {
    if (!window.confirm('این مطلب حذف شود؟')) return;
    try { await api(`/api/admin/blog/${id}`, { method: 'DELETE' }); toast.success('حذف شد'); posts.reload(); }
    catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <div className="grid grid-2" style={{ alignItems: 'start' }}>
      <section className="card stack" aria-label="مطالب">
        <h2 style={{ fontSize: 'var(--text-md)' }}>مطالب وبلاگ</h2>
        {posts.error && !posts.data ? <ErrorState message={posts.error} onRetry={posts.reload} /> : !posts.data ? <Skeleton height={120} radius={14} /> : posts.data.posts.length === 0 ? <EmptyState icon="image" text="مطلبی نیست." /> : (
          <div className="stack-xs" style={{ maxHeight: 480, overflow: 'auto' }}>
            {posts.data.posts.map((p) => (
              <div key={p.id} className="row between" style={{ padding: 8 }}>
                <span>{p.coverEmoji} {p.title}</span>
                <div className="row" style={{ gap: 6 }}>
                  <button className="btn btn-secondary btn-sm" onClick={() => edit(p)}>ویرایش</button>
                  <button className="btn btn-danger btn-sm" onClick={() => remove(p.id)}>حذف</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <form className="card stack" onSubmit={save} aria-label={editingId ? 'ویرایش مطلب' : 'مطلب جدید'}>
        <h2 style={{ fontSize: 'var(--text-md)' }}>{editingId ? 'ویرایش مطلب' : 'مطلب جدید'}</h2>
        <div className="field"><label>عنوان</label><input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></div>
        <div className="field"><label>خلاصه</label><input className="input" value={form.excerpt} onChange={(e) => setForm({ ...form, excerpt: e.target.value })} /></div>
        <div className="field"><label>متن (Markdown)</label><textarea className="input" rows={8} value={form.bodyMd} onChange={(e) => setForm({ ...form, bodyMd: e.target.value })} required /></div>
        <div className="row">
          <div className="field" style={{ width: 100 }}><label>ایموجی</label><input className="input" value={form.coverEmoji} onChange={(e) => setForm({ ...form, coverEmoji: e.target.value })} /></div>
          <div className="field grow"><label>نویسنده</label><input className="input" value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} /></div>
        </div>
        <div className="row"><button className="btn" type="submit" disabled={busy}>ذخیره</button><button className="btn btn-secondary" type="button" onClick={reset}>پاک کردن</button></div>
      </form>
    </div>
  );
}
