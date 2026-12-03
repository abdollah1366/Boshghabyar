import { useState } from 'react';
import { IRAN_PROVINCES, citiesOfProvince } from '@boshghabyar/core';

import { BarChart } from '../components/charts';
import { EmptyState, Notice, Skeleton } from '../components/ui';
import { api, query } from '../lib/api';
import { formatIRR, formatNumber } from '../lib/format';
import { useApi } from '../lib/hooks';

interface Food { id: string; nameFa: string; category: string }
interface RegionFood { foodId: string; nameFa: string; count: number; grams: number; users: number; totalPriceIRR: number }
interface SpendRow { region: string; users: number; meals: number; totalPriceIRR: number; avgPricePerUserIRR: number }
interface GroupRow { age_group?: string; k?: string; n: number; grams?: number; users?: number }

function points(rows: Array<{ label: string; value: number; title?: string }>) {
  return rows;
}

function Demographics() {
  const data = useApi<{ total: number; byGender: GroupRow[]; byAgeGroup: GroupRow[]; byProvince: GroupRow[]; byCity: GroupRow[] }>('/api/analytics/demographics');
  if (!data.data) return <Skeleton height={160} radius={14} />;
  const d = data.data;
  return (
    <div className="grid grid-2" style={{ alignItems: 'start' }}>
      <section className="card stack-sm">
        <h2 style={{ fontSize: 'var(--text-md)' }}>کاربران: {formatNumber(d.total)}</h2>
        <BarChart label="جنسیت" data={d.byGender.map((g) => ({ label: g.k === 'male' ? 'مرد' : g.k === 'female' ? 'زن' : 'نامشخص', value: g.n }))} />
        <BarChart label="دسته‌های سنی" data={d.byAgeGroup.map((g) => ({ label: g.k ?? '', value: g.n }))} />
      </section>
      <section className="card stack-sm">
        <h2 style={{ fontSize: 'var(--text-md)' }}>استان و شهر</h2>
        <BarChart label="استان‌ها" data={d.byProvince.slice(0, 10).map((g) => ({ label: g.k ?? '', value: g.n }))} />
        <BarChart label="شهرها" data={d.byCity.slice(0, 10).map((g) => ({ label: g.k ?? '', value: g.n }))} />
      </section>
    </div>
  );
}

