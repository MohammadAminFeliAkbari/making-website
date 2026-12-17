import type { Metadata } from 'next';
import './globals.css';
import './preview.css';
import './workspace.css';
import './home.css';
import './admin.css';

export const metadata: Metadata = { title: 'Forma — سازنده وب‌سایت با هوش مصنوعی', description: 'وب‌سایت بعدی خود را با هوش مصنوعی طراحی و تولید کنید.' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="fa" dir="rtl"><body>{children}</body></html>;
}
