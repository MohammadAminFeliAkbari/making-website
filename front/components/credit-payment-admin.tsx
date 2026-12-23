'use client';

import { useCallback, useEffect, useState } from 'react';
import { Coins } from 'lucide-react';
import { CreditPackage, packagesApi, Payment, paymentsApi, PaymentStatus, User, usersApi } from '@/lib/api';

const statuses: PaymentStatus[] = ['PENDING','PROCESSING','PAID','FAILED','CANCELLED','REFUNDED','EXPIRED'];
const blank = { name: '', description: '', creditAmount: '', price: '0', currency: 'USD', isActive: true };

export function CreditPaymentAdmin() {
  const [section, setSection] = useState<'packages'|'payments'|'users'>('packages');
  const [packages, setPackages] = useState<CreditPackage[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [selected, setSelected] = useState<CreditPackage|null>(null);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<string|null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filters, setFilters] = useState({ search: '', status: '', provider: '', from: '', to: '' });
  const loadPackages = useCallback(async () => { setLoading(true); setError(''); try { setPackages(await packagesApi.list()); } catch (e) { setError((e as Error).message); } finally { setLoading(false); } }, []);
  const loadPayments = useCallback(async () => { setLoading(true); setError(''); try {
    const search = filters.search.trim();
    const resolved = search.includes('@') ? await usersApi.lookupByEmail(search) : null;
    setPayments(await paymentsApi.adminList({ ...filters, search: resolved?.id ?? search } as {search?:string;status?:PaymentStatus;provider?:string;from?:string;to?:string}));
  } catch (e) { setError((e as Error).message); } finally { setLoading(false); } }, [filters]);
  const loadUsers = useCallback(async () => { setLoading(true); setError(''); try { setUsers(await usersApi.list()); } catch (e) { setError((e as Error).message); } finally { setLoading(false); } }, []);
  useEffect(() => { void loadPackages(); }, [loadPackages]);

  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (busy) return;
    const credits = Number(form.creditAmount), price = Number(form.price);
    if (!Number.isInteger(credits) || credits < 1) { setError('مقدار اعتبار باید عدد صحیح مثبت باشد.'); return; }
    if (!Number.isFinite(price) || price < 0 || !/^[A-Za-z]{3}$/.test(form.currency.trim())) { setError('قیمت باید صفر یا بیشتر و واحد پول باید سه حرف انگلیسی باشد؛ مانند USD.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const input = { ...form, creditAmount: credits, price, currency: form.currency.trim().toUpperCase() };
      if (editing) await packagesApi.update(editing, input); else await packagesApi.create(input);
      setNotice(editing ? 'بسته ویرایش شد.' : 'بسته ایجاد شد.'); setEditing(null); setSelected(null); setForm(blank); await loadPackages();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  function edit(pkg: CreditPackage) { setEditing(pkg.id); setSelected(pkg); setForm({ name: pkg.name, description: pkg.description, creditAmount: String(pkg.creditAmount), price: String(pkg.price), currency: pkg.currency, isActive: pkg.isActive }); }
  async function toggle(pkg: CreditPackage) { setBusy(true); setError(''); try { await packagesApi.status(pkg.id, !pkg.isActive); setNotice(`بسته ${pkg.isActive ? 'غیرفعال' : 'فعال'} شد.`); await loadPackages(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }
  async function deactivate(pkg: CreditPackage) { if (!window.confirm(`بسته «${pkg.name}» غیرفعال شود؟ سوابق خرید حفظ می‌شوند.`)) return; setBusy(true); setError(''); try { await packagesApi.deactivate(pkg.id); setNotice('بسته غیرفعال شد.'); await loadPackages(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }

  return <section className="admin-data-section">
    <nav className="admin-tabs" aria-label="بخش‌های مدیریت مالی">
      <button className={section==='packages'?'active':''} onClick={() => setSection('packages')}>بسته‌های اعتباری</button>
      <button className={section==='payments'?'active':''} onClick={() => { setSection('payments'); void loadPayments(); }}>پرداخت‌ها</button>
      <button className={section==='users'?'active':''} onClick={() => { setSection('users'); void loadUsers(); }}>کاربران</button>
    </nav>
    {notice && <div className="admin-notice" role="status">{notice}</div>}{error && <div className="admin-error" role="alert">{error}</div>}
    {section === 'packages' ? <div className="admin-finance-grid">
      <section className="admin-tool-card"><div className="admin-tool-heading"><span className="admin-tool-icon credit"><Coins size={20}/></span><div><h2>{editing?'ویرایش بسته':'بسته جدید'}</h2><p>قیمت صفر برای بستهٔ رایگان پذیرفته می‌شود.</p></div></div>
        <form className="admin-form" onSubmit={submit}>
          <label>نام<input required maxLength={120} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
          <label>توضیحات<textarea required maxLength={1000} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
          <label>مقدار اعتبار<input required type="number" min="1" step="1" value={form.creditAmount} onChange={e=>setForm({...form,creditAmount:e.target.value})}/></label>
          <label>قیمت<input required type="number" min="0" step="0.01" value={form.price} onChange={e=>setForm({...form,price:e.target.value})}/></label>
          {Number(form.price)===0 && <span className="free-badge">رایگان</span>}
          <label>واحد پول<input required minLength={3} maxLength={3} value={form.currency} onChange={e=>setForm({...form,currency:e.target.value})}/></label>
          <label className="admin-check"><input type="checkbox" checked={form.isActive} onChange={e=>setForm({...form,isActive:e.target.checked})}/> فعال</label>
          <div className="admin-actions"><button className="admin-submit" disabled={busy}>{busy?'در حال ثبت…':editing?'ذخیره تغییرات':'ایجاد بسته'}</button>{editing&&<button type="button" className="admin-secondary" onClick={()=>{setEditing(null);setForm(blank)}}>انصراف</button>}</div>
        </form>
      </section>
      <section className="admin-tool-card"><h2>فهرست بسته‌های اعتباری</h2>{loading?<p>در حال بارگذاری…</p>:packages.length===0?<p>بسته‌ای ثبت نشده است.</p>:<div className="admin-record-list">{packages.map(pkg=><article key={pkg.id} className="admin-record"><div><strong>{pkg.name}</strong><p>{pkg.creditAmount.toLocaleString('fa-IR')} اعتبار · {Number(pkg.price)===0?<b className="free-badge">رایگان</b>:`${pkg.price} ${pkg.currency}`} · {pkg.isActive?'فعال':'غیرفعال'}</p><small>{pkg.description}</small></div><div className="admin-actions"><button className="admin-secondary" onClick={()=>setSelected(pkg)}>جزئیات</button><button className="admin-secondary" onClick={()=>edit(pkg)}>ویرایش</button><button className="admin-secondary" disabled={busy} onClick={()=>void toggle(pkg)}>{pkg.isActive?'غیرفعال‌سازی':'فعال‌سازی'}</button>{pkg.isActive&&<button className="admin-danger" disabled={busy} onClick={()=>void deactivate(pkg)}>غیرفعال‌سازی…</button>}</div></article>)}</div>}{selected&&<aside className="admin-detail"><button className="admin-secondary" onClick={()=>setSelected(null)}>بستن</button><h3>جزئیات بسته</h3><p>{selected.name} · شناسه: {selected.id}</p><p>{selected.description}</p></aside>}</section>
    </div> : section === 'payments' ? <section className="admin-tool-card"><h2>فهرست پرداخت‌ها</h2><div className="payment-filters"><input aria-label="جستجو بر اساس ایمیل یا شناسه پرداخت" placeholder="ایمیل کاربر یا شناسه پرداخت" value={filters.search} onChange={e=>setFilters({...filters,search:e.target.value})}/><select aria-label="وضعیت پرداخت" value={filters.status} onChange={e=>setFilters({...filters,status:e.target.value})}><option value="">همه وضعیت‌ها</option>{statuses.map(s=><option key={s} value={s}>{({PENDING:'در انتظار',PROCESSING:'در حال پردازش',PAID:'پرداخت‌شده',FAILED:'ناموفق',CANCELLED:'لغوشده',REFUNDED:'بازپرداخت‌شده',EXPIRED:'منقضی'} as Record<PaymentStatus,string>)[s]}</option>)}</select><input aria-label="درگاه پرداخت" placeholder="درگاه پرداخت" value={filters.provider} onChange={e=>setFilters({...filters,provider:e.target.value})}/><label>از تاریخ<input aria-label="از تاریخ" type="date" value={filters.from} onChange={e=>setFilters({...filters,from:e.target.value})}/></label><label>تا تاریخ<input aria-label="تا تاریخ" type="date" value={filters.to} onChange={e=>setFilters({...filters,to:e.target.value})}/></label><button className="admin-submit" onClick={()=>void loadPayments()}>اعمال فیلتر</button></div>{loading?<p>در حال بارگذاری پرداخت‌ها…</p>:payments.length===0?<p>پرداختی یافت نشد.</p>:<div className="admin-record-list">{payments.map(p=><article className="admin-record" key={p.id}><div><strong>{p.packageName} · {({PENDING:'در انتظار',PROCESSING:'در حال پردازش',PAID:'پرداخت‌شده',FAILED:'ناموفق',CANCELLED:'لغوشده',REFUNDED:'بازپرداخت‌شده',EXPIRED:'منقضی'} as Record<PaymentStatus,string>)[p.status]}</strong><p>{p.amount} {p.currency} · {p.creditAmount.toLocaleString('fa-IR')} اعتبار · {p.provider}</p><small dir="ltr">{p.id} · کاربر {p.userId}</small><small>ارجاع: {p.providerReference||'—'} · کد رهگیری: {p.trackingCode||'—'}</small><small>ثبت: {new Date(p.createdAt).toLocaleString('fa-IR')}</small></div><span className="status-badge">{({PENDING:'در انتظار',PROCESSING:'در حال پردازش',PAID:'پرداخت‌شده',FAILED:'ناموفق',CANCELLED:'لغوشده',REFUNDED:'بازپرداخت‌شده',EXPIRED:'منقضی'} as Record<PaymentStatus,string>)[p.status]}</span></article>)}</div>}<p className="admin-form-hint">سوابق پرداخت فقط خواندنی هستند. برای جستجو می‌توانید ایمیل یا شناسه پرداخت را وارد کنید.</p></section> : <section className="admin-tool-card"><div className="admin-users-heading"><div><h2>کاربران سایت</h2><p>فهرست حساب‌های ثبت‌شده در سایت</p></div><input aria-label="جستجوی کاربران" placeholder="جستجو با ایمیل یا شناسه" value={userSearch} onChange={e=>setUserSearch(e.target.value)}/></div>{loading?<p>در حال دریافت کاربران…</p>:users.length===0?<p>کاربری ثبت نشده است.</p>:<div className="admin-users-table-wrap"><table className="admin-users-table"><thead><tr><th>ایمیل</th><th>نقش</th><th>تاریخ عضویت</th><th>شناسه کاربر</th></tr></thead><tbody>{users.filter(user=>`${user.email} ${user.id}`.toLowerCase().includes(userSearch.trim().toLowerCase())).map(user=><tr key={user.id}><td dir="ltr">{user.email}</td><td>{user.role==='ADMIN'?'مدیر':'کاربر'}</td><td>{new Date(user.createdAt).toLocaleDateString('fa-IR')}</td><td dir="ltr">{user.id}</td></tr>)}</tbody></table></div>}</section>}
  </section>;
}
