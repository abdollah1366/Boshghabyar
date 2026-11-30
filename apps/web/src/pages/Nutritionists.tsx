import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { IRAN_PROVINCES, citiesOfProvince } from '@boshghabyar/core';

import { Icon } from '../components/Icon';
import { StarInput, StarRating } from '../components/Stars';
import { Notice, PageSkeleton } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { API_BASE, api, errorMessage, query } from '../lib/api';
import { formatNumber } from '../lib/format';
import { useDocumentTitle } from '../lib/hooks';

interface Nutritionist {
  id: string;
  name: string;
  bio: string;
  specialties: string;
  province: string;
  city: string;
  priceIRR: number;
  avatarEmoji: string;
  avatarUrl: string | null;
  contactPhone: string | null;
  verified: boolean;
  avgRating: number;
  ratingCount: number;
}

export function Nutritionists() {
  useDocumentTitle('متخصصان تغذیه');
  const { user } = useAuth();
  const toast = useToast();
  const [list, setList] = useState<Nutritionist[] | null>(null);
  const [error, setError] = useState('');
  const [province, setProvince] = useState(user?.province ?? '');
  const [city, setCity] = useState(user?.city ?? '');
  const [connectedId, setConnectedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState('');
  const [myRatings, setMyRatings] = useState<Record<string, number>>({});

  const load = useCallback((p: string, c: string) => {
    setError('');
    api<{ nutritionists: Nutritionist[] }>(`/api/nutritionists${query({ province: p, city: c })}`)
      .then((r) => setList(r.nutritionists))
      .catch((e) => setError(errorMessage(e)));
  }, []);

  useEffect(() => { load(province, city); }, [province, city, load]);

  useEffect(() => {
    if (!user) return;
    api<{ connected: boolean; nutritionist: { id: string } | null }>('/api/nutritionist/me/status')
      .then((r) => setConnectedId(r.connected ? r.nutritionist?.id ?? null : null))
      .catch(() => undefined);
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async (id: string) => {
    setBusyId(id);
    try {
      await api(`/api/nutritionists/${id}/connect`, { method: 'POST', json: {} });
      setConnectedId(id);
      toast.success('به متخصص وصل شدید؛ برای متخصص اعلان رفت و حالا می‌توانید با او گفت‌وگو کنید');
      const r = await api<{ myRating: number | null }>(`/api/nutritionists/${id}/my-rating`);
      if (r.myRating) setMyRatings((m) => ({ ...m, [id]: r.myRating! }));
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusyId(''); }
  };

  const disconnect = async () => {
    setBusyId('disconnect');
    try { await api('/api/nutritionist/me/disconnect', { method: 'POST', json: {} }); setConnectedId(null); toast.success('اتصال قطع شد'); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusyId(''); }
  };

  const rate = async (id: string, stars: number) => {
    setBusyId(id);
    try {
      const r = await api<{ avgRating: number; ratingCount: number }>(`/api/nutritionists/${id}/rate`, { method: 'POST', json: { stars } });
      setMyRatings((m) => ({ ...m, [id]: stars }));
      setList((l) => l?.map((n) => (n.id === id ? { ...n, avgRating: r.avgRating, ratingCount: r.ratingCount } : n)) ?? null);
      toast.success(`نمرهٔ ${formatNumber(stars)} ستاره ثبت شد`);
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusyId(''); }
  };

  return (
    <div className="page">
      <header className="stack-sm">
        <h1>متخصصان تغذیه 👩‍⚕️</h1>
        <p className="muted">استان و شهرتان را انتخاب کنید و با یک دکمه به متخصص شهر خودتان وصل شوید؛ بعد می‌توانید با ستاره نمره بدهید.</p>
      </header>

      <div className="card row" style={{ alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
        <div className="field grow" style={{ minWidth: 160 }}>
          <label htmlFor="nut-province">استان</label>
          <select id="nut-province" className="select" value={province} onChange={(e) => { setProvince(e.target.value); setCity(''); }}>
            <option value="">همهٔ استان‌ها</option>
            {IRAN_PROVINCES.map((p) => <option key={p.nameFa} value={p.nameFa}>{p.nameFa}</option>)}
          </select>
        </div>
        <div className="field grow" style={{ minWidth: 160 }}>
          <label htmlFor="nut-city">شهر</label>
          <select id="nut-city" className="select" value={city} onChange={(e) => setCity(e.target.value)} disabled={!province}>
            <option value="">همهٔ شهرها</option>
            {citiesOfProvince(province).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        {user?.province && (province !== user.province || city !== (user.city ?? '')) && (
          <button className="btn btn-secondary" type="button" onClick={() => { setProvince(user.province ?? ''); setCity(user.city ?? ''); }}>
            متخصصان شهر من
          </button>
        )}
      </div>

      {error && <p className="error">{error}</p>}
      {!list && !error && <PageSkeleton />}

      <div className="grid grid-3">
        {list?.map((n) => {
          const connected = connectedId === n.id;
          return (
            <div className={`card ${connected ? 'card-hero' : ''}`} key={n.id}>
              <div className="row" style={{ alignItems: 'center', gap: 12 }}>
                {n.avatarUrl ? (
                  <img src={`${API_BASE}${n.avatarUrl}`} alt={n.name} width={64} height={64} style={{ borderRadius: '50%', objectFit: 'cover', width: 64, height: 64 }} />
                ) : (
                  <span style={{ fontSize: 40 }}>{n.avatarEmoji}</span>
                )}
                <div>
                  <strong>{n.name}</strong>
                  {n.verified && <span className="badge badge-success" style={{ marginInlineStart: 6 }}>تأییدشده</span>}
                  <div className="tiny muted">{[n.province, n.city].filter(Boolean).join(' · ') || '—'}</div>
                  <StarRating value={n.avgRating} count={n.ratingCount} />
                </div>
              </div>
              <p className="small muted">{n.bio}</p>
              <p className="tiny"><strong>تخصص:</strong> {n.specialties}</p>
              {n.priceIRR > 0 && <p className="small">هزینهٔ مشاوره: {formatNumber(n.priceIRR)} تومان</p>}
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {n.contactPhone && <a className="btn btn-secondary btn-sm" href={`tel:${n.contactPhone}`}><Icon name="phone" size={16} /> تماس</a>}
                {!user ? (
                  <Link className="btn btn-sm" to="/login" state={{ from: '/nutritionists' }}>ورود برای اتصال</Link>
                ) : connected ? (
                  <>
                    <span className="badge badge-success">متخصص شما</span>
                    <Link className="btn btn-sm" to={`/messages?with=${n.id}`}>پیام</Link>
                    <button className="btn btn-ghost btn-sm" type="button" disabled={busyId === 'disconnect'} onClick={disconnect}>قطع اتصال</button>
                  </>
                ) : (
                  <button className="btn btn-sm" type="button" disabled={busyId === n.id} onClick={() => connect(n.id)}>
                    {busyId === n.id ? '…' : 'اتصال به متخصص'}
                  </button>
                )}
              </div>
              {user && connected && (
                <div className="stack-xs" style={{ marginTop: 8 }}>
                  <span className="tiny muted">نمرهٔ شما به این متخصص:</span>
                  <StarInput value={myRatings[n.id] ?? 0} busy={busyId === n.id} onRate={(s) => rate(n.id, s)} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {list && list.length === 0 && (
        <Notice>در این استان/شهر هنوز متخصصی ثبت نشده است. فیلتر را به «همه» تغییر دهید.</Notice>
      )}

      <div className="card" style={{ marginTop: 16, textAlign: 'center' }}>
        <p className="muted small">متخصص تغذیه هستید؟</p>
        <a className="btn" href="/nutritionist-register">ثبت‌نام متخصص و نمایش به مراجعان</a>
      </div>
    </div>
  );
}
