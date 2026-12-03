// Cloudflare Worker: پروکسی ساده OpenRouter برای دور زدن محدودیت آی‌پی ایران
// نصب: در داشبورد کلادفلر → Workers & Pages → Create → Hello World → ویرایش کد → Deploy
// سپس در deploy/.env:  AI_PROVIDER=openrouter  و  AI_BASE_URL=https://<worker>.workers.dev/api/v1
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/v1/')) {
      return new Response(JSON.stringify({ error: 'not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    }
    const target = 'https://openrouter.ai' + url.pathname + url.search;
    const headers = new Headers(request.headers);
    headers.delete('host');
    headers.delete('cf-connecting-ip');
    headers.delete('cf-ray');
    headers.delete('x-forwarded-proto');
    return fetch(target, {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
    });
  },
};
