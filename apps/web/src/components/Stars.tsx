import { useState } from 'react';

import { toPersianDigits } from '../lib/format';

/** نمایش نمرهٔ ستاره‌ای (فقط خواندنی) */
export function StarRating({ value, count, size = 16 }: { value: number; count?: number; size?: number }) {
  const full = Math.round(value);
  return (
    <span className="row row-nowrap" style={{ gap: 4, alignItems: 'center' }} aria-label={`نمره ${toPersianDigits(String(value))} از ۵`}>
      <span style={{ color: 'var(--gold)', fontSize: size, letterSpacing: 1, direction: 'ltr' }}>
        {'★'.repeat(full)}{'☆'.repeat(Math.max(0, 5 - full))}
      </span>
      <span className="tiny muted">{toPersianDigits(String(value))}</span>
      {count !== undefined && <span className="tiny faint">({toPersianDigits(String(count))} رأی)</span>}
    </span>
  );
}

/** انتخاب نمره با ستاره توسط مراجع */
export function StarInput({ value, onRate, busy }: { value: number; onRate: (stars: number) => void; busy?: boolean }) {
  const [hover, setHover] = useState(0);
  const active = hover || value;
  return (
    <span className="row row-nowrap" style={{ gap: 2, direction: 'ltr' }} role="radiogroup" aria-label="نمرهٔ شما">
      {[1, 2, 3, 4, 5].map((s) => (
        <button
          key={s}
          type="button"
          className="btn-link"
          style={{ fontSize: 26, color: s <= active ? 'var(--gold)' : 'var(--text-faint)', padding: 0, lineHeight: 1 }}
          onMouseEnter={() => setHover(s)}
          onMouseLeave={() => setHover(0)}
          onClick={() => onRate(s)}
          disabled={busy}
          aria-label={`${toPersianDigits(String(s))} ستاره`}
          aria-checked={value === s}
          role="radio"
        >
          {s <= active ? '★' : '☆'}
        </button>
      ))}
    </span>
  );
}
