
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowLeft, ArrowUpRight, Check, ChevronDown, Code2, Download, ExternalLink,
  Globe2, LoaderCircle, Maximize2, MessageSquare, Monitor, RefreshCw,
  Send, Smartphone, Sparkles, Tablet, TerminalSquare, WandSparkles,
} from 'lucide-react';
import Link from 'next/link';
import type { Generation, Project } from '@/lib/api';

type ProjectLogs = {
  buildStdout: string | null;
  buildStderr: string | null;
  installStdout: string | null;
  installStderr: string | null;
  runtimeStdout: string;
  runtimeStderr: string;
  lastBuildError: string | null;
};

type LocalRequest = { generationId: string; prompt: string; createdAt: string };
type Viewport = 'desktop' | 'tablet' | 'mobile';

export function ProjectWorkspace({
  project, jobs, logs, busy, downloadBusy, onGenerate, onAction, onRefresh, onDownload, walletBalance,
}: {
  project: Project;
  jobs: Generation[];
  logs: ProjectLogs | null;
  busy: boolean;
  downloadBusy: boolean;
  onGenerate: (prompt: string) => Promise<string>;
  onAction: (action: 'build' | 'start' | 'stop' | 'restart') => Promise<void>;
  onRefresh: () => void;
  onDownload: () => void;
  walletBalance: number;
}) {
  const [prompt, setPrompt] = useState('');
  const [localRequests, setLocalRequests] = useState<LocalRequest[]>([]);
  const [requesting, setRequesting] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState('');
  const [requestError, setRequestError] = useState('');
  const [viewport, setViewport] = useState<Viewport>('desktop');
  const [mobileTab, setMobileTab] = useState<'chat' | 'preview'>('chat');
  const [leftPercent, setLeftPercent] = useState(35);
  const [isResizing, setIsResizing] = useState(false);
  const [refreshId, setRefreshId] = useState(0);
  const [previewLoadFailed, setPreviewLoadFailed] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const conversationRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  const orderedJobs = useMemo(
    () => [...jobs].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [jobs]
  );

  const activeGeneration = jobs.some(
    (job) => job.status === 'QUEUED' || job.status === 'RUNNING'
  );

  const buildInProgress =
    project.buildStatus === 'INSTALLING' ||
    project.buildStatus === 'BUILDING';

  const canSubmit = Boolean(prompt.trim()) && walletBalance > 0 && !busy && !requesting && !activeGeneration;

  useEffect(() => {
    conversationRef.current?.scrollTo({
      top: conversationRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [jobs, localRequests, project.buildStatus]);

  useEffect(() => {
    if (!isResizing) return;

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isResizing]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const text = prompt.trim();

    if (!text || !canSubmit) return;

    setPrompt('');
    setRequesting(true);
    setPendingPrompt(text);
    setRequestError('');

    try {
      const generationId = await onGenerate(text);

      setLocalRequests((items) => [
        ...items,
        {
          generationId,
          prompt: text,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (error) {
      setPrompt(text);

      setRequestError(
        (error as Error).message ||
        'ارسال درخواست شما با مشکل مواجه شد.'
      );
    } finally {
      setRequesting(false);
      setPendingPrompt('');
      composerRef.current?.focus();
    }
  }

  async function action(name: 'build' | 'start' | 'stop' | 'restart') {
    setActionBusy(true);

    try {
      await onAction(name);
    } finally {
      setActionBusy(false);
    }
  }

  function onResizeStart(event: React.PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsResizing(true);
  }

  function onResizeMove(event: React.PointerEvent<HTMLButtonElement>) {
    if (!isResizing) return;

    const bounds = event.currentTarget.parentElement?.getBoundingClientRect();

    if (!bounds || bounds.width === 0) return;

    const percent = ((event.clientX - bounds.left) / bounds.width) * 100;

    setLeftPercent(Math.min(55, Math.max(28, percent)));
  }

  function onResizeEnd(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    setIsResizing(false);
  }

  const hasPreview = Boolean(
    project.previewUrl && project.runtimeStatus === 'RUNNING'
  );

  const previewState = previewLoadFailed && hasPreview
    ? 'بارگذاری پیش‌نمایش ناموفق بود'
    : getPreviewState(project);

  const previewTitle = previewState === 'running'
    ? 'وب‌سایت در حال اجرا است'
    : previewStateLabel(previewState);

  const iframeSrc = project.previewUrl && hasPreview
    ? `${project.previewUrl}${project.previewUrl.includes('?') ? '&' : '?'}workspaceRefresh=${refreshId}`
    : undefined;

  return (
    <main
      className="workspace-shell"
      dir="rtl"
      style={{ '--chat-width': `${leftPercent}%` } as React.CSSProperties}
    >

      {/* سربرگ پروژه */}
      <header className="workspace-header">

        <Link
          href="/dashboard"
          className="workspace-back"
          aria-label="بازگشت به پروژه‌ها"
        >
          <ArrowLeft size={17} />
        </Link>

        <div className="workspace-project-icon">
          <Globe2 size={18} />
        </div>

        <div className="workspace-project-name">
          <strong>{project.name}</strong>
          <span>فضای کاری وب‌سایت</span>
        </div>

        <div className="workspace-project-status">
          <span>پروژه <Status status={project.status} /></span>
          <span>تولید <Status status={generationStatus(jobs)} /></span>
          <span>ساخت <Status status={project.buildStatus} /></span>
          <span>اجرا <Status status={project.runtimeStatus} /></span>
        </div>

        <div className="workspace-header-actions">

          <button
            className="secondary compact workspace-download-button"
            disabled={downloadBusy}
            onClick={onDownload}
            title="دانلود فایل ZIP پروژه"
            aria-label="دانلود پروژه"
          >
            {downloadBusy
              ? <LoaderCircle className="spin" size={15} />
              : <Download size={15} />}
          </button>

          <button
            className="secondary compact workspace-build-button"
            disabled={actionBusy || busy || buildInProgress}
            onClick={() => void action('build')}
            title="نصب وابستگی‌ها و اجرای پیش‌نمایش"
            aria-label="ساخت پروژه"
          >
            <Code2 size={15} />
            ساخت پروژه
          </button>

          {project.runtimeStatus === 'RUNNING' ? (
            <button
              className="secondary compact"
              title="توقف پیش‌نمایش"
              aria-label="توقف پیش‌نمایش"
              disabled={actionBusy}
              onClick={() => void action('stop')}
            >
              توقف
            </button>
          ) : (
            <button
              className="secondary compact"
              title="اجرای پیش‌نمایش"
              aria-label="اجرای پیش‌نمایش"
              disabled={actionBusy || project.buildStatus !== 'SUCCESS'}
              onClick={() => void action('start')}
            >
              اجرا
            </button>
          )}

          <button
            className="icon-button"
            onClick={onRefresh}
            title="به‌روزرسانی وضعیت پروژه"
          >
            <RefreshCw size={16} />
          </button>

        </div>
      </header>

      {/* تب‌های موبایل */}
      <nav className="workspace-mobile-tabs" aria-label="بخش‌های فضای کاری">

        <button
          className={mobileTab === 'chat' ? 'selected' : ''}
          onClick={() => setMobileTab('chat')}
        >
          <MessageSquare size={16} />
          گفتگو
        </button>

        <button
          className={mobileTab === 'preview' ? 'selected' : ''}
          onClick={() => setMobileTab('preview')}
        >
          <Globe2 size={16} />
          پیش‌نمایش
        </button>

      </nav>

      <div className="workspace-panels">

        {/* بخش گفتگو */}
        <section
          className={`workspace-chat ${mobileTab === 'preview' ? 'mobile-hidden' : ''}`}
          aria-label="گفتگو با هوش مصنوعی"
        >

          <div className="chat-heading">

            <span className="chat-assistant-mark">
              <Sparkles size={17} />
            </span>

            <div>
              <strong>هوش مصنوعی Forma</strong>
              <small>در حال کار روی {project.name}</small>
            </div>

            <Status status={generationStatus(jobs)} />

          </div>

          {/* تاریخچه گفتگو */}
          <div className="chat-history" ref={conversationRef}>

            <div className="chat-welcome">

              <span className="chat-welcome-icon">
                <WandSparkles size={19} />
              </span>

              <h2>دوست دارید چه چیزی را تغییر دهید؟</h2>

              <p>
                تغییرات موردنظرتان را توضیح دهید.
                درخواست‌های شما روی همین پروژه اعمال خواهند شد.
              </p>

              {jobs.length === 0 && (
                <div className="prompt-suggestions">
                  {[
                    'یک بخش نظرات مشتریان به صفحه اصلی اضافه کن',
                    'منوی سایت را برای موبایل واکنش‌گرا کن',
                    'طراحی نسخه موبایل را بهبود بده',
                  ].map((suggestion) => (
                    <button
                      key={suggestion}
                      onClick={() => {
                        setPrompt(suggestion);
                        composerRef.current?.focus();
                      }}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}

            </div>

            {/* درخواست‌های ثبت‌شده */}
            {orderedJobs.map((job) => {
              const request = localRequests.find(
                (item) => item.generationId === job.id
              );

              const requestPrompt = request?.prompt ?? job.prompt;

              return (
                <article className="conversation-turn" key={job.id}>

                  {requestPrompt && (
                    <div className="chat-message user-message">
                      <span className="message-role">شما</span>
                      <p>{requestPrompt}</p>
                      <time>
                        {formatTime(request?.createdAt ?? job.createdAt)}
                      </time>
                    </div>
                  )}

                  <div
                    className={`chat-message assistant-message ${
                      job.status === 'FAILED' ? 'message-failed' : ''
                    }`}
                  >

                    <span className="message-role">
                      <Sparkles size={13} />
                      Forma
                    </span>

                    <p>{generationMessage(job, project)}</p>

                    <div className="message-progress">
                      <Status status={job.status} />

                      {job.status === 'QUEUED' || job.status === 'RUNNING' ? (
                        <LoaderCircle className="spin" size={14} />
                      ) : job.status === 'COMPLETED' ? (
                        <Check size={14} />
                      ) : null}
                    </div>

                    {job.stderr && (
                      <details className="inline-output">
                        <summary>جزئیات خطای تولید</summary>
                        <pre>{safeLog(job.stderr)}</pre>
                      </details>
                    )}

                    {job.stdout && (
                      <section
                        className="generation-result"
                        aria-label="نتیجه تولید"
                      >
                        <span>تغییرات انجام‌شده</span>
                        <pre>{safeLog(job.stdout)}</pre>
                      </section>
                    )}

                    <time>
                      {job.completedAt
                        ? formatTime(job.completedAt)
                        : formatTime(job.createdAt)}
                    </time>

                  </div>
                </article>
              );
            })}

            {/* درخواست در حال ارسال */}
            {pendingPrompt && (
              <div className="conversation-turn">

                <div className="chat-message user-message">
                  <span className="message-role">شما</span>
                  <p>{pendingPrompt}</p>
                  <time>همین الان</time>
                </div>

                <div className="chat-message assistant-message">
                  <span className="message-role">
                    <Sparkles size={13} />
                    Forma
                  </span>

                  <p>
                    درخواست شما در حال ارسال به سرویس تولید هوش مصنوعی است...
                  </p>

                  <div className="message-progress">
                    <LoaderCircle className="spin" size={14} />
                  </div>
                </div>

              </div>
            )}

            {/* وضعیت پیشرفت پروژه */}
            {(activeGeneration || buildInProgress) && (
              <div className="chat-message assistant-message workspace-progress-card">

                <span className="message-role">
                  <Activity size={13} />
                  وضعیت پیشرفت پروژه
                </span>

                <ProgressStep
                  label="تولید تغییرات"
                  state={
                    activeGeneration
                      ? 'active'
                      : jobs.some((job) => job.status === 'COMPLETED')
                        ? 'done'
                        : 'waiting'
                  }
                />

                <ProgressStep
                  label={
                    project.buildStatus === 'INSTALLING'
                      ? 'نصب وابستگی‌ها'
                      : 'ساخت پروژه'
                  }
                  state={
                    project.buildStatus === 'INSTALLING' ||
                    project.buildStatus === 'BUILDING'
                      ? 'active'
                      : project.buildStatus === 'SUCCESS'
                        ? 'done'
                        : project.buildStatus === 'FAILED'
                          ? 'failed'
                          : 'waiting'
                  }
                />

                <ProgressStep
                  label="اجرای پیش‌نمایش"
                  state={
                    project.runtimeStatus === 'STARTING'
                      ? 'active'
                      : project.runtimeStatus === 'RUNNING'
                        ? 'done'
                        : project.runtimeStatus === 'CRASHED' ||
                            project.runtimeStatus === 'FAILED'
                          ? 'failed'
                          : 'waiting'
                  }
                />

              </div>
            )}

            {/* خطای Build */}
            {project.buildStatus === 'FAILED' && (
              <div className="chat-message assistant-message message-failed">

                <span className="message-role">
                  <Activity size={13} />
                  ساخت پروژه ناموفق بود
                </span>

                <p>
                  تغییرات تولیدشده ذخیره شده‌اند، اما ساخت وب‌سایت با موفقیت انجام نشد.
                  گزارش‌های خطا را بررسی کنید یا دوباره عملیات ساخت را اجرا کنید.
                </p>

              </div>
            )}

          </div>

          {/* کادر ارسال پیام */}
          <form className="workspace-composer" onSubmit={submit}>

            <div className={`workspace-credit-balance${walletBalance <= 0 ? ' is-empty' : ''}`} aria-live="polite">
              <span>اعتبار باقی‌مانده</span>
              <strong>{walletBalance.toLocaleString('fa-IR')}</strong>
            </div>
            
            {walletBalance <= 0 && (
              <div className="workspace-inline-error" role="alert">
                اعتبار شما تمام شده است. برای شروع تولید جدید، ابتدا اعتبار حساب را افزایش دهید.
                {walletBalance < 0 && (
                  <Link className="workspace-credit-link" href="/buyCredit">افزایش اعتبار</Link>
                )}
              </div>
            )}

            {requestError && (
              <div className="workspace-inline-error" role="alert">
                {requestError}
              </div>
            )}

            <label className="sr-only" htmlFor="workspace-prompt">
              درخواست تغییر در وب‌سایت
            </label>

            <textarea
              ref={composerRef}
              id="workspace-prompt"
              value={prompt}
              maxLength={4000}
              rows={3}
              dir="ltr"
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();

                  if (canSubmit) {
                    event.currentTarget.form?.requestSubmit();
                  }
                }
              }}
              placeholder="تغییر موردنظرتان را برای وب‌سایت توضیح دهید..."
              disabled={busy || requesting || activeGeneration}
            />

            <div className="composer-hints">

              <span>
                Enter برای ارسال · Shift + Enter برای رفتن به خط بعد
              </span>

              <button
                className="primary workspace-send"
                disabled={!canSubmit}
              >
                {requesting ? (
                  <LoaderCircle className="spin" size={16} />
                ) : (
                  <Send size={15} />
                )}

                <span>ارسال</span>
              </button>

            </div>
          </form>

        </section>

        {/* جداکننده قابل تغییر اندازه */}
        <button
          className={`workspace-resizer ${isResizing ? 'is-resizing' : ''}`}
          onPointerDown={onResizeStart}
          onPointerMove={onResizeMove}
          onPointerUp={onResizeEnd}
          onPointerCancel={onResizeEnd}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') {
              setLeftPercent((value) => Math.max(28, value - 2));
            }

            if (event.key === 'ArrowRight') {
              setLeftPercent((value) => Math.min(55, value + 2));
            }
          }}
          aria-label="تغییر اندازه پنل گفتگو و پیش‌نمایش"
          role="separator"
          aria-orientation="vertical"
          aria-valuemin={28}
          aria-valuemax={55}
          aria-valuenow={leftPercent}
          tabIndex={0}
        />

        {/* پنل پیش‌نمایش */}
        <section
          className={`workspace-preview-panel ${mobileTab === 'chat' ? 'mobile-hidden' : ''}`}
          aria-label="پیش‌نمایش زنده وب‌سایت"
        >

          <div className="preview-workspace-toolbar">

            <div className="preview-title">
              <Globe2 size={16} />
              <strong>پیش‌نمایش</strong>
              <span className={`preview-live-dot ${hasPreview ? 'is-live' : ''}`} />
              <span className="preview-state-label">{previewTitle}</span>
            </div>

            <div
              className="preview-url"
              title={project.previewUrl ?? 'هنوز آدرسی برای پیش‌نمایش وجود ندارد'}
            >
              {project.previewUrl ?? 'آدرس پیش‌نمایش پس از اجرا نمایش داده می‌شود'}
            </div>

            <div className="preview-toolbar-actions">

              <div className="viewport-switch" aria-label="اندازه صفحه پیش‌نمایش">

                <button
                  className={viewport === 'desktop' ? 'active' : ''}
                  aria-label="نمایش دسکتاپ"
                  title="دسکتاپ"
                  onClick={() => setViewport('desktop')}
                >
                  <Monitor size={15} />
                </button>

                <button
                  className={viewport === 'tablet' ? 'active' : ''}
                  aria-label="نمایش تبلت"
                  title="تبلت"
                  onClick={() => setViewport('tablet')}
                >
                  <Tablet size={15} />
                </button>

                <button
                  className={viewport === 'mobile' ? 'active' : ''}
                  aria-label="نمایش موبایل"
                  title="موبایل"
                  onClick={() => setViewport('mobile')}
                >
                  <Smartphone size={15} />
                </button>

              </div>

              <button
                className="icon-button"
                disabled={!hasPreview}
                onClick={() => setRefreshId((value) => value + 1)}
                title="تازه‌سازی پیش‌نمایش"
              >
                <RefreshCw size={15} />
              </button>

              {hasPreview && (
                <a
                  className="icon-button"
                  href={project.previewUrl!}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="باز کردن پیش‌نمایش در زبانه جدید"
                >
                  <ExternalLink size={15} />
                </a>
              )}

              <button
                className="icon-button"
                disabled={!hasPreview}
                onClick={() => void previewRef.current?.requestFullscreen?.()}
                title="نمایش تمام‌صفحه"
              >
                <Maximize2 size={15} />
              </button>

            </div>
          </div>

          {/* محتوای پیش‌نمایش */}
          <div className="preview-canvas" ref={previewRef}>

            {hasPreview && iframeSrc ? (
              <div className={`preview-device preview-device-${viewport}`}>

                <iframe
                  key={iframeSrc}
                  src={iframeSrc}
                  title={`پیش‌نمایش زنده ${project.name}`}
                  className="workspace-iframe"
                  sandbox="allow-scripts allow-forms allow-same-origin allow-popups"
                  referrerPolicy="strict-origin-when-cross-origin"
                  onLoad={() => setPreviewLoadFailed(false)}
                  onError={() => setPreviewLoadFailed(true)}
                />

                {previewLoadFailed && (
                  <div className="preview-load-error">

                    <Globe2 size={22} />

                    <strong>بارگذاری پیش‌نمایش ناموفق بود</strong>

                    <span>
                      بررسی کنید سرور پیش‌نمایش در دسترس باشد،
                      سپس دوباره آن را بارگذاری کنید.
                    </span>

                    <button
                      className="secondary compact"
                      onClick={() => {
                        setPreviewLoadFailed(false);
                        setRefreshId((value) => value + 1);
                      }}
                    >
                      <RefreshCw size={13} />
                      تلاش مجدد
                    </button>

                  </div>
                )}

              </div>
            ) : (
              <PreviewEmpty
                project={project}
                state={previewState}
                busy={actionBusy}
                onBuild={() => void action('build')}
              />
            )}

          </div>

          {/* نوار پایینی پیش‌نمایش */}
          <div className="preview-bottom-bar">

            <span>
              <span className={`preview-live-dot ${hasPreview ? 'is-live' : ''}`} />
              {project.previewUrl ?? 'آدرس فعالی برای پیش‌نمایش وجود ندارد'}
            </span>

            <div className="preview-runtime-actions">

              {project.runtimeStatus === 'RUNNING' ? (
                <button
                  className="secondary compact"
                  disabled={actionBusy}
                  onClick={() => void action('restart')}
                >
                  <RefreshCw size={13} />
                  راه‌اندازی مجدد
                </button>
              ) : (
                <button
                  className="secondary compact"
                  disabled={
                    actionBusy ||
                    project.buildStatus === 'INSTALLING' ||
                    project.buildStatus === 'BUILDING'
                  }
                  onClick={() => void action('build')}
                >
                  <Code2 size={13} />
                  ساخت و اجرا
                </button>
              )}

            </div>
          </div>

          {/* گزارش‌های اجرا */}
          {logs && (
            <details className="workspace-build-logs">

              <summary>
                <TerminalSquare size={14} />
                گزارش‌های ساخت و اجرا
                <ChevronDown size={14} />
              </summary>

              <pre>
                {safeLog([
                  logs.lastBuildError,
                  logs.installStdout,
                  logs.installStderr,
                  logs.buildStdout,
                  logs.buildStderr,
                  logs.runtimeStdout,
                  logs.runtimeStderr,
                ].filter(Boolean).join('\n')) || 'هنوز گزارشی در دسترس نیست.'}
              </pre>

            </details>
          )}

        </section>
      </div>
    </main>
  );
}

function PreviewEmpty({
  project, state, busy, onBuild,
}: {
  project: Project;
  state: string;
  busy: boolean;
  onBuild: () => void;
}) {
  let heading = 'پیش‌نمایش وب‌سایت شما اینجا نمایش داده می‌شود';

  let detail =
    'برای ساخت یا به‌روزرسانی وب‌سایت، درخواست خود را در بخش گفتگو ارسال کنید. پس از اتمام تولید و ساخت پروژه، وب‌سایت شما در این قسمت نمایش داده می‌شود.';

  if (project.status === 'CREATING') {
    heading = 'در حال آماده‌سازی پروژه';

    detail =
      'فضای کاری پروژه در حال ایجاد است. می‌توانید اولین درخواست خود را در بخش گفتگو ارسال کنید.';
  } else if (state === 'Installing dependencies') {
    heading = 'در حال نصب وابستگی‌ها';

    detail =
      'مدیر پروژه در حال نصب وابستگی‌های موردنیاز وب‌سایت شما است.';
  } else if (state === 'Building') {
    heading = 'در حال ساخت وب‌سایت';

    detail =
      'پس از اتمام ساخت و اجرای موفق سرور، پیش‌نمایش به‌روزرسانی خواهد شد.';
  } else if (state === 'Starting preview') {
    heading = 'در حال راه‌اندازی سرور پیش‌نمایش';

    detail =
      'منتظر دریافت آدرس واقعی پیش‌نمایش پروژه از مدیر پروژه هستیم.';
  } else if (state === 'Build failed') {
    heading = 'ساخت پروژه نیاز به بررسی دارد';

    detail = safeLog(
      project.lastBuildError ||
      'ساخت پروژه ناموفق بود. گزارش‌ها را بررسی کنید و دوباره عملیات ساخت و اجرا را انجام دهید.'
    );
  } else if (
    state === 'Runtime crashed' ||
    state === 'Runtime failed'
  ) {
    heading = 'اجرای پیش‌نمایش به‌صورت غیرمنتظره متوقف شد';

    detail = safeLog(
      project.lastBuildError ||
      'سرور پیش‌نمایش متوقف شده است. گزارش‌ها را بررسی کنید یا سرور را مجدداً راه‌اندازی کنید.'
    );
  } else if (state === 'Preview loading failed') {
    heading = 'بارگذاری پیش‌نمایش ناموفق بود';
  }

  return (
    <div className="workspace-preview-empty">

      <span className="preview-empty-icon">
        <Globe2 size={25} />
      </span>

      <h2>{heading}</h2>

      <p>{detail}</p>

      {project.buildStatus !== 'INSTALLING' &&
        project.buildStatus !== 'BUILDING' &&
        project.runtimeStatus !== 'STARTING' && (
          <button
            className="secondary"
            disabled={busy}
            onClick={onBuild}
          >
            <Code2 size={15} />
            {project.buildStatus === 'SUCCESS'
              ? 'راه‌اندازی مجدد پیش‌نمایش'
              : 'ساخت و اجرای پیش‌نمایش'}
          </button>
        )}

    </div>
  );
}

function ProgressStep({
  label, state,
}: {
  label: string;
  state: 'waiting' | 'active' | 'done' | 'failed';
}) {
  return (
    <div className={`progress-step progress-${state}`}>
      <span>
        {state === 'active' ? (
          <LoaderCircle className="spin" size={13} />
        ) : state === 'done' ? (
          <Check size={13} />
        ) : state === 'failed' ? (
          '!'
        ) : (
          <i />
        )}
      </span>

      {label}
    </div>
  );
}

function Status({ status }: { status: string }) {
  return (
    <span className={`status status-${status.toLowerCase()}`}>
      <i />
      {statusLabel(status)}
    </span>
  );
}

function generationStatus(jobs: Generation[]) {
  if (jobs.some((job) => job.status === 'RUNNING')) return 'RUNNING';
  if (jobs.some((job) => job.status === 'QUEUED')) return 'QUEUED';

  return jobs[0]?.status ?? 'IDLE';
}

function generationMessage(job: Generation, project: Project) {
  if (job.status === 'QUEUED') {
    return 'درخواست شما در صف قرار گرفته و منتظر سرویس تولید هوش مصنوعی است.';
  }

  if (job.status === 'RUNNING') {
    return 'هوش مصنوعی در حال اعمال تغییرات روی پروژه شما است. وضعیت پیشرفت در همین قسمت به‌روزرسانی می‌شود.';
  }

  if (job.status === 'FAILED') {
    return 'تولید وب‌سایت ناموفق بود. جزئیات خطا را بررسی کنید و سپس درخواست دیگری ارسال کنید.';
  }

  if (project.buildStatus === 'FAILED') {
    return 'تولید تغییرات به پایان رسید، اما ساخت وب‌سایت ناموفق بود. پیش از تلاش مجدد، گزارش‌های ساخت را بررسی کنید.';
  }

  if (project.buildStatus === 'INSTALLING') {
    return 'تغییرات تولید شده‌اند. در حال نصب وابستگی‌ها هستیم تا پیش‌نمایش به‌روزرسانی شود.';
  }

  if (
    project.buildStatus === 'BUILDING' ||
    project.runtimeStatus === 'STARTING'
  ) {
    return 'تغییرات تولید شده‌اند. در حال ساخت وب‌سایت و راه‌اندازی پیش‌نمایش زنده هستیم.';
  }

  if (project.runtimeStatus === 'RUNNING') {
    return 'تغییرات با موفقیت اعمال شدند و پیش‌نمایش زنده در حال اجرا است.';
  }

  return 'تولید تغییرات به پایان رسید. مدیر پروژه در حال آماده‌سازی پیش‌نمایش به‌روزشده است.';
}

function getPreviewState(project: Project) {
  if (project.runtimeStatus === 'RUNNING' && project.previewUrl) {
    return 'running';
  }

  if (project.buildStatus === 'INSTALLING') {
    return 'Installing dependencies';
  }

  if (project.buildStatus === 'BUILDING') {
    return 'Building';
  }

  if (project.runtimeStatus === 'STARTING') {
    return 'Starting preview';
  }

  if (project.buildStatus === 'FAILED') {
    return 'Build failed';
  }

  if (project.runtimeStatus === 'CRASHED') {
    return 'Runtime crashed';
  }

  if (project.runtimeStatus === 'FAILED') {
    return 'Runtime failed';
  }

  return 'No preview available';
}

function previewStateLabel(state: string) {
  const labels: Record<string, string> = {
    'Installing dependencies': 'در حال نصب وابستگی‌ها',
    Building: 'در حال ساخت',
    'Starting preview': 'در حال راه‌اندازی پیش‌نمایش',
    'Build failed': 'ساخت ناموفق بود',
    'Runtime crashed': 'اجرای برنامه با خطا متوقف شد',
    'Runtime failed': 'اجرای برنامه ناموفق بود',
    'Preview loading failed': 'بارگذاری پیش‌نمایش ناموفق بود',
    'No preview available': 'پیش‌نمایشی در دسترس نیست',
  };
  return labels[state] ?? state;
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    RUNNING: 'در حال اجرا',
    QUEUED: 'در صف انتظار',
    COMPLETED: 'تکمیل شده',
    FAILED: 'ناموفق',
    INSTALLING: 'در حال نصب',
    BUILDING: 'در حال ساخت',
    SUCCESS: 'آماده',
    STARTING: 'در حال راه‌اندازی',
    STOPPED: 'متوقف شده',
    CRASHED: 'متوقف‌شده با خطا',
    READY: 'آماده',
    CREATING: 'در حال ایجاد',
    GENERATING: 'در حال تولید',
    PENDING: 'در انتظار',
    IDLE: 'بدون فعالیت',
  };

  return labels[status] ?? status.toLowerCase();
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString('fa-IR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function safeLog(value: string) {
  return value
    .replace(
      /((?:[A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|API[_-]?KEY|DATABASE_URL)[A-Z0-9_]*)\s*[=:]\s*)[^\s"']+/gi,
      '$1[redacted]'
    )
    .replace(
      /(authorization\s*:\s*bearer\s+)[^\s]+/gi,
      '$1[redacted]'
    )
    .replace(
      /((?:token|secret|password|api[_-]?key)\s*[=:]\s*)[^\s"']+/gi,
      '$1[redacted]'
    )
    .replace(
      /(?:\/(?:home|Users|tmp|var|workspace|workspaces|srv|app)\/[^\s:]+|[A-Z]:\\Users\\[^\s\\]+)/g,
      '[local path]'
    );
}
