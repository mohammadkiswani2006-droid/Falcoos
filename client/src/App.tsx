import { Loader2 } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { AdminDataPage } from './pages/AdminDataPage';
import { CourseReviewsPage } from './pages/CourseReviewsPage';
import { DirectSchedulePage } from './pages/DirectSchedulePage';
import { EligibilityPage } from './pages/EligibilityPage';
import { GuideQaPage } from './pages/GuideQaPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { PlanUploadPage } from './pages/PlanUploadPage';
import { ScheduleBuilderPage } from './pages/ScheduleBuilderPage';
import { UnionAdvisorPage } from './pages/UnionAdvisorPage';
import { WhatIfPage } from './pages/WhatIfPage';
import { useAppStore } from './store/useAppStore';

const START = { student: '/', admin: '/admin', advisor: '/advisor' } as const;

export function App() {
  const { lang, theme, status, me, refresh } = useAppStore();

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="h-8 w-8 animate-spin text-[#0E3D68]" />
        <span className="text-sm font-semibold">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</span>
      </div>
    );
  }
  if (status === 'offline') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-4 text-center">
        <p className="text-sm font-semibold text-slate-800">
          {lang === 'ar' ? 'السيرفر لا يرد. تأكد أنه يعمل ثم حاول مرة أخرى.' : 'The server is not responding. Check that it is running and try again.'}
        </p>
        <button onClick={refresh} className="rounded-xl bg-[#0E3D68] px-4 py-2 text-xs font-bold text-white cursor-pointer">
          {lang === 'ar' ? 'حاول مرة أخرى' : 'Try again'}
        </button>
      </div>
    );
  }
  if (!me) return <LoginPage />;

  // The server refuses these requests for other roles anyway. This only avoids showing an empty page.
  const only = (role: keyof typeof START, page: ReactNode) => (me.role === role ? page : <Navigate to={START[me.role]} replace />);

  return (
    <BrowserRouter>
      <AppLayout>
        <Routes>
          <Route path="/" element={only('student', <HomePage />)} />
          <Route path="/plan" element={only('student', <PlanUploadPage />)} />
          <Route path="/eligible" element={only('student', <EligibilityPage />)} />
          <Route path="/schedule" element={only('student', <ScheduleBuilderPage />)} />
          <Route path="/what-if" element={only('student', <WhatIfPage />)} />
          <Route path="/advisor" element={only('advisor', <UnionAdvisorPage />)} />
          <Route path="/reviews" element={<CourseReviewsPage />} />
          <Route path="/schedule/:scheduleId" element={<DirectSchedulePage />} />
          <Route path="/admin" element={only('admin', <AdminDataPage />)} />
          <Route path="/qa" element={<GuideQaPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppLayout>
    </BrowserRouter>
  );
}
