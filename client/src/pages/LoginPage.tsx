import { LogIn, Moon, Sun } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAppStore } from '../store/useAppStore';

export function LoginPage() {
  const { lang, setLang, theme, toggleTheme, login } = useAppStore();
  const [id, setId] = useState('');
  const [password, setPassword] = useState('');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const ar = lang === 'ar';
  const field = 'mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-[#0E3D68] focus:outline-none';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const ok = await login(id.trim(), password);
    setFailed(!ok);
    setBusy(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#EDF4F8] p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex items-start justify-between gap-2">
          <h1 className="text-xl font-bold text-[#0E3D68]">{ar ? 'المرشد الذكي للتسجيل' : 'Smart Registration Advisor'}</h1>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5 text-[#0E3D68]" />}
            </button>
            <button type="button" onClick={() => setLang(ar ? 'en' : 'ar')} className="text-xs font-semibold text-slate-600 cursor-pointer">
              {ar ? 'EN' : 'عربي'}
            </button>
          </div>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          {ar ? 'دخول الطلاب ومسؤول التسجيل ومرشد الاتحاد' : 'For students, the registration admin and the union advisor'}
        </p>
        <label className="mt-5 block text-xs font-semibold text-slate-700">
          {ar ? 'اسم المستخدم' : 'User name'}
          <input value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" required autoFocus dir="ltr" className={field} />
        </label>
        <label className="mt-3 block text-xs font-semibold text-slate-700">
          {ar ? 'كلمة المرور' : 'Password'}
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required dir="ltr" className={field} />
        </label>
        {failed && (
          <p role="alert" className="mt-3 text-xs font-semibold text-rose-700">
            {ar ? 'اسم المستخدم أو كلمة المرور غير صحيحة.' : 'Wrong user name or password.'}
          </p>
        )}
        <button disabled={busy} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E3D68] py-2.5 text-sm font-bold text-white hover:bg-[#0A2E50] disabled:opacity-60 cursor-pointer">
          <LogIn className="h-4 w-4" />
          {ar ? 'دخول' : 'Sign in'}
        </button>
      </form>
    </main>
  );
}
