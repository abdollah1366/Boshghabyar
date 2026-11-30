// قیمت‌گذاری: قیمتی که واردکنندهٔ محصول/غذا اعلام می‌کند «قیمت واردکننده» است و
// قیمتی که به مصرف‌کنندهٔ نهایی نشان داده می‌شود ۳ تا ۱۰ برابر آن (پیش‌فرض ۳ برابر).
export const PRICE_MARKUP_MIN = 3;
export const PRICE_MARKUP_MAX = 10;
export const DEFAULT_PRICE_MARKUP = 3;

export function clampMarkup(markup: number | null | undefined): number {
  const m = typeof markup === 'number' && Number.isFinite(markup) ? markup : DEFAULT_PRICE_MARKUP;
  return Math.min(PRICE_MARKUP_MAX, Math.max(PRICE_MARKUP_MIN, Math.round(m)));
}

/** قیمت نهایی مصرف‌کننده = قیمت واردکننده × ضریب (۳ تا ۱۰) */
export function consumerPriceFromContributor(contributorPriceIRR: number, markup?: number | null): number {
  if (!Number.isFinite(contributorPriceIRR) || contributorPriceIRR <= 0) return 0;
  return Math.round(contributorPriceIRR * clampMarkup(markup));
}
