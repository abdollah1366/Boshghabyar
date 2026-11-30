import { useState } from 'react';
import type { FormEvent } from 'react';
import { ACTIVITY_LABELS_FA, INTAKE_GOAL_LABELS_FA } from '@boshghabyar/core';
import type { ActivityLevel, IntakeGoal, IntakeRecommendation, Sex } from '@boshghabyar/core';

import { Notice, PageHead } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { formatNumber } from '../lib/format';
import { useDocumentTitle } from '../lib/hooks';
import type { AppUser } from '../lib/types';

export function IntakeSetup() {
  useDocumentTitle('پروفایل و انرژی پیشنهادی');
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [sex, setSex] = useState<Sex>((user?.sex as Sex) || 'male');
  const [age, setAge] = useState(String(user?.age ?? 30));
  const [heightCm, setHeightCm] = useState(String(user?.heightCm ?? 175));
  const [weightKg, setWeightKg] = useState(String(user?.weightKg ?? 75));
  const [activity, setActivity] = useState<ActivityLevel>((user?.activityLevel as ActivityLevel) || 'sedentary');
  const [goal, setGoal] = useState<IntakeGoal>((user?.goal.goalType as IntakeGoal) || 'balance');
  const [glucose, setGlucose] = useState('');
  const [hba1c, setHba1c] = useState('');
  const [rec, setRec] = useState<IntakeRecommendation | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ recommendation: IntakeRecommendation; user: AppUser | null }>('/api/me/recommended-profile', {
        method: 'POST',
        json: {
          sex, age: Number(age), heightCm: Number(heightCm), weightKg: Number(weightKg), activity, goal,
          fastingGlucose: glucose ? Number(glucose) : undefined,
          hba1c: hba1c ? Number(hba1c) : undefined,
          apply: true,
        },
      });
      setRec(r.recommendation);
      if (r.user) setUser(r.user);
      toast.success('پروفایل و هدف انرژی شما ذخیره شد');
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <div className="page" style={{ maxWidth: 720 }}>
      <PageHead title="پروفایل پیش‌فرض مراجع" subtitle="با قد، وزن، سن و قند خون، انرژی مناسب هدف‌تان را محاسبه می‌کنیم" />

      <form className="card stack" onSubmit={submit}>
        <div className="row">
          <div className="field grow">
            <label htmlFor="in-sex">جنسیت</label>
            <select id="in-sex" className="select" value={sex} onChange={(e) => setSex(e.target.value as Sex)}>
              <option value="male">مرد</option><option value="female">زن</option>
            </select>
          </div>
          <div className="field grow"><label htmlFor="in-age">سن</label><input id="in-age" className="input" type="number" value={age} onChange={(e) => setAge(e.target.value)} min={10} max={100} required /></div>
        </div>
        <div className="row">
          <div className="field grow"><label htmlFor="in-height">قد (سانتی‌متر)</label><input id="in-height" className="input" type="number" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} min={100} max={230} required /></div>
          <div className="field grow"><label htmlFor="in-weight">وزن (کیلوگرم)</label><input id="in-weight" className="input" type="number" step="0.1" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} min={25} max={300} required /></div>
        </div>
        <div className="field">
          <label htmlFor="in-activity">میزان فعالیت</label>
          <select id="in-activity" className="select" value={activity} onChange={(e) => setActivity(e.target.value as ActivityLevel)}>
            {(Object.keys(ACTIVITY_LABELS_FA) as ActivityLevel[]).map((a) => <option key={a} value={a}>{ACTIVITY_LABELS_FA[a]}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="in-goal">هدف</label>
          <select id="in-goal" className="select" value={goal} onChange={(e) => setGoal(e.target.value as IntakeGoal)}>
            {(Object.keys(INTAKE_GOAL_LABELS_FA) as IntakeGoal[]).map((g) => <option key={g} value={g}>{INTAKE_GOAL_LABELS_FA[g]}</option>)}
          </select>
        </div>
        <div className="row">
          <div className="field grow"><label htmlFor="in-glucose">قند خون ناشتا (mg/dL، اختیاری)</label><input id="in-glucose" className="input" type="number" value={glucose} onChange={(e) => setGlucose(e.target.value)} placeholder="مثلاً ۹۵" /></div>
          <div className="field grow"><label htmlFor="in-hba1c">HbA1c (٪، اختیاری)</label><input id="in-hba1c" className="input" type="number" step="0.1" value={hba1c} onChange={(e) => setHba1c(e.target.value)} placeholder="مثلاً ۵٫۶" /></div>
        </div>
        <button className="btn btn-lg" type="submit" disabled={busy}>{busy ? 'در حال محاسبه…' : 'محاسبه و ذخیرهٔ پروفایل'}</button>
      </form>

      {rec && (
        <section className="card stack" aria-label="نتیجه">
          <h2 style={{ fontSize: 'var(--text-md)' }}>نتیجه</h2>
          <div className="grid grid-4">
            <div className="card"><strong>BMI</strong><div>{formatNumber(rec.bmi)}</div><span className="tiny muted">{rec.bmiCategoryFa}</span></div>
            <div className="card"><strong>BMR</strong><div>{formatNumber(rec.bmr)}</div><span className="tiny muted">کیلوکالری</span></div>
            <div className="card"><strong>TDEE</strong><div>{formatNumber(rec.tdee)}</div><span className="tiny muted">کیلوکالری</span></div>
            <div className="card"><strong>هدف انرژی</strong><div>{formatNumber(rec.calorieTarget)}</div><span className="tiny muted">کیلوکالری/روز</span></div>
          </div>
          <dl className="kv">
            <dt>پروتئین</dt><dd>{formatNumber(rec.proteinTarget)} گرم</dd>
            <dt>کربوهیدرات</dt><dd>{formatNumber(rec.carbsTarget)} گرم</dd>
            <dt>چربی</dt><dd>{formatNumber(rec.fatTarget)} گرم</dd>
            <dt>فیبر</dt><dd>{formatNumber(rec.fiberTarget)} گرم</dd>
            <dt>هدف</dt><dd>{INTAKE_GOAL_LABELS_FA[rec.goalType]}</dd>
          </dl>
          {rec.notesFa.map((n, i) => <Notice key={i}>{n}</Notice>)}
        </section>
      )}
    </div>
  );
}
