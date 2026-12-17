'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Coins, LoaderCircle, LogOut, ShieldCheck, UserCog } from 'lucide-react';
import { authApi, tokenStore, UserRole, usersApi, walletApi } from '@/lib/api';
import { CreditPaymentAdmin } from '@/components/credit-payment-admin';

export function AdminDashboard() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [roleBusy, setRoleBusy] = useState(false);
  const [walletBusy, setWalletBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!tokenStore.get()) {
      router.replace('/auth/login?next=%2Fadmin');
      return;
    }
    authApi.me().then((user) => {
      if (user.role !== 'ADMIN') {
        router.replace('/dashboard');
        return;
      }
      setChecking(false);
    }).catch(() => {
      // The shared API client redirects on 401; other failures keep the page protected.
      router.replace('/dashboard');
    });
  }, [router]);

  async function changeRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setRoleBusy(true);
    setNotice('');
    setError('');
    const form = new FormData(formElement);
    const userId = String(form.get('userId')).trim();
    const role = String(form.get('role')) as UserRole;
    try {
      const user = await usersApi.changeRole(userId, role);
      setNotice(`نقش ${user.email} به ${role === 'ADMIN' ? 'مدیر' : 'کاربر'} تغییر کرد.`);
      formElement.reset();
    } catch (cause) {
      setError((cause as Error).message || 'تغییر نقش انجام نشد.');
    } finally {
      setRoleBusy(false);
    }
  }

  async function adjustWallet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setWalletBusy(true);
    setNotice('');
    setError('');
    const form = new FormData(formElement);
    const userId = String(form.get('userId')).trim();
    const amount = Number(form.get('amount'));
    const reason = String(form.get('reason')).trim();
    if (!Number.isInteger(amount) || amount === 0) {
      setError('مقدار اعتبار باید یک عدد صحیح و غیرصفر باشد.');
      setWalletBusy(false);
      return;
    }
    try {
      const result = await walletApi.adjust(userId, amount, reason);
      setNotice(`اعتبار کاربر به ${result.wallet.balance.toLocaleString('fa-IR')} رسید.`);
      formElement.reset();
    } catch (cause) {
      setError((cause as Error).message || 'تغییر اعتبار انجام نشد.');
    } finally {
      setWalletBusy(false);
    }
  }

  function logout() {
    tokenStore.clear();
    router.replace('/auth/login');
  }

  if (checking) {
    return <main className="admin-loading" dir="rtl"><LoaderCircle className="spin" size={22} /> در حال بررسی دسترسی…</main>;
  }

  return (
    <main className="admin-shell" dir="rtl">
      <header className="admin-header">
        <Link href="/" className="brand"><span className="brand-mark"><ShieldCheck size={18} /></span>forma</Link>
        <div className="admin-header-actions">
          <Link href="/dashboard" className="admin-back-link">بازگشت به فضای کاری <ArrowLeft size={16} /></Link>
          <button type="button" className="admin-logout" onClick={logout} aria-label="خروج"><LogOut size={17} /></button>
        </div>
      </header>

      <section className="admin-content">
        <div className="admin-welcome">
          <span className="admin-kicker"><ShieldCheck size={15} /> پنل مدیریت</span>
          <h1>مدیریت Forma</h1>
          <p>عملیات مدیریتی موجود را از اینجا انجام دهید. دسترسی هر عملیات در سرور بررسی می‌شود.</p>
        </div>

        {notice && <div className="admin-notice" role="status">{notice}</div>}
        {error && <div className="admin-error" role="alert">{error}</div>}

        <div className="admin-tools-grid">
          <section className="admin-tool-card">
            <div className="admin-tool-heading"><span className="admin-tool-icon"><UserCog size={20} /></span><div><h2>نقش کاربران</h2><p>نقش یک کاربر را با شناسه حساب تغییر دهید.</p></div></div>
            <form className="admin-form" onSubmit={changeRole}>
              <label>شناسه کاربر<input name="userId" required placeholder="UUID کاربر" autoComplete="off" /></label>
              <label>نقش جدید<select name="role" defaultValue="USER"><option value="USER">کاربر</option><option value="ADMIN">مدیر</option></select></label>
              <p className="admin-form-hint">برای جلوگیری از قفل‌شدن حساب، نقش خودتان از این صفحه قابل تغییر نیست.</p>
              <button className="admin-submit" type="submit" disabled={roleBusy}>{roleBusy ? <LoaderCircle className="spin" size={16} /> : null} ثبت نقش</button>
            </form>
          </section>

          <section className="admin-tool-card">
            <div className="admin-tool-heading"><span className="admin-tool-icon credit"><Coins size={20} /></span><div><h2>تنظیم اعتبار</h2><p>اعتبار کیف پول را افزایش یا کاهش دهید.</p></div></div>
            <form className="admin-form" onSubmit={adjustWallet}>
              <label>شناسه کاربر<input name="userId" required placeholder="UUID کاربر" autoComplete="off" /></label>
              <label>مقدار اعتبار<input name="amount" type="number" step="1" required placeholder="مثبت برای افزایش، منفی برای کاهش" /></label>
              <label>دلیل تغییر<input name="reason" required maxLength={500} placeholder="دلیل قابل مشاهده در سوابق" /></label>
              <button className="admin-submit" type="submit" disabled={walletBusy}>{walletBusy ? <LoaderCircle className="spin" size={16} /> : null} ثبت تغییر</button>
            </form>
          </section>
        </div>
        <CreditPaymentAdmin />
        <p className="admin-footnote">هر دو عملیات در سرویس مربوطه ثبت می‌شوند و برای اجرا به نقش ADMIN معتبر نیاز دارند.</p>
      </section>
    </main>
  );
}
