import { Icon } from '../components/Icon';
import { Notice, PageHead } from '../components/ui';
import { useDocumentTitle } from '../lib/hooks';

export function Download() {
  useDocumentTitle('دانلود اپ اندروید');
  return (
    <div className="page" style={{ maxWidth: 640 }}>
      <PageHead title="دانلود بشقاب‌یار برای اندروید" subtitle="نسخهٔ کامل اندروید؛ نصب مستقیم" />

      <div className="card stack" style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 56 }}>🤖</div>
        <a className="btn btn-lg" href="/app-release.apk" download="boshghabyar.apk">
          <Icon name="download" size={22} /> دانلود APK اندروید
        </a>
        <p className="tiny muted">نسخهٔ Boshghabyar V1 · Android 7.0+ · امضاء شده</p>
      </div>

      <Notice icon="shield">
        چون APK مستقیم نصب می‌شود، اندروید ممکن است «نصب از منابع ناشناس» را بخواهد. این امکان را برای مرورگر خودتان فعال کنید.
      </Notice>

      <section className="card stack">
        <h2 style={{ fontSize: 'var(--text-md)' }}>مراحل نصب</h2>
        <ol className="stack-sm small muted" style={{ paddingInlineStart: '1.2em', listStyle: 'decimal' }}>
          <li>نسخهٔ قدیمی را Uninstall کنید (امضای این فایل با نسخه‌های قبلی یکی نیست).</li>
          <li>فایل APK را دانلود و باز کنید.</li>
          <li>با شمارهٔ موبایل + کد ۴ رقمی وارد شوید.</li>
        </ol>
        <p className="tiny muted">تشخیص غذا با عکس، باشگاه مشتریان، مسابقهٔ روزانه، متخصصان، بارکد و پیام‌ها داخل اپ است.</p>
      </section>
    </div>
  );
}
