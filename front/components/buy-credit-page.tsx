'use client';

import Link from 'next/link';
import { CreditStoreWallet } from '@/components/credit-store-wallet';

export function BuyCreditPage() {
  return (
    <main className="buy-credit-page" dir="rtl">
      <header className="buy-credit-header">
        <Link className="secondary compact" href="/dashboard">بازگشت به فضای کاری</Link>
        <h1>خرید اعتبار</h1>
        <p>بستهٔ موردنظر خود را انتخاب کنید تا بتوانید تولید وب‌سایت را ادامه دهید.</p>
      </header>
      <CreditStoreWallet onBalance={() => undefined} showPackages />
    </main>
  );
}