function RegionFoods() {
  const [province, setProvince] = useState('');
  const [city, setCity] = useState('');
  const data = useApi<{ foods: RegionFood[]; totalMeals: number }>(`/api/analytics/foods${query({ province, city })}`);
  return (
    <section className="card stack-sm">
      <h2 style={{ fontSize: 'var(--text-md)' }}>پرمصرف‌ترین غذاها در منطقه</h2>
      <div className="row">
        <select className="select" value={province} onChange={(e) => { setProvince(e.target.value); setCity(''); }}>
          <option value="">همهٔ استان‌ها</option>
          {IRAN_PROVINCES.map((p) => <option key={p.nameFa} value={p.nameFa}>{p.nameFa}</option>)}
        </select>
        <select className="select" value={city} onChange={(e) => setCity(e.target.value)} disabled={!province}>
          <option value="">همهٔ شهرها</option>
          {citiesOfProvince(province).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      {!data.data ? <Skeleton height={140} radius={12} /> : data.data.foods.length === 0 ? <EmptyState icon="bowl" text="داده‌ای برای این فیلتر نیست." /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>غذا</th><th className="num-cell">وعده</th><th className="num-cell">گرم</th><th className="num-cell">کاربر</th><th className="num-cell">هزینه</th></tr></thead>
            <tbody>
              {data.data.foods.map((f) => (
                <tr key={f.foodId}><td>{f.nameFa}</td><td className="num-cell">{formatNumber(f.count)}</td><td className="num-cell">{formatNumber(f.grams)}</td><td className="num-cell">{formatNumber(f.users)}</td><td className="num-cell">{formatIRR(f.totalPriceIRR)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Spend() {
  const [groupBy, setGroupBy] = useState<'province' | 'city'>('province');
  const [asc, setAsc] = useState(false);
  const data = useApi<{ regions: SpendRow[] }>(`/api/analytics/spend?groupBy=${groupBy}`);
  const rows = data.data ? [...data.data.regions].sort((a, b) => asc ? a.avgPricePerUserIRR - b.avgPricePerUserIRR : b.avgPricePerUserIRR - a.avgPricePerUserIRR) : [];
  return (
    <section className="card stack-sm">
      <div className="row between">
        <h2 style={{ fontSize: 'var(--text-md)' }}>هزینهٔ غذا بر اساس منطقه</h2>
        <div className="row">
          <select className="select" value={groupBy} onChange={(e) => setGroupBy(e.target.value as 'province' | 'city')}>
            <option value="province">استان</option><option value="city">شهر</option>
          </select>
          <button className="btn btn-secondary btn-sm" onClick={() => setAsc(!asc)}>{asc ? 'بیشترین ↑' : 'کمترین ↓'}</button>
        </div>
      </div>
      {!data.data ? <Skeleton height={140} radius={12} /> : (
        <div className="table-wrap" style={{ maxHeight: 360, overflow: 'auto' }}>
          <table className="table">
            <thead><tr><th>منطقه</th><th className="num-cell">کاربر</th><th className="num-cell">وعده</th><th className="num-cell">جمع هزینه</th><th className="num-cell">میانگین هر کاربر</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.region}><td>{r.region}</td><td className="num-cell">{formatNumber(r.users)}</td><td className="num-cell">{formatNumber(r.meals)}</td><td className="num-cell">{formatIRR(r.totalPriceIRR)}</td><td className="num-cell">{formatIRR(r.avgPricePerUserIRR)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function FoodCompare() {
  const foods = useApi<{ foods: Food[] }>('/api/analytics/foods-list');
  const [foodId, setFoodId] = useState('pofak');
  const byAge = useApi<{ groups: GroupRow[] }>(`/api/analytics/food-by-age?foodId=${foodId}`);
  const health = useApi<{ nameFa: string; consumers: Record<string, number | null>; others: Record<string, number | null> }>(`/api/analytics/food-health?foodId=${foodId}`);
  return (
    <div className="grid grid-2" style={{ alignItems: 'start' }}>
      <section className="card stack-sm">
        <h2 style={{ fontSize: 'var(--text-md)' }}>غذا × دستهٔ سنی</h2>
        <select className="select" value={foodId} onChange={(e) => setFoodId(e.target.value)}>
          {!foods.data && <option>در حال بارگذاری…</option>}
          {foods.data?.foods.map((f) => <option key={f.id} value={f.id}>{f.nameFa}</option>)}
        </select>
        {!byAge.data ? <Skeleton height={120} radius={12} /> : byAge.data.groups.length === 0 ? <EmptyState icon="chart" text="برای این غذا داده‌ای نیست." /> : (
          <BarChart label="مصرف بر اساس دستهٔ سنی (وعده)" data={byAge.data.groups.map((g) => ({ label: g.age_group ?? '', value: g.n }))} />
        )}
      </section>
      <section className="card stack-sm">
        <h2 style={{ fontSize: 'var(--text-md)' }}>غذا × سلامتی ({health.data?.nameFa ?? ''})</h2>
        {!health.data ? <Skeleton height={120} radius={12} /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>شاخص</th><th className="num-cell">مصرف‌کنندگان</th><th className="num-cell">بقیه</th></tr></thead>
              <tbody>
                {[['users', 'تعداد کاربر'], ['bmi', 'BMI'], ['weight', 'وزن (kg)'], ['blood_sugar', 'قند خون'], ['systolic_bp', 'فشار سیستولیک'], ['diastolic_bp', 'فشار دیاستولیک'], ['hba1c', 'HbA1c']].map(([key, label]) => (
                  <tr key={key}>
                    <td>{label}</td>
                    <td className="num-cell">{health.data!.consumers.suppressed ? 'گروه کوچک' : formatNumber(health.data!.consumers[key] ?? 0)}</td>
                    <td className="num-cell">{health.data!.others.suppressed ? 'گروه کوچک' : formatNumber(health.data!.others[key] ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Notice>داده‌ها تجمیعی‌اند و گروه‌های کمتر از ۳ نفر نمایش داده نمی‌شوند.</Notice>
      </section>
    </div>
  );
}

export function AdminAnalytics() {
  return (
    <div className="stack-lg">
      <Demographics />
      <RegionFoods />
      <Spend />
      <FoodCompare />
    </div>
  );
}
