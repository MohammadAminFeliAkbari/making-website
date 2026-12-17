'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowUpRight,
  ChevronDown,
  CircleHelp,
  FilePlus2,
  Globe2,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  authApi,
  generationsApi,
  Generation,
  Project,
  ProjectTemplate,
  projectsApi,
  tokenStore,
  User,
  walletApi,
  Wallet,
  CreditTransaction,
} from '@/lib/api';
import { ProjectWorkspace } from '@/components/workspace/project-workspace';

export function BuilderApp({
  projectId,
  authMode,
}: {
  projectId?: string;
  authMode?: 'login' | 'register';
}) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [jobs, setJobs] = useState<Generation[]>([]);
  const [wallet, setWallet] = useState<Wallet>({ balance: 0 });
  const [transactions, setTransactions] = useState<CreditTransaction[]>([]);
  const [busy, setBusy] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState(false);
  const [name, setName] = useState('');
  const [templates, setTemplates] = useState<ProjectTemplate[]>([]);
  const [templateId, setTemplateId] = useState('');
  const [logs, setLogs] = useState<{
    buildStdout: string | null;
    buildStderr: string | null;
    installStdout: string | null;
    installStderr: string | null;
    runtimeStdout: string;
    runtimeStderr: string;
    lastBuildError: string | null;
  } | null>(null);

  const refresh = useCallback(async () => {
    const [me, list, currentWallet, transactionPage] = await Promise.all([
      authApi.me(),
      projectsApi.list(),
      walletApi.me(),
      walletApi.transactions(1, 8),
    ]);
    setUser(me);
    setProjects(list);
    setWallet(currentWallet);
    setTransactions(transactionPage.transactions);
    if (projectId) {
      const [item, history, runtime, projectLogs] = await Promise.all([
        projectsApi.get(projectId),
        generationsApi.list(projectId),
        projectsApi.preview(projectId),
        projectsApi.logs(projectId),
      ]);
      setProject({ ...item, ...runtime });
      if (typeof item.balance === 'number') {
        setWallet((current) => ({ ...current, balance: item.balance! }));
      }
      setJobs(history);
      setLogs(projectLogs);
    }
  }, [projectId]);

  useEffect(() => {
    if (!modal) return;
    projectsApi.templates().then((items) => {
      setTemplates(items);
      setTemplateId((current) => items.some((item) => item.id === current) ? current : (items[0]?.id ?? ''));
    }).catch((e) => setError((e as Error).message));
  }, [modal]);

  useEffect(() => {
    if (authMode) return;
    if (!tokenStore.get()) {
      router.replace('/auth/login');
      return;
    }
    refresh().catch((e) => setError(e.message));
  }, [authMode, refresh, router]);

  useEffect(() => {
    const generationActive = jobs.some((j) => j.status === 'QUEUED' || j.status === 'RUNNING');
    const buildExpected = jobs.some((j) => j.status === 'COMPLETED') && project?.buildStatus === 'PENDING';
    if (
      !projectId ||
      (!generationActive && !buildExpected &&
        !['INSTALLING', 'BUILDING'].includes(project?.buildStatus ?? '') &&
        project?.runtimeStatus !== 'STARTING')
    )
      return;
    const timer = window.setInterval(async () => {
      try {
        const [list, item, runtime, projectLogs, currentWallet] = await Promise.all([
          generationsApi.list(projectId),
          projectsApi.get(projectId),
          projectsApi.preview(projectId),
          projectsApi.logs(projectId),
          walletApi.me(),
        ]);
        setJobs(list);
        setProject({ ...item, ...runtime });
        setLogs(projectLogs);
        setWallet(
          typeof item.balance === 'number'
            ? { ...currentWallet, balance: item.balance }
            : currentWallet,
        );
      } catch (e) {
        setError((e as Error).message);
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [jobs, projectId, project?.buildStatus, project?.runtimeStatus]);

  async function authenticate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const data = new FormData(event.currentTarget);
    try {
      const result =
        authMode === 'register'
          ? await authApi.register(
              String(data.get('email')),
              String(data.get('password')),
            )
          : await authApi.login(
              String(data.get('email')),
              String(data.get('password')),
            );
      tokenStore.set(result.accessToken);
      const next = new URLSearchParams(window.location.search).get('next');
      router.replace(next?.startsWith('/') && !next.startsWith('//') ? next : (authMode === 'login' && result.user.role === 'ADMIN' ? '/admin' : '/dashboard'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function createProject(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const item = await projectsApi.create(name, templateId);
      setProjects((p) => [item, ...p]);
      setModal(false);
      setName('');
      router.push(`/project/${item.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submitPrompt(text: string) {
    if (!project || busy || !text.trim()) throw new Error('ابتدا درخواست خود را وارد کنید.');
    if (wallet.balance <= 0) throw new Error('اعتبار کافی برای شروع تولید وجود ندارد.');
    setBusy(true);
    setError('');
    try {
      const result = await projectsApi.generate(project.id, text.trim());
      const now = new Date().toISOString();
      setJobs((list) => [
        {
          id: result.generationId,
          projectId: project.id,
          prompt: text.trim(),
          status: 'QUEUED',
          stdout: null,
          stderr: null,
          exitCode: null,
          createdAt: now,
          completedAt: null,
        },
        ...list,
      ]);
      setProject(await projectsApi.get(project.id));
      return result.generationId;
    } catch (e) {
      setError((e as Error).message);
      throw e;
    } finally {
      setBusy(false);
    }
  }
  async function projectAction(action: 'build' | 'start' | 'stop' | 'restart') {
    if (!project) return;
    setBusy(true);
    setError('');
    if (action === 'build') setProject({ ...project, buildStatus: 'INSTALLING', lastBuildError: null });
    if (action === 'start' || action === 'restart') setProject({ ...project, runtimeStatus: 'STARTING' });
    try {
      await projectsApi[action](project.id);
      const [item, runtime, projectLogs] = await Promise.all([
        projectsApi.get(project.id),
        projectsApi.preview(project.id),
        projectsApi.logs(project.id),
      ]);
      setProject({ ...item, ...runtime });
      setLogs(projectLogs);
    } catch (e) {
      setError((e as Error).message);
      const current = await projectsApi.get(project.id).catch(() => null);
      if (current) setProject(current);
    } finally {
      setBusy(false);
    }
  }
  async function downloadProject() {
    if (!project || downloadBusy) return;
    setDownloadBusy(true);
    setError('');
    try {
      const blob = await projectsApi.download(project.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const safeName = project.name.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/g, '') || 'project';
      link.href = url;
      link.download = `${safeName}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError((e as Error).message || 'دانلود این پروژه ممکن نیست.');
    } finally {
      setDownloadBusy(false);
    }
  }
  function logout() {
    tokenStore.clear();
    router.replace('/auth/login');
  }

  if (authMode)
    return (
      <main className="auth-shell" dir="rtl">
        <div className="auth-art">
          <Link href="/" className="brand light">
            <span className="brand-mark">
              <Sparkles size={18} />
            </span>
            forma
          </Link>
          <div className="art-copy">
            <span className="eyebrow light-eyebrow">
              <i /> ایده بعدی شما از اینجا شروع می‌شود
            </span>
            <h1>
              چیزی شگفت‌انگیز
              <br />
              <em>خلق کنید.</em>
            </h1>
            <p>
              یک ایده روشن را به وب‌سایتی تبدیل کنید که کاملاً متعلق به شماست.
            </p>
          </div>
          <div className="art-card">
            <div className="art-window">
              <div className="window-dots">
                <i />
                <i />
                <i />
              </div>
              <div className="art-sun" />
              <div className="art-line" />
              <div className="art-line short" />
              <div className="art-button" />
            </div>
            <span className="art-caption">
              کمی خیال‌پردازی، راه زیادی می‌سازد.
            </span>
          </div>
          <span className="art-foot">
            برای آینده طراحی شده <span>© ۲۰۲۵ FORMA</span>
          </span>
        </div>
        <div className="auth-form-side">
          <div className="auth-top">
            <span>از قبل فضای کاری دارید؟</span>
            <Link
              href={authMode === 'login' ? '/auth/register' : '/auth/login'}
              className="text-link"
            >
              {authMode === 'login' ? 'ساخت حساب' : 'ورود'}{' '}
              <ArrowUpRight size={15} />
            </Link>
          </div>
          <form className="auth-card" onSubmit={authenticate}>
            <span className="eyebrow">
              {authMode === 'login' ? 'خوش آمدید' : 'شروع کنید'}
            </span>
            <h2>
              {authMode === 'login'
                ? 'ورود به Forma'
                : 'حساب خود را بسازید'}
            </h2>
            <p className="muted">
              {authMode === 'login'
                ? 'از جایی که خلاقیتتان متوقف شد ادامه دهید.'
                : 'وب‌سایت حرفه‌ای بعدی شما فقط چند کلیک فاصله دارد.'}
            </p>
            <label>
              ایمیل
              <input
                name="email"
                type="email"
                dir="ltr"
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </label>
            <label>
              رمز عبور
              <input
                name="password"
                type="password"
                dir="ltr"
                placeholder="حداقل ۸ نویسه"
                minLength={8}
                autoComplete={
                  authMode === 'login' ? 'current-password' : 'new-password'
                }
                required
              />
            </label>
            {error && <div className="alert">{error}</div>}
            <button className="primary full" disabled={busy}>
              {busy ? (
                <LoaderCircle className="spin" size={17} />
              ) : authMode === 'login' ? (
                'ورود'
              ) : (
                'ساخت حساب'
              )}
              <ArrowUpRight size={16} />
            </button>
            <small>
              با ادامه دادن، با شرایط استفاده و سیاست حفظ حریم خصوصی ما موافقت می‌کنید.
            </small>
          </form>
          <div className="auth-bottom">
            <span>با دقت برای سازندگان ساخته شده است.</span>
            <span>
              کمکی لازم دارید؟ <a href="mailto:hello@forma.studio">تماس با ما</a>
            </span>
          </div>
        </div>
      </main>
    );

  if (!user)
    return (
      <main className="loading-screen">
        <div className="loader-brand">
          <span className="brand-mark">
            <Sparkles size={18} />
          </span>
          forma
        </div>
        <LoaderCircle className="spin" />
        در حال آماده‌سازی فضای کاری…
      </main>
    );
  const initials = user.email.slice(0, 2).toUpperCase();
  const filtered = projects.filter((p) =>
    p.name.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <main className={`app-shell ${projectId ? 'workspace-app-shell' : ''}`} dir="rtl">
      <aside className="sidebar">
        <Link href="/" className="brand">
          <span className="brand-mark">
            <Sparkles size={18} />
          </span>
          forma
        </Link>
        <div className="workspace-switch">
          <span className="workspace-icon">{initials}</span>
          <span>
            <b>فضای کاری شخصی</b>
            <small>طرح رایگان</small>
          </span>
          <ChevronDown size={15} />
        </div>
        <div className="side-label">فضای کاری</div>
        <Link href="/dashboard" className="nav-item active">
          <LayoutDashboard size={17} />
          نمای کلی
        </Link>
        {user.role === 'ADMIN' && (
          <Link href="/admin" className="nav-item">
            <ShieldCheck size={17} />
            مدیریت
          </Link>
        )}
        <button className="nav-item" onClick={() => setModal(true)}>
          <FilePlus2 size={17} />
          پروژه‌ها<kbd>⌘ K</kbd>
        </button>
        <div className="side-label space-top">
          پروژه‌های شما <span>{formatNumber(projects.length)}</span>
        </div>
        <div className="project-nav">
          {projects.slice(0, 6).map((p) => (
            <Link
              key={p.id}
              href={`/project/${p.id}`}
              className="project-link"
            >
              <span className="project-dot" />
              {p.name}
            </Link>
          ))}
        </div>
        <div className="sidebar-bottom">
          <button className="nav-item">
            <CircleHelp size={17} />
            راهنما و پشتیبانی
          </button>
          <div className="profile-row">
            <span className="avatar">{initials}</span>
            <span className="profile-copy">
              <b>{user.email.split('@')[0]}</b>
              <small>{user.email}</small>
            </span>
            <button className="icon-button" onClick={logout} title="خروج">
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
      <section className="main-area">
        <header className="topbar">
          <div className="breadcrumb">
            <span>فضای کاری</span>
            <span className="slash">/</span>
            <b>{project ? project.name : 'نمای کلی'}</b>
          </div>
          <div className="top-actions">
            <span className={`credit-topbar ${wallet.balance <= 0 ? 'credit-topbar-empty' : ''}`}>
              اعتبار: {wallet.balance.toLocaleString('fa-IR')}
            </span>
            <button className="help-button">
              <CircleHelp size={16} />
              مرکز راهنما
            </button>
            <span className="avatar small-avatar">{initials}</span>
          </div>
        </header>
        {error && (
          <div className="toast">
            <span>{error}</span>
            <button onClick={() => setError('')}>
              <X size={16} />
            </button>
          </div>
        )}
        {projectId && project ? (
          <ProjectWorkspace
            project={project}
            jobs={jobs}
            logs={logs}
            busy={busy}
            downloadBusy={downloadBusy}
            walletBalance={wallet.balance}
            onGenerate={submitPrompt}
            onAction={projectAction}
            onRefresh={() => refresh().catch((e) => setError(e.message))}
            onDownload={() => void downloadProject()}
          />
        ) : projectId ? (
          <main className="workspace-loading">{error ? <div><p>بارگذاری این پروژه ممکن نیست.</p><button className="secondary" onClick={() => { setError(''); refresh().catch((e) => setError(e.message)); }}>تلاش دوباره</button></div> : <><LoaderCircle className="spin" size={20}/> در حال بارگذاری پروژه…</>}</main>
        ) : (
          <div className="dashboard">
            <div className="welcome-row">
              <div>
                <span className="eyebrow">دوشنبه؛ ایده بعدی شما منتظر است</span>
                <h1>
                  اتفاق‌های خوب با یک ایده شروع می‌شوند
                </h1>
                <p>امروز دوست دارید چه چیزی را به واقعیت تبدیل کنید؟</p>
              </div>
              <button
                className="primary create-top"
                onClick={() => setModal(true)}
              >
                <Plus size={17} /> پروژه جدید
              </button>
            </div>
            <div className="stats-row">
              <div className="stat-card">
                <span className="stat-icon violet">
                  <Globe2 size={18} />
                </span>
                <span>
                  <small>پروژه‌های شما</small>
                  <b>{formatNumber(projects.length).padStart(2, '۰')}</b>
                </span>
                <span className="stat-foot">در سراسر فضای کاری شما</span>
              </div>
              <div className="stat-card">
                <span className="stat-icon lime">
                  <Activity size={18} />
                </span>
                <span>
                  <small>آماده نمایش</small>
                  <b>
                    {formatNumber(projects.filter((p) => p.status === 'READY').length).padStart(2, '۰')}
                  </b>
                </span>
                <span className="stat-foot">همین حالا هم عالی به نظر می‌رسد</span>
              </div>
              <div className="stat-card highlight-card">
                <span className="highlight-spark">
                  <Sparkles size={18} />
                </span>
                <span>
                  <small>کمی الهام</small>
                  <b>با یک حس شروع کنید.</b>
                </span>
                <span className="stat-foot">
                  حال‌وهوا را توصیف کنید، نه فقط چیدمان را.
                </span>
              </div>
            </div>
            <section className="billing-panel" aria-labelledby="billing-heading">
              <div className="billing-summary">
                <span className="eyebrow" id="billing-heading">اعتبار حساب</span>
                <strong>{wallet.balance.toLocaleString('fa-IR')}</strong>
                <small>اعتبار قابل استفاده برای تولید وب‌سایت</small>
              </div>
              <div className="billing-history">
                <div className="billing-history-heading">
                  <span className="eyebrow">تاریخچه تراکنش‌ها</span>
                  <span>{transactions.length.toLocaleString('fa-IR')} تراکنش اخیر</span>
                </div>
                {transactions.length === 0 ? <p>هنوز تراکنشی ثبت نشده است.</p> : transactions.map((transaction) => (
                  <div className="billing-transaction" key={transaction.id}>
                    <span><b>{transaction.description}</b><small>{new Date(transaction.createdAt).toLocaleDateString('fa-IR')}</small></span>
                    <strong className={transaction.amount >= 0 ? 'credit-positive' : 'credit-negative'}>{transaction.amount > 0 ? '+' : ''}{transaction.amount.toLocaleString('fa-IR')}</strong>
                  </div>
                ))}
              </div>
            </section>
            <div className="list-header">
              <div>
                <span className="eyebrow">فضای کاری شما</span>
                <h2>
                  پروژه‌ها <span>{formatNumber(projects.length)}</span>
                </h2>
              </div>
              <div className="list-controls">
                <label className="search-box">
                  <Search size={16} />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="جست‌وجوی پروژه‌ها"
                  />
                </label>
                <button
                  className="secondary compact"
                  onClick={() => setModal(true)}
                >
                  <Plus size={16} /> پروژه جدید
                </button>
              </div>
            </div>
            {projects.length === 0 ? (
              <div className="empty-state">
                <div className="empty-art">
                  <div className="empty-orbit">
                    <Sparkles size={21} />
                  </div>
                  <span className="orb orb-one" />
                  <span className="orb orb-two" />
                </div>
                <span className="eyebrow">بوم خالی</span>
                <h3>اولین پروژه شما از اینجا شروع می‌شود.</h3>
                <p>
                  به ایده خود یک نام بدهید. Forma فضای کاری را آماده می‌کند و در صفحه بعد می‌توانید ساخت وب‌سایت را توضیح دهید.
                </p>
                <button className="primary" onClick={() => setModal(true)}>
                  <Plus size={17} /> ساخت اولین پروژه
                </button>
              </div>
            ) : filtered.length === 0 ? (
              <div className="empty-filter">
                هیچ پروژه‌ای با «{query}» پیدا نشد. عبارت دیگری را جست‌وجو کنید.
              </div>
            ) : (
              <div className="project-grid">
                {filtered.map((p, i) => (
                  <Link
                    href={`/project/${p.id}`}
                    className="project-card"
                    key={p.id}
                  >
                    <div className={`project-cover cover-${i % 4}`}>
                      <div className="cover-window">
                        <span />
                        <span />
                        <span />
                        <div className="cover-shape" />
                        <div className="cover-lines">
                          <i />
                          <i />
                        </div>
                      </div>
                      <span className="cover-type">
                        {['استودیو', 'نمونه‌کارها', 'مجله', 'برند'][i % 4]}
                      </span>
                    </div>
                    <div className="project-card-body">
                      <div>
                        <h3>{p.name}</h3>
                        <span>
                          به‌روزرسانی‌شده در {new Date(p.updatedAt).toLocaleDateString('fa-IR')}
                        </span>
                      </div>
                      <Status status={p.status} />
                    </div>
                    <div className="card-footer">
                      <span>
                        <Globe2 size={14} /> پروژه وب‌سایت
                      </span>
                      <ArrowUpRight size={16} />
                    </div>
                  </Link>
                ))}
              </div>
            )}
            <div className="dashboard-foot">
              <span>با دقت برای سازندگان ساخته شده است.</span>
              <span>FORMA STUDIO · ۲۰۲۵</span>
            </div>
          </div>
        )}
      </section>
      {modal && (
        <div className="modal-backdrop" onClick={() => setModal(false)}>
          <form
            className="modal"
            onSubmit={createProject}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close"
              onClick={() => setModal(false)}
            >
              <X size={18} />
            </button>
            <span className="modal-icon">
              <FilePlus2 size={20} />
            </span>
            <span className="eyebrow">بوم جدید</span>
            <h2>نام پروژه را وارد کنید</h2>
            <p>
              به ایده خود یک خانه بدهید. در صفحه بعد می‌توانید ساخت وب‌سایت را توضیح دهید.
            </p>
            <label>
              نام پروژه
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
                placeholder="مثلاً استودیو یکشنبه"
                required
              />
            </label>
            <label>
              قالب پروژه
              <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} required disabled={!templates.length}>
                {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
              </select>
            </label>
            {error && <div className="alert">{error}</div>}
            <div className="modal-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => setModal(false)}
              >
                انصراف
              </button>
              <button className="primary" disabled={busy || !name.trim() || !templateId}>
                {busy ? (
                  <LoaderCircle className="spin" size={16} />
                ) : (
                  <Plus size={16} />
                )}{' '}
                ساخت پروژه
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}

function Status({ status }: { status: string }) {
  const style = status.toLowerCase();
  const labels: Record<string, string> = { READY: 'آماده', CREATING: 'در حال ساخت', GENERATING: 'در حال تولید', FAILED: 'ناموفق', PENDING: 'در انتظار' };
  return <span className={`status status-${style}`}><i />{labels[status] ?? status}</span>;
}

function formatNumber(value: number) {
  return value.toLocaleString('fa-IR', { useGrouping: false });
}
