'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LoaderCircle, Sparkles } from 'lucide-react';
import { projectsApi, tokenStore } from '@/lib/api';

const promptKey = 'forma.pendingPrompt';

export function CreateFromPrompt() {
  const router = useRouter();
  const [message, setMessage] = useState('در حال آماده‌سازی پروژه…');
  const [error, setError] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    if (!tokenStore.get()) {
      router.replace('/auth/login?next=%2Fcreate');
      return;
    }
    const prompt = sessionStorage.getItem(promptKey)?.trim() || '';
    if (!prompt) {
      router.replace('/');
      return;
    }
    started.current = true;
    async function create() {
      try {
        setMessage('در حال ساخت پروژه…');
        const name = prompt.slice(0, 80).split(/[.!?\n]/)[0].trim() || 'وب‌سایت من';
        const project = await projectsApi.create(name.slice(0, 100));
        setMessage('در حال ارسال ایده شما به هوش مصنوعی…');
        await projectsApi.generate(project.id, prompt);
        sessionStorage.removeItem(promptKey);
        router.replace(`/project/${project.id}`);
      } catch (cause) {
        setError((cause as Error).message || 'ساخت پروژه ممکن نیست.');
      }
    }
    void create();
  }, [router]);

  return <main className="creation-state">
    {error ? <div role="alert"><span className="home-icon"><Sparkles size={20}/></span><h1>شروع پروژه ممکن نیست</h1><p>{error}</p><button className="home-button primary" onClick={() => router.push('/')}>بازگشت به خانه</button></div> : <><LoaderCircle className="spin" size={24}/><h1>{message}</h1><p>به‌محض آماده شدن، فضای کاری شما باز می‌شود.</p></>}
  </main>;
}
