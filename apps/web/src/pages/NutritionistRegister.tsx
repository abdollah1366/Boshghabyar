import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';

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
  const [city, setCity] = useState('');
  const [priceIRR, setPriceIRR] = useState('0');
  const [contactPhone, setContactPhone] = useState(user?.phone ?? '');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [yearsExperience, setYearsExperience] = useState('0');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const isNutritionist = user?.role === 'nutritionist' || user?.role === 'admin';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ messageFa: string; pending: boolean }>('/api/nutritionist/apply', {
        method: 'POST',
        json: {
          bio: bio.trim() || undefined,
          specialties: specialties.trim() || undefined,
          city: city.trim() || undefined,
          priceIRR: Number(priceIRR) || 0,
          contactPhone: contactPhone.trim() || undefined,
          licenseNumber: licenseNumber.trim() || undefined,
          yearsExperience: Number(yearsExperience) || 0,
        },
      });
      setDone(r.messageFa);
      toast.success(r.messageFa);
      if (isNutritionist) await refresh?.();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <div className="page" style={{ maxWidth: 640 }}>
      <PageHead title="ثبت‌نام متخصص تغذیه" subtitle="برای مراجعان قابل رویت شوید" />

      {done && <Notice tone="success">{done}</Notice>}
      <Notice>
        با همین حساب (شمارهٔ موبایل + کد ورود) فرم را پر کنید. پس از بررسی و تأیید «مدیر متخصصان»، نقش <strong>متخصص تغذیه</strong> به شما داده می‌شود،
        پروفایل‌تان در <Link to="/nutritionists">صفحهٔ عمومی متخصصان</Link> دیده می‌شود، <Link to="/nutritionist">پنل مراجعان</Link> فعال می‌شود،
        و مراجعان می‌توانند با کد معرف شما به شما وصل شوند و گزارش‌هایشان را با اجازه به شما بدهند.
      </Notice>

      <form className="card stack" onSubmit={submit}>
        <div className="field"><label>بیوگرافی / معرفی کوتاه</label><textarea className="input" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={1000} /></div>
        <div className="field"><label>تخصص‌ها</label><input className="input" value={specialties} onChange={(e) => setSpecialties(e.target.value)} placeholder="مثلاً کاهش وزن، دیابت، ورزشی" maxLength={400} /></div>
        <div className="row">
          <div className="field grow"><label>شهر</label><input className="input" value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} /></div>
          <div className="field grow"><label>هزینهٔ مشاوره (تومان)</label><input className="input" type="number" value={priceIRR} onChange={(e) => setPriceIRR(e.target.value)} min={0} /></div>
        </div>
        <div className="row">
          <div className="field grow"><label>تلفن تماس</label><input className="input" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} maxLength={20} /></div>
          <div className="field grow"><label>شمارهٔ نظام پزشکی / پروانه</label><input className="input" value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} maxLength={60} /></div>
          <div className="field" style={{ width: 120 }}><label>سابقه (سال)</label><input className="input" type="number" value={yearsExperience} onChange={(e) => setYearsExperience(e.target.value)} min={0} max={70} /></div>
        </div>
        <button className="btn btn-lg" type="submit" disabled={busy}>{busy ? 'در حال ارسال…' : isNutritionist ? 'به‌روزرسانی پروفایل' : 'ارسال درخواست'}</button>
      </form>
    </div>
  );
}
