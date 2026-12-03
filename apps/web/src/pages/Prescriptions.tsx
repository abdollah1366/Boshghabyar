import { useEffect, useState } from 'react';

import { Notice, PageHead } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { formatNumber } from '../lib/format';
import { useDocumentTitle } from '../lib/hooks';

interface Prescription {
  id: string; nutritionistId: string; status: string;
  calorieTarget: number | null; proteinTarget: number | null; carbsTarget: number | null; fatTarget: number | null; fiberTarget: number | null;
  dailyBudgetIRR: number | null; goalType: string | null; note: string; durationDays: number | null; createdAt: string; respondedAt: string | null;
}

export function Prescriptions() {
  useDocumentTitle('هدف‌های متخصص');
  const { setUser } = useAuth();
  const toast = useToast();
  const [list, setList] = useState<Prescription[] | null>(null);
  const [busy, setBusy] = useState('');

  const load = () => { api<{ prescriptions: Prescription[] }>('/api/me/prescriptions').then((r) => setList(r.prescriptions)).catch(() => setList([])); };
  useEffect(load, []);

  const accept = async (id: string) => {
    setBusy(id);
    try { const r = await api<{ user: import('../lib/types').AppUser }>(`/api/me/prescriptions/${id}/accept`, { method: 'POST', json: {} }); setUser(r.user); toast.success('هدف پزشک با تأیید شما اعمال شد'); load(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(''); }
  };
  const reject = async (id: string) => {
    setBusy(id);
    try { await api(`/api/me/prescriptions/${id}/reject`, { method: 'POST', json: {} }); toast.success('رد شد'); load(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(''); }
  };

  return (
    <div className="page" style={{ maxWidth: 640 }}>
      <PageHead title="هدف‌های ارسالی متخصص" subtitle="هدف انرژی/بودجه‌ای که متخصص فرستاده؛ با تأیید خودتان در برنامه و اهداف اعمال می‌شود" />
      {!list ? <p className="muted">در حال بارگذاری…</p> : list.length === 0 ? <Notice>هنوز چیزی فرستاده نشده است.</Notice> : list.map((p) => (
        <div className="card stack-sm" key={p.id}>
          <div className="row between"><strong>{p.status === 'accepted' ? 'پذیرفته‌شده' : p.status === 'rejected' ? 'ردشده' : 'در انتظار تأیید شما'}</strong><span className="tiny muted">{new Date(p.createdAt).toLocaleDateString('fa-IR')}</span></div>
          <dl className="kv">
            {p.calorieTarget && <><dt>کالری روزانه</dt><dd>{formatNumber(p.calorieTarget)}</dd></>}
            {p.proteinTarget && <><dt>پروتئین</dt><dd>{formatNumber(p.proteinTarget)} گرم</dd></>}
            {p.carbsTarget && <><dt>کربوهیدرات</dt><dd>{formatNumber(p.carbsTarget)} گرم</dd></>}
            {p.fatTarget && <><dt>چربی</dt><dd>{formatNumber(p.fatTarget)} گرم</dd></>}
            {p.fiberTarget && <><dt>فیبر</dt><dd>{formatNumber(p.fiberTarget)} گرم</dd></>}
            {p.dailyBudgetIRR && <><dt>بودجهٔ روزانه</dt><dd>{formatNumber(p.dailyBudgetIRR)} تومان</dd></>}
            {p.goalType && <><dt>هدف</dt><dd>{p.goalType}</dd></>}
            {p.durationDays && <><dt>مدت</dt><dd>{formatNumber(p.durationDays)} روز</dd></>}
          </dl>
          {p.note && <p className="small muted">{p.note}</p>}
          {p.status === 'pending' && (
            <div className="row"><button className="btn" disabled={busy === p.id} onClick={() => accept(p.id)}>تأیید و اعمال خودکار</button><button className="btn btn-secondary" disabled={busy === p.id} onClick={() => reject(p.id)}>رد</button></div>
          )}
        </div>
      ))}
    </div>
  );
}
