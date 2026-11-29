import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { IRAN_PROVINCES, citiesOfProvince } from '@boshghabyar/core';

import { Notice, PageHead } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { useDocumentTitle } from '../lib/hooks';

export function NutritionistRegister() {
  useDocumentTitle('ثبت‌نام متخصص تغذیه');
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [bio, setBio] = useState('');
  const [specialties, setSpecialties] = useState('');
  const [province, setProvince] = useState(user?.province ?? '');
  const [city, setCity] = useState(user?.city ?? '');
  const [priceIRR, setPriceIRR] = useState('0');
  const [contactPhone, setContactPhone] = useState(user?.phone ?? '');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [yearsExperience, setYearsExperience] = useState('0');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const isNutritionist = user?.role === 'nutritionist' || user?.role === 'admin';

  useEffect(() => {
    if (!avatarFile) { setPreview(''); return; }
    const url = URL.createObjectURL(avatarFile);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [avatarFile]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (province && !city) { toast.error('لطفاً شهر را هم انتخاب کنید'); return; }
    setBusy(true);
    try {
      const r = await api<{ messageFa: string; pending: boolean }>('/api/nutritionist/apply', {
        method: 'POST',
        json: {
          bio: bio.trim() || undefined,
          specialties: specialties.trim() || undefined,
          province: province || undefined,
          city: city || undefined,
          priceIRR: Number(priceIRR) || 0,
          contactPhone: contactPhone.trim() || undefined,
          licenseNumber: licenseNumber.trim() || undefined,
          yearsExperience: Number(yearsExperience) || 0,
        },
      });
      if (avatarFile) {
        await api('/api/nutritionist/me/avatar', { method: 'POST', blob: avatarFile });
      }
      setDone(r.messageFa);
      toast.success(r.messageFa);
      if (isNutritionist) await refresh();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <div className="page" style={{ maxWidth: 640 }}>
      <PageHead title="ثبت‌نام متخصص تغذیه" subtitle="عکس، استان و شهر خود را ثبت کنید تا مراجعان همان شهر به شما وصل شوند" />

      {done && <Notice tone="success">{done}</Notice>}
      <Notice>
        با همین حساب (شمارهٔ موبایل + کد ورود) فرم را پر کنید. پس از تأیید «مدیر متخصصان»، نقش <strong>متخصص تغذیه</strong> به شما داده می‌شود،
        پروفایل‌تان با عکس و نمرهٔ ستاره‌ای در <Link to="/nutritionists">صفحهٔ عمومی متخصصان</Link> دیده می‌شود و مراجعان شهر شما می‌توانند با یک دکمه به شما وصل شوند.
      </Notice>

      <form className="card stack" onSubmit={submit}>
        <div className="row" style={{ alignItems: 'center', gap: 16 }}>
          {preview ? (
            <img src={preview} alt="پیش‌نمایش عکس" width={88} height={88} style={{ borderRadius: '50%', objectFit: 'cover', width: 88, height: 88 }} />
          ) : (
            <span style={{ fontSize: 56 }}>👩‍⚕️</span>
          )}
          <div className="field grow">
            <label htmlFor="nr-avatar">عکس متخصص (JPEG/PNG/WebP تا ۲ مگابایت)</label>
            <input
              id="nr-avatar"
              className="input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                if (f && f.size > 2 * 1024 * 1024) { toast.error('حجم عکس باید کمتر از ۲ مگابایت باشد'); e.target.value = ''; return; }
                setAvatarFile(f);
              }}
            />
          </div>
        </div>

        <div className="field"><label>بیوگرافی / معرفی کوتاه</label><textarea className="input" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={1000} /></div>
        <div className="field"><label>تخصص‌ها</label><input className="input" value={specialties} onChange={(e) => setSpecialties(e.target.value)} placeholder="مثلاً کاهش وزن، دیابت، ورزشی" maxLength={400} /></div>
        <div className="row">
          <div className="field grow">
            <label htmlFor="nr-province">استان</label>
            <select id="nr-province" className="select" value={province} onChange={(e) => { setProvince(e.target.value); setCity(''); }}>
              <option value="">انتخاب استان</option>
              {IRAN_PROVINCES.map((p) => <option key={p.nameFa} value={p.nameFa}>{p.nameFa}</option>)}
            </select>
          </div>
          <div className="field grow">
            <label htmlFor="nr-city">شهر</label>
            <select id="nr-city" className="select" value={city} onChange={(e) => setCity(e.target.value)} disabled={!province}>
              <option value="">انتخاب شهر</option>
              {citiesOfProvince(province).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>
        <div className="row">
          <div className="field grow"><label>هزینهٔ مشاوره (تومان)</label><input className="input" type="number" value={priceIRR} onChange={(e) => setPriceIRR(e.target.value)} min={0} /></div>
          <div className="field grow"><label>تلفن تماس</label><input className="input" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} maxLength={20} /></div>
        </div>
        <div className="row">
          <div className="field grow"><label>شمارهٔ نظام پزشکی / پروانه</label><input className="input" value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} maxLength={60} /></div>
          <div className="field" style={{ width: 120 }}><label>سابقه (سال)</label><input className="input" type="number" value={yearsExperience} onChange={(e) => setYearsExperience(e.target.value)} min={0} max={70} /></div>
        </div>
        <button className="btn btn-lg" type="submit" disabled={busy}>{busy ? 'در حال ارسال…' : isNutritionist ? 'به‌روزرسانی پروفایل' : 'ارسال درخواست'}</button>
      </form>
    </div>
  );
}
