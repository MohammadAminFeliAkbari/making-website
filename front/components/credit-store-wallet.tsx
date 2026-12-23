'use client';

import { useCallback, useEffect, useState } from 'react';
import { CreditPackage, CreditTransaction, packagesApi, PaymentRecord, paymentsApi, tokenStore, walletApi, Wallet } from '@/lib/api';

const typeLabel: Record<CreditTransaction['type'], string> = {
  PACKAGE_PURCHASE: 'خرید اعتبار', SIGNUP_BONUS: 'اعتبار رایگان', GENERATION_USAGE: 'مصرف در تولید هوش مصنوعی', ADMIN_ADJUSTMENT: 'تنظیم توسط مدیر',
};

export function CreditStoreWallet({ onBalance, showPackages = false }: { onBalance: (balance: number) => void; showPackages?: boolean }) {
  const [wallet, setWallet] = useState<Wallet>({ balance: 0 });
  const [packages, setPackages] = useState<CreditPackage[]>([]);
  const [transactions, setTransactions] = useState<CreditTransaction[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string|null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const transactionNet = transactions.reduce((sum, tx) => sum + tx.amount, 0);
  const chartLimit = 50;
  const formatDate = (value: string) => new Date(value).toLocaleString('fa-IR', { dateStyle: 'medium', timeStyle: 'short' });

  const refresh = useCallback(async (nextPage = page) => {
    setLoading(true); setError('');
    try {
      const [summary, active, history] = await Promise.all([walletApi.summary(), packagesApi.active(), walletApi.transactions(nextPage, 10)]);
      setWallet(summary); onBalance(summary.balance); setPackages(active); setTransactions(history.transactions); setTotalPages(Math.max(1, history.totalPages));
    } catch (e) { setError((e as Error).message || 'اطلاعات کیف پول بارگذاری نشد.'); }
    finally { setLoading(false); }
  }, [onBalance, page]);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paymentId = params.get('paymentId');
    if (!paymentId || !tokenStore.get()) return;
    let active = true;
    const cleanUrl = () => { const url = new URL(window.location.href); url.searchParams.delete('paymentId'); url.searchParams.delete('paymentStatus'); window.history.replaceState({}, '', url.toString()); };
    void (async () => {
      setBusy('return'); setNotice('در حال بررسی نتیجه پرداخت از سرور…'); setError('');
      try {
        let current: PaymentRecord | null = null;
        for (let attempt = 0; attempt < 8; attempt++) {
          current = await paymentsApi.mine(paymentId);
          if (current.status !== 'PENDING' && current.status !== 'PROCESSING') break;
          await new Promise(resolve => window.setTimeout(resolve, 1500));
        }
        if (!active || !current) return;
        if (current.status === 'PAID') { setNotice(`پرداخت تأیید شد؛ ${current.creditAmount.toLocaleString('fa-IR')} اعتبار اضافه شد.`); await refresh(1); setPage(1); }
        else if (current.status === 'PENDING' || current.status === 'PROCESSING') setNotice('پرداخت دریافت شد و هنوز در حال بررسی است. وضعیت را کمی بعد دوباره بررسی کنید.');
        else { setNotice(''); setError(`پرداخت تأیید نشد. وضعیت: ${current.status}`); }
      } catch (e) { if (active) setError((e as Error).message || 'وضعیت پرداخت بررسی نشد.'); }
      finally { if (active) { setBusy(null); cleanUrl(); } }
    })();
    return () => { active = false; };
  }, [refresh]);

  async function purchase(pkg: CreditPackage) {
    if (busy) return;
    const free = Number(pkg.price) === 0;
    const message = free ? `این بسته رایگان است و ${pkg.creditAmount.toLocaleString('fa-IR')} اعتبار به کیف پول شما اضافه می‌کند. مایل به دریافت هستید؟` : `خرید ${pkg.creditAmount.toLocaleString('fa-IR')} اعتبار به مبلغ ${Number(pkg.price).toLocaleString('fa-IR')} ${pkg.currency} را تأیید می‌کنید؟`;
    if (!window.confirm(message)) return;
    setBusy(pkg.id); setError(''); setNotice('');
    try {
      const result = await packagesApi.purchase(pkg.id, crypto.randomUUID());
      if (result.type === 'FREE') {
        if (result.status !== 'COMPLETED') throw new Error('دریافت بسته رایگان تأیید نشد.');
        setNotice(`بسته رایگان دریافت شد؛ ${Number(result.creditedAmount ?? pkg.creditAmount).toLocaleString('fa-IR')} اعتبار اضافه شد.`);
        await refresh(1); setPage(1);
      } else if (result.redirectUrl) {
        window.location.assign(result.redirectUrl);
      } else if (result.paymentId) {
        setNotice('پرداخت ثبت شد اما نشانی درگاه دریافت نشد؛ وضعیت آن را در سوابق پرداخت بررسی کنید.');
      } else throw new Error('پاسخ درگاه پرداخت معتبر نیست.');
    } catch (e) { setError((e as Error).message || 'خرید انجام نشد.'); }
    finally { if (pkg.id !== busy) setBusy(null); else if (!document.hidden) setBusy(null); }
  }

  return <section className="store-wallet" dir="rtl">
    <div className="store-heading"><div><span className="eyebrow">کیف پول</span><h2>اعتبار شما</h2></div><button className="secondary compact" type="button" onClick={()=>void refresh()} disabled={loading}>تازه‌سازی</button></div>
    {notice&&<p className="store-message success" role="status">{notice}</p>}{error&&<p className="store-message failure" role="alert">{error}</p>}
    {loading?<p>در حال دریافت اطلاعات کیف پول…</p>:<>
      <div className="wallet-metrics"><div><small>موجودی فعلی</small><strong>{wallet.balance.toLocaleString('fa-IR')}</strong></div><div><small>اعتبار خریداری‌شده</small><strong>{(wallet.purchasedCredits??0).toLocaleString('fa-IR')}</strong></div><div><small>مصرف‌شده</small><strong>{(wallet.consumedCredits??0).toLocaleString('fa-IR')}</strong></div><div><small>اعتبار رایگان</small><strong>{(wallet.freeCredits??0).toLocaleString('fa-IR')}</strong></div></div>
      {showPackages&&<><div className="store-heading"><div><span className="eyebrow">خرید اعتبار</span><h2>خرید بستهٔ اعتباری</h2></div></div>
      {packages.length===0?<p className="store-empty">در حال حاضر بسته فعالی برای خرید وجود ندارد.</p>:<div className="credit-package-grid">{packages.map(pkg=>{const free=Number(pkg.price)===0; return <article className="credit-package" key={pkg.id}><div className="package-title"><h3>{pkg.name}</h3>{free&&<span className="free-badge">FREE · رایگان</span>}</div><p>{pkg.description}</p><strong className="package-credits">{pkg.creditAmount.toLocaleString('fa-IR')} اعتبار</strong><div className="package-price">{free?'رایگان':`${Number(pkg.price).toLocaleString('fa-IR')} ${pkg.currency}`}</div><button className="primary" disabled={Boolean(busy)} onClick={()=>void purchase(pkg)}>{busy===pkg.id?'در حال اتصال…':free?'دریافت رایگان':'خرید اعتبار'}</button></article>})}</div>}</>}
      {!showPackages&&<><div className="store-heading transaction-heading"><div><span className="eyebrow">سوابق کیف پول</span><h2>تراکنش‌های اخیر</h2></div><span>صفحه {page.toLocaleString('fa-IR')} از {totalPages.toLocaleString('fa-IR')}</span></div>
      {transactions.length===0?<p className="store-empty">هنوز تراکنشی ثبت نشده است.</p>:<section className="transaction-chart" aria-label="نمودار تغییرات اعتبار بر اساس تراکنش‌های اخیر">
        <div className="transaction-chart-summary"><div><span className="chart-kicker">تغییر خالص این صفحه</span><strong className={transactionNet>=0?'credit-positive':'credit-negative'}>{transactionNet>0?'+':''}{transactionNet.toLocaleString('fa-IR')} <small>اعتبار</small></strong></div><span className="chart-count">{transactions.length.toLocaleString('fa-IR')} تراکنش</span></div>
        <div className="transaction-chart-axis" aria-hidden="true"><span>+{chartLimit.toLocaleString('fa-IR')}</span><span className="zero-label">۰</span><span>−{chartLimit.toLocaleString('fa-IR')}</span></div>
        <div className="transaction-chart-rows">{transactions.map(tx=>{const relatedId=tx.generationId??tx.description.match(/[0-9a-f]{8}-[0-9a-f-]{27}/i)?.[0]; const label=/refund|بازپرداخت/i.test(tx.description)?'بازپرداخت':typeLabel[tx.type]??tx.type; const cappedAmount=Math.min(chartLimit,Math.max(-chartLimit,tx.amount)); const width=Math.max(3,Math.abs(cappedAmount)); return <article className="transaction-chart-row" key={tx.id}>
          <div className="chart-transaction-info"><span className={`chart-kind-dot ${tx.amount>=0?'positive':'negative'}`} aria-hidden="true"/><div><strong>{label}</strong><small>{formatDate(tx.createdAt)}{relatedId?` · شناسه مرتبط ${relatedId}`:''}</small></div></div>
          <div className="chart-track" dir="ltr"><span className={`chart-bar ${tx.amount>=0?'positive':'negative'}`} style={tx.amount>=0?{left:'50%',width:`${width}%`}:{right:'50%',width:`${width}%`}}/></div>
          <b className={`chart-amount ${tx.amount>=0?'credit-positive':'credit-negative'}`}>{tx.amount>0?'+':''}{tx.amount.toLocaleString('fa-IR')}</b>
        </article>})}</div>
        <div className="transaction-chart-legend"><span><i className="positive"/>واریز به کیف پول</span><span><i className="negative"/>مصرف اعتبار</span></div>
      </section>}
      <div className="history-pagination"><button type="button" className="secondary compact" disabled={page<=1||loading} onClick={()=>{const next=page-1;setPage(next);void refresh(next)}}>قبلی</button><button type="button" className="secondary compact" disabled={page>=totalPages||loading} onClick={()=>{const next=page+1;setPage(next);void refresh(next)}}>بعدی</button></div></>}
    </>}
  </section>;
}
