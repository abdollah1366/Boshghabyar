import { useState } from 'react';
import type { FormEvent } from 'react';
import { IRAN_PROVINCES, citiesOfProvince } from '@boshghabyar/core';

import { EmptyState, ErrorState, Skeleton } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { useApi } from '../lib/hooks';

interface NutritionistRow {
  id: string; name: string; phone: string | null; role: string; status: string; createdAt: string;
  bio: string; specialties: string; province: string; city: string; priceIRR: number; avatarEmoji: string; avatarUrl: string | null; contactPhone: string | null; verified: boolean;
}

export function AdminNutritionists() {
  const toast = useToast();
  const list = useApi<{ nutritionists: NutritionistRow[] }>('/api/admin/nutritionists');
  const [edit, setEdit] = useState<NutritionistRow | null>(null);

  const approve = async (id: string) => {
    try { await api(`/api/admin/nutritionists/${id}/approve`, { method: 'POST', json: {} }); toast.success('متخصص تأیید و قابل رویت شد'); list.reload(); }
    catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <div className="stack">
      <p className="muted small">متخصصان ثبت‌نام‌کرده و درخواست‌دهنده. با «تأیید» نقش متخصص داده می‌شود و پروفایل در صفحهٔ عمومی متخصصان قابل رویت می‌شود.</p>
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : !list.data ? <Skeleton height={160} radius={14} /> : list.data.nutritionists.length === 0 ? (
        <div className="card"><EmptyState icon="doctor" text="متخصصی نیست." /></div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>نام</th><th>تخصص</th><th>شهر</th><th>نقش</th><th>وضعیت</th><th><span className="sr-only">اقدام</span></th></tr></thead>
            <tbody>
              {list.data.nutritionists.map((n) => (
                <tr key={n.id}>
                  <td><strong>{n.name}</strong><div className="tiny muted ltr">{n.phone ?? ''}</div></td>
                  <td>{n.specialties || '—'}</td>
                  <td>{n.city || '—'}</td>
                  <td><span className="badge">{n.role === 'nutritionist' ? 'متخصص' : n.role === 'admin' ? 'مدیر' : 'کاربر'}</span></td>
                  <td>{n.verified ? <span className="badge badge-success">تأییدشده</span> : <span className="badge badge-warn">در انتظار</span>}</td>
                  <td>
                    <div className="row" style={{ gap: 6 }}>
                      {!n.verified && <button className="btn btn-sm" onClick={() => approve(n.id)}>تأیید</button>}
                      <button className="btn btn-secondary btn-sm" onClick={() => setEdit(n)}>ویرایش</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && <NutritionistEditor row={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); list.reload(); }} />}
    </div>
  );
}

function NutritionistEditor({ row, onClose, onSaved }: { row: NutritionistRow; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [bio, setBio] = useState(row.bio);
  const [specialties, setSpecialties] = useState(row.specialties);
  const [province, setProvince] = useState(row.province);
  const [city, setCity] = useState(row.city);
  const [priceIRR, setPriceIRR] = useState(String(row.priceIRR));
  const [contactPhone, setContactPhone] = useState(row.contactPhone ?? '');
  const [avatarEmoji, setAvatarEmoji] = useState(row.avatarEmoji);
  const [verified, setVerified] = useState(row.verified);
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/api/admin/nutritionists/${row.id}`, {
        method: 'PUT',
        json: { bio, specialties, province, city, priceIRR: Number(priceIRR) || 0, contactPhone: contactPhone || undefined, avatarEmoji, verified },
      });
      toast.success('ذخیره شد'); onSaved();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <div className="card stack" style={{ marginTop: 'var(--space-3)' }}>
      <h3>ویرایش متخصص: {row.name}</h3>
      <form className="stack" onSubmit={save}>
        <div className="field"><label>بیوگرافی</label><textarea className="input" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} /></div>
        <div className="row">
          <div className="field grow"><label>تخصص‌ها</label><input className="input" value={specialties} onChange={(e) => setSpecialties(e.target.value)} /></div>
        </div>
        <div className="row">
          <div className="field grow">
            <label>استان</label>
            <select className="select" value={province} onChange={(e) => { setProvince(e.target.value); setCity(''); }}>
              <option value="">—</option>
              {IRAN_PROVINCES.map((p) => <option key={p.nameFa} value={p.nameFa}>{p.nameFa}</option>)}
            </select>
          </div>
          <div className="field grow">
            <label>شهر</label>
            <select className="select" value={city} onChange={(e) => setCity(e.target.value)} disabled={!province}>
              <option value="">—</option>
              {citiesOfProvince(province).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>
        <div className="row">
          <div className="field grow"><label>هزینهٔ مشاوره (تومان)</label><input className="input" type="number" value={priceIRR} onChange={(e) => setPriceIRR(e.target.value)} /></div>
          <div className="field grow"><label>تلفن تماس</label><input className="input" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} /></div>
          <div className="field" style={{ width: 100 }}><label>ایموجی</label><input className="input" value={avatarEmoji} onChange={(e) => setAvatarEmoji(e.target.value)} /></div>
        </div>
        <label className="check"><input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} /><span>تأییدشده و قابل رویت</span></label>
        <div className="row"><button className="btn" type="submit" disabled={busy}>ذخیره</button><button className="btn btn-secondary" type="button" onClick={onClose}>بستن</button></div>
      </form>
    </div>
  );
}
