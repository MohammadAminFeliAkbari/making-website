
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDown, ArrowRight, ArrowUpRight, Check, Code2, Eye,
  Globe2, LayoutTemplate, LoaderCircle, Menu, MessageSquareText,
  Sparkles, WandSparkles, X
} from 'lucide-react';
import { authApi, projectsApi, tokenStore, type User } from '@/lib/api';

const promptKey = 'forma.pendingPrompt';

const showcase = [
  { title: 'وب‌سایت‌های شرکتی', kind: 'BUSINESS', theme: 'sage' },
  { title: 'صفحات فرود', kind: 'PRODUCT', theme: 'peach' },
  { title: 'فروشگاه‌های اینترنتی', kind: 'STOREFRONT', theme: 'blue' },
  { title: 'نمونه‌کارهای شخصی', kind: 'PORTFOLIO', theme: 'lilac' },
  { title: 'وبلاگ‌ها', kind: 'EDITORIAL', theme: 'sand' },
  { title: 'وب‌سایت‌های SaaS', kind: 'SAAS', theme: 'night' },
];

export function HomePage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    let active = true;

    if (!tokenStore.get()) {
      setAuthReady(true);
      return;
    }

    authApi.me()
      .then((value) => {
        if (active) setUser(value);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });

    return () => {
      active = false;
    };
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const text = prompt.trim();

    if (!text) {
      setError('لطفاً ابتدا توضیح دهید چه وب‌سایتی می‌خواهید بسازید.');
      return;
    }

    if (text.length > 4000) {
      setError('توضیحات شما نباید بیشتر از ۴۰۰۰ کاراکتر باشد.');
      return;
    }

    setError('');

    if (!tokenStore.get()) {
      sessionStorage.setItem(promptKey, text);
      router.push('/auth/register?next=%2Fcreate');
      return;
    }

    setBusy(true);

    try {
      const name =
        text.split(/[.!?\n]/)[0].trim().slice(0, 100) || 'وب‌سایت من';

      const project = await projectsApi.create(name);

      await projectsApi.generate(project.id, text);

      router.push(`/project/${project.id}`);
    } catch (cause) {
      setError(
        (cause as Error).message ||
        'ساخت پروژه با مشکل مواجه شد. لطفاً دوباره تلاش کنید.'
      );

      setBusy(false);
    }
  }

  return (
    <main className="home-page" dir="rtl">

      {/* Navigation */}
      <header className="home-nav-wrap">
        <nav className="home-nav" aria-label="منوی اصلی">

          <Link href="/" className="home-brand">
            <span className="home-brand-mark">
              <Sparkles size={17} />
            </span>
            forma
          </Link>

          <button
            className="home-menu-toggle"
            aria-label={menuOpen ? 'بستن منو' : 'باز کردن منو'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X /> : <Menu />}
          </button>

          <div className={`home-nav-links ${menuOpen ? 'open' : ''}`}>
            <a href="#features" onClick={() => setMenuOpen(false)}>
              امکانات
            </a>

            <a href="#how-it-works" onClick={() => setMenuOpen(false)}>
              نحوه کار
            </a>

            <a href="#showcase" onClick={() => setMenuOpen(false)}>
              نمونه‌ها
            </a>

            <div className="home-nav-auth">
              {!authReady ? (
                <span className="nav-loading" aria-label="در حال بررسی حساب کاربری">
                  <LoaderCircle className="spin" size={16} />
                </span>
              ) : user ? (
                <>
                  <Link className="home-login" href="/dashboard">
                    پروژه‌های من
                  </Link>

                  <Link
                    className="home-account"
                    href="/dashboard"
                    aria-label={`حساب کاربری ${user.email}`}
                  >
                    {user.email.slice(0, 1).toUpperCase()}
                  </Link>
                </>
              ) : (
                <>
                  <Link className="home-login" href="/auth/login">
                    ورود
                  </Link>

                  <Link className="home-button primary" href="/auth/register">
                    ثبت‌نام
                    <ArrowUpRight size={15} />
                  </Link>
                </>
              )}
            </div>
          </div>
        </nav>
      </header>

      {/* Hero */}
      <section className="home-hero" aria-labelledby="hero-heading">
        <div className="hero-glow" />

        <div className="hero-content">

          <span className="home-kicker">
            <span className="kicker-star">
              <Sparkles size={12} />
            </span>
            ایده شما، ساخته‌شده با هوش مصنوعی
          </span>

          <h1 id="hero-heading">
            هر وب‌سایتی را
            <br />
            <span>با هوش مصنوعی بسازید</span>
          </h1>

          <p className="hero-description">
            ایده خود را توصیف کنید و اجازه دهید هوش مصنوعی آن را
            <br className="desktop-only" />
            به یک وب‌سایت واقعی تبدیل کند.
            <br className="desktop-only" />
            بدون نیاز به دانش برنامه‌نویسی!
          </p>

          <form className="hero-prompt" onSubmit={submit}>

            <label className="sr-only" htmlFor="website-prompt">
              وب‌سایتی را که می‌خواهید بسازید توصیف کنید
            </label>

            <textarea
              id="website-prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="توضیح دهید چه وب‌سایتی می‌خواهید بسازید..."
              rows={3}
              maxLength={4000}
              dir="auto"
              aria-describedby={error ? 'prompt-error' : 'prompt-hint'}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                  void submit(event as unknown as React.FormEvent<HTMLFormElement>);
                }
              }}
            />

            <div className="prompt-bottom">

              <span
                id={error ? 'prompt-error' : 'prompt-hint'}
                className={error ? 'prompt-error' : ''}
              >
                {error || (
                  <>
                    <Sparkles size={13} />
                    هرچقدر لازم است، ایده خود را با جزئیات توضیح دهید
                  </>
                )}
              </span>

              <button
                type="submit"
                className="home-button primary"
                disabled={busy}
              >
                {busy ? (
                  <LoaderCircle className="spin" size={16} />
                ) : (
                  <>
                    ساخت وب‌سایت
                    <ArrowRight size={16} />
                  </>
                )}
              </button>

            </div>
          </form>

          <div className="hero-proof">
            <span><Check size={13} /> بدون نیاز به برنامه‌نویسی</span>
            <i />
            <span><Check size={13} /> پیش‌نمایش و ویرایش</span>
            <i />
            <span><Check size={13} /> دریافت کد منبع</span>
          </div>
        </div>

        {/* Hero Illustration */}
        <div className="hero-visual" aria-label="پیش‌نمایش وب‌سایت ساخته‌شده با هوش مصنوعی">

          <div className="visual-orbit orbit-one" />
          <div className="visual-orbit orbit-two" />

          <div className="float-chip chip-ai">
            <Sparkles size={14} />
            هوش مصنوعی در حال ساخت
            <span className="chip-dots">•••</span>
          </div>

          <div className="browser-card">

            <div className="browser-bar">
              <div className="browser-dots">
                <i /><i /><i />
              </div>

              <span>your-new-website.com</span>
              <ArrowUpRight size={12} />
            </div>

            <div className="mock-site">
              <div className="mock-nav">
                <b>STUDIO<span>.</span></b>
                <div><i /><i /><i /></div>
                <button />
              </div>

              <div className="mock-hero">
                <div className="mock-copy">
                  <i className="mock-eyebrow" />
                  <i className="mock-title" />
                  <i className="mock-title second" />
                  <i className="mock-desc" />
                  <i className="mock-cta" />
                </div>

                <div className="mock-photo">
                  <div className="mock-sun" />
                  <div className="mock-hill hill-back" />
                  <div className="mock-hill hill-front" />
                </div>
              </div>

              <div className="mock-strip">
                <i /><i /><i /><i />
              </div>
            </div>
          </div>

          <div className="float-chip chip-preview">
            <Eye size={14} />
            پیش‌نمایش زنده
            <span className="live-dot" />
          </div>

          <div className="float-chip chip-code">
            <Code2 size={14} />
            کد منبع شما
          </div>
        </div>

        <a className="scroll-cue" href="#how-it-works">
          <ArrowDown size={14} />
          نحوه کار را ببینید
        </a>
      </section>

      {/* How it works */}
      <section className="home-section steps-section" id="how-it-works">

        <div className="section-intro">
          <span className="home-kicker">یک فرآیند ساده</span>

          <h2>
            از ایده تا وب‌سایت
            <br />
            تنها در سه مرحله
          </h2>

          <p>
            از یک صفحه خالی شروع کنید، پروژه خود را بسازید و با گفتگو آن را به شکل دلخواه درآورید.
          </p>
        </div>

        <div className="steps-grid">

          <article className="step-card">
            <span className="step-number">۰۱</span>

            <div className="step-icon">
              <MessageSquareText size={21} />
            </div>

            <h3>توصیف ایده</h3>

            <p>
              به هوش مصنوعی بگویید به چه نوع وب‌سایتی نیاز دارید.
              جزئیات، ظاهر و هدف پروژه را با زبان خودتان توضیح دهید.
            </p>

            <div className="step-mini prompt-mini">
              <Sparkles size={13} />
              <span>یک وب‌سایت نمونه‌کار برای طراح محصول بساز...</span>
            </div>
          </article>

          <article className="step-card">
            <span className="step-number">۰۲</span>

            <div className="step-icon">
              <WandSparkles size={21} />
            </div>

            <h3>ساخت وب‌سایت</h3>

            <p>
              هوش مصنوعی توضیحات شما را به یک پروژه واقعی تبدیل می‌کند.
              روند ساخت را در فضای کاری خود دنبال کنید.
            </p>

            <div className="step-mini progress-mini">
              <span className="mini-progress"><i /></span>
              <span>در حال ساخت وب‌سایت</span>
              <Check size={13} />
            </div>
          </article>

          <article className="step-card">
            <span className="step-number">۰۳</span>

            <div className="step-icon">
              <Eye size={21} />
            </div>

            <h3>شخصی‌سازی</h3>

            <p>
              نتیجه را مشاهده کنید، تغییرات موردنظرتان را با زبان ساده درخواست دهید
              و در نهایت کد منبع پروژه را دریافت کنید.
            </p>

            <div className="step-mini edit-mini">
              <span>«رنگ‌ها را گرم‌تر کن»</span>
              <ArrowUpRight size={14} />
            </div>
          </article>

        </div>
      </section>

      {/* Features */}
      <section className="feature-band" id="features">

        <div className="home-section feature-layout">

          <div className="feature-copy">
            <span className="home-kicker">همه‌چیز برای ساخت وب‌سایت</span>

            <h2>
              تمام ابزارهای موردنیاز
              <br />
              برای ساخت ایده شما
            </h2>

            <p>
              یک فضای کاری یکپارچه برای تولید وب‌سایت، گفتگو با هوش مصنوعی
              و مشاهده پیش‌نمایش در اختیار شما قرار می‌گیرد تا از ایده تا محصول نهایی پیش بروید.
            </p>

            <Link
              href="#prompt"
              onClick={(event) => {
                event.preventDefault();
                document.getElementById('website-prompt')?.focus();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="text-cta"
            >
              شروع با یک توضیح
              <ArrowRight size={16} />
            </Link>
          </div>

          <div className="feature-list">

            <article>
              <span><Sparkles size={18} /></span>
              <div>
                <h3>ساخت وب‌سایت با هوش مصنوعی</h3>
                <p>پروژه خود را تنها با توصیف ایده‌تان ایجاد کنید.</p>
              </div>
            </article>

            <article>
              <span><MessageSquareText size={18} /></span>
              <div>
                <h3>ویرایش با زبان طبیعی</h3>
                <p>با گفتگو، تغییرات موردنظرتان را روی پروژه اعمال کنید.</p>
              </div>
            </article>

            <article>
              <span><Eye size={18} /></span>
              <div>
                <h3>پیش‌نمایش زنده وب‌سایت</h3>
                <p>پروژه خود را در اندازه‌های دسکتاپ، تبلت و موبایل مشاهده کنید.</p>
              </div>
            </article>

            <article>
              <span><Code2 size={18} /></span>
              <div>
                <h3>دریافت کد منبع</h3>
                <p>هر زمان که آماده بودید، فایل‌های پروژه را به‌صورت ZIP دریافت کنید.</p>
              </div>
            </article>

            <article>
              <span><Globe2 size={18} /></span>
              <div>
                <h3>فضای کاری اختصاصی</h3>
                <p>فایل‌ها و تاریخچه تولید پروژه‌های خود را در حساب کاربری نگه دارید.</p>
              </div>
            </article>

            <article>
              <span><LayoutTemplate size={18} /></span>
              <div>
                <h3>توسعه سریع و مرحله‌ای</h3>
                <p>در یک محیط واحد، وب‌سایت بسازید، پیش‌نمایش بگیرید و تغییرات جدید اعمال کنید.</p>
              </div>
            </article>

          </div>
        </div>
      </section>

      {/* Showcase */}
      <section className="home-section showcase-section" id="showcase">

        <div className="showcase-heading">

          <div>
            <span className="home-kicker">شروعی برای هر ایده</span>

            <h2>چه چیزی می‌خواهید بسازید؟</h2>

            <p>
              نوع وب‌سایت موردنظرتان را انتخاب کنید.
              تمام نمونه‌های زیر صرفاً برای نمایش ایده و سبک طراحی هستند.
            </p>
          </div>

          <span className="showcase-stamp">
            <Sparkles size={14} />
            ایده شما، انتخاب شما
          </span>
        </div>

        <div className="showcase-grid">

          {showcase.map((item, index) => (
            <article
              className={`showcase-card ${item.theme}`}
              key={item.title}
            >

              <div className="showcase-preview">

                <div className="showcase-window">

                  <div className="showcase-browser">
                    <i /><i /><i />
                    <span>{item.kind.toLowerCase()}.site</span>
                  </div>

                  <div className={`showcase-art art-${index}`}>
                    <div className="art-topline" />
                    <div className="art-headline" />
                    <div className="art-headline short" />
                    <div className="art-visual">
                      <i /><b /><em />
                    </div>
                    <div className="art-button" />
                  </div>

                </div>

                <span className="showcase-index">
                  {String(index + 1).padStart(2, '0').replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)])}
                </span>
              </div>

              <div className="showcase-caption">
                <h3>{item.title}</h3>
                <span>
                  نمونه سبک طراحی
                  <ArrowUpRight size={13} />
                </span>
              </div>

            </article>
          ))}

        </div>
      </section>

      {/* CTA */}
      <section className="home-cta">

        <div className="cta-decoration">
          <span /><span /><span />
        </div>

        <div className="cta-content">

          <span className="home-kicker">
            فصل جدیدی از خلاقیت شما شروع می‌شود
          </span>

          <h2>
            وب‌سایت بعدی شما
            <br />
            فقط با یک توضیح ساخته می‌شود.
          </h2>

          <p>
            ایده خود را با ما در میان بگذارید.
            بیایید آن را به واقعیت تبدیل کنیم.
          </p>

          <button
            className="home-button cta-button"
            onClick={() => {
              document.getElementById('website-prompt')?.focus();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            شروع ساخت وب‌سایت
            <ArrowRight size={16} />
          </button>

        </div>

        <div className="cta-spark cta-spark-one">
          <Sparkles size={20} />
        </div>

        <div className="cta-spark cta-spark-two">
          <Sparkles size={13} />
        </div>

      </section>

      {/* Footer */}
      <footer className="home-footer">

        <div className="footer-main">

          <div className="footer-brand-col">

            <Link href="/" className="home-brand">
              <span className="home-brand-mark">
                <Sparkles size={17} />
              </span>
              forma
            </Link>

            <p>
              یک ذره خلاقیت، راهی طولانی می‌سازد.
              <br />
              ایده خود را با هوش مصنوعی به وب‌سایت تبدیل کنید.
            </p>

          </div>

          <div className="footer-links">

            <div>
              <b>بخش‌های سایت</b>
              <a href="#features">امکانات</a>
              <a href="#how-it-works">نحوه کار</a>
              <a href="#showcase">نمونه‌ها</a>
            </div>

            <div>
              <b>حساب کاربری</b>
              <Link href="/auth/login">ورود</Link>
              <Link href="/auth/register">ثبت‌نام</Link>
              <Link href="/dashboard">پروژه‌های من</Link>
            </div>

          </div>
        </div>

        <div className="footer-bottom">
          <span>
            © {new Date().getFullYear()} Forma. تمامی حقوق محفوظ است.
          </span>

          <span>
            برای ایده‌های بزرگ ساخته شده است.
          </span>
        </div>

      </footer>

    </main>
  );
}
