// Ascend-inspired application shell: clean white sidebar + crisp top bar + soft ice-blue canvas.
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  Database,
  FileSpreadsheet,
  GitBranch,
  Globe,
  HelpCircle,
  Home,
  LogOut,
  Menu,
  Moon,
  ShieldCheck,
  Star,
  Sun,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { CitationCard } from './CitationCard';
import { pick } from '../lib/i18n';
import type { Role } from '../lib/types';
import { useAppStore } from '../store/useAppStore';

export function AppLayout({ children }: { children: ReactNode }) {
  const { lang, setLang, theme, toggleTheme, me, dataset, plan, schedules, notice, clearNotice, logout, deletePlan } = useAppStore();

  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  if (!me) return null;

  const record = plan?.confirmed ? plan.record : null;
  const pending = me.role === 'advisor' ? schedules.filter((s) => s.advisorStatus === 'pending').length : 0;

  const items: { to: string; end?: boolean; icon: typeof Home; label: { ar: string; en: string }; roles: Role[]; dot?: boolean; badge?: string }[] = [
    { to: '/', end: true, icon: Home, label: { ar: 'الرئيسية', en: 'Home' }, roles: ['student'] },
    { to: '/plan', icon: FileSpreadsheet, label: { ar: 'الخطة الدراسية', en: 'Study Plan' }, roles: ['student'], dot: !!record },
    { to: '/eligible', icon: BookOpen, label: { ar: 'المواد المتاحة', en: 'Courses' }, roles: ['student'] },
    { to: '/schedule', end: true, icon: CalendarDays, label: { ar: 'ابْنِ جدولي', en: 'Timetable' }, roles: ['student'] },
    { to: '/what-if', icon: GitBranch, label: { ar: 'ماذا لو؟', en: 'What If?' }, roles: ['student'] },
    { to: '/advisor', icon: UserCheck, label: { ar: 'طلبات المراجعة', en: 'Reviews' }, roles: ['advisor'], badge: pending ? String(pending) : undefined },
    { to: '/admin', icon: Database, label: { ar: 'بيانات التسجيل', en: 'Term Data' }, roles: ['admin'] },
  ];
  const primaryNav = items.filter((i) => i.roles.includes(me.role));
  const secondaryNav: Omit<(typeof items)[number], 'roles'>[] = [
    { to: '/reviews', icon: Star, label: { ar: 'تقييم المواد', en: 'Course Reviews' } },
    { to: '/qa', icon: HelpCircle, label: { ar: 'اسأل الدليل', en: 'Help & Guide' } },
  ];

  const links = (list: typeof secondaryNav) =>
    list.map((item) => {
      const Icon = item.icon;
      return (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          onClick={() => setMobileNavOpen(false)}
          className={({ isActive }) =>
            `flex items-center justify-between rounded-xl px-3.5 py-2.5 text-[13px] transition ${
              isActive
                ? 'bg-[#C9E8FB] text-[#0E3D68] font-bold'
                : 'text-slate-600 font-medium hover:bg-[#F1F7FB] hover:text-slate-900'
            }`
          }
        >
          <span className="flex items-center gap-3">
            <Icon className="h-[18px] w-[18px] shrink-0" />
            <span>{pick(item.label, lang)}</span>
          </span>
          {item.badge && (
            <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
              {item.badge}
            </span>
          )}
          {item.dot && (
            <span className="h-2 w-2 rounded-full bg-emerald-500" title="Confirmed" />
          )}
        </NavLink>
      );
    });

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white px-3.5 py-5">
      <div>
        {/* Primary navigation */}
        <nav className="space-y-1">
          {links(primaryNav)}
        </nav>

        <div className="my-5 border-t border-slate-100" />

        {/* Secondary navigation */}
        <nav className="space-y-1">
          {links(secondaryNav)}

          <button
            onClick={() => {
              setMobileNavOpen(false);
              setPrivacyOpen(true);
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-medium text-slate-600 hover:bg-[#F1F7FB] hover:text-slate-900 transition cursor-pointer"
          >
            <ShieldCheck className="h-[18px] w-[18px] shrink-0 text-emerald-600" />
            <span>{lang === 'ar' ? 'الخصوصية (المادة 20)' : 'Privacy'}</span>
          </button>
        </nav>

        {/* Quick status card inside sidebar when student has confirmed plan */}
        {record && (
          <div className="mt-6 rounded-2xl bg-[#EBF3F8] p-3.5 text-xs">
            <div className="flex items-center justify-between text-slate-500">
              <span>{lang === 'ar' ? 'المعدل التراكمي' : 'Current GPA'}</span>
              <span className={`font-bold ${record.probation ? 'text-rose-600' : 'text-[#0E3D68]'}`}>
                {record.gpa?.toFixed(2) ?? '—'}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-slate-500">
              <span>{lang === 'ar' ? 'الساعات المنجزة' : 'Completed'}</span>
              <span className="font-bold text-slate-800">
                {record.completedHours}/{record.planHours}
              </span>
            </div>
            {record.probation && (
              <div className="mt-2 flex items-center gap-1 rounded-lg bg-rose-100 px-2 py-1 text-[10px] font-bold text-rose-800">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                <span>{lang === 'ar' ? 'إنذار أكاديمي (حد 12 س)' : 'Probation (max 12 cr)'}</span>
              </div>
            )}
            <button
              onClick={() => {
                if (
                  window.confirm(
                    lang === 'ar'
                      ? 'حذف خطتك الدراسية وجداولك المحفوظة (وفق المادة 20)؟'
                      : 'Delete your uploaded study plan and saved schedules (Article 20)?',
                  )
                ) {
                  deletePlan();
                }
              }}
              className="mt-2.5 flex w-full items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
              <span>{lang === 'ar' ? 'حذف خطتي (م20)' : 'Delete Plan (Art. 20)'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Footer note */}
      <div className="pt-4 border-t border-slate-100 text-[11px] text-slate-400 leading-relaxed">
        <div className="font-semibold text-slate-500">© 2026 Falcoos · Northfield</div>
        <div className="mt-0.5">
          {lang === 'ar'
            ? 'أداة استشارية فقط ولا تسجّل المواد فعلياً (المادة 19).'
            : 'Advisory only — never registers courses (Art. 19).'}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Bar (Ascend crisp white bar) */}
      <header className="sticky top-0 z-30 h-16 border-b border-slate-200/80 bg-white/95 backdrop-blur-xs">
        <div className="flex h-full items-center justify-between px-4 lg:px-6">
          {/* Brand + Mobile Menu */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileNavOpen(!mobileNavOpen)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden cursor-pointer"
              aria-label="Menu"
            >
              {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <NavLink to="/" className="flex items-center gap-2.5">
              {/* Ascend-inspired geometric open-book / wings logo mark */}
              <svg className="h-8 w-8 shrink-0" viewBox="0 0 36 36" fill="none">
                <path d="M5 10L16 15V29L5 24V10Z" fill="#7CC4FA" />
                <path d="M31 10L20 15V29L31 24V10Z" fill="#0E3D68" />
                <path d="M18 6L24 12L18 15L12 12L18 6Z" fill="#38BDF8" />
              </svg>
              <div className="flex flex-col">
                <span className="text-lg font-bold tracking-tight text-[#0E3D68] leading-none">
                  Falcoos
                </span>
                <span className="text-[10px] font-medium text-slate-400 mt-0.5 hidden sm:block">
                  {lang === 'ar'
                    ? `المرشد الذكي · فصل ${dataset?.term ?? ''}`
                    : `Smart Advisor · Term ${dataset?.term ?? ''}`}
                </span>
              </div>
            </NavLink>
          </div>

          {/* Right/End Toolbar (Theme, Lang, Session) */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Dark / Light Mode Toggle */}
            <button
              onClick={toggleTheme}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-[#F1F7FB] transition cursor-pointer"
              title={
                theme === 'dark'
                  ? lang === 'ar'
                    ? 'التبديل للوضع الفاتح'
                    : 'Switch to light mode'
                  : lang === 'ar'
                    ? 'التبديل للوضع الداكن'
                    : 'Switch to dark mode'
              }
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-[#0E3D68]" />
              )}
            </button>

            {/* Language Toggle */}
            <button
              onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#F1F7FB] cursor-pointer"
              title="Switch language"
            >
              <Globe className="h-3.5 w-3.5 text-[#0E3D68]" />
              <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>

            <span className="hidden sm:block text-xs font-semibold text-slate-700">{pick(me.pseudonym, lang)}</span>
            <button
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5 rtl:rotate-180" />
              <span>{lang === 'ar' ? 'خروج' : 'Sign out'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Body: Fixed Sidebar + Soft Sky-Tinted Main Workspace */}
      <div className="flex flex-1">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-60 shrink-0 border-e border-slate-200/80 bg-white">
          <div className="sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto">{SidebarContent}</div>
        </aside>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div className="w-64 bg-white shadow-xl">{SidebarContent}</div>
            <div
              className="flex-1 bg-slate-900/30 backdrop-blur-[1px]"
              onClick={() => setMobileNavOpen(false)}
            />
          </div>
        )}

        {/* Main Content Canvas */}
        <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            {notice && (
              <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-semibold text-rose-900">
                <span>{notice}</span>
                <button onClick={clearNotice} aria-label={lang === 'ar' ? 'إغلاق' : 'Close'} className="cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            {children}
          </div>
        </main>
      </div>

      {/* Privacy & Outbound Request Inspector Modal */}
      {privacyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl border border-slate-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-bold text-lg text-slate-900">
                    {lang === 'ar'
                      ? 'خصوصية بياناتك (المادة 20)'
                      : 'Your data (Article 20)'}
                  </h2>
                </div>
              </div>
              <button
                onClick={() => setPrivacyOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <ul className="mt-4 list-disc space-y-2 ps-5 text-xs leading-relaxed text-slate-700">
              {(lang === 'ar'
                ? [
                    'قد يقرأ نموذج ذكاء اصطناعي (Google Gemini) نص طلب الجدول فقط، بعد إخفاء الاسم المعرَّف به والأرقام الطويلة. لا تصله الخطة ولا العلامات، والقواعد والجداول كلها على سيرفر المشروع.',
                    'نحفظ من الخطة المواد والعلامات والمعدل والساعات فقط. الاسم والرقم الجامعي لا يحفظان.',
                    'كل طالب يرى بياناته فقط، والسيرفر هو الذي يتحقق من ذلك في كل طلب.',
                    'المرشد يرى الجدول فقط بعد أن يطلب الطالب مراجعته.',
                  ]
                : [
                    'An AI model (Google Gemini) may read only the text of a schedule request, after an introduced name and long numbers are hidden. It never gets the plan or grades. Rules and schedules run on the project server.',
                    'From the plan only courses, grades, GPA and hours are stored. The name and university number are not.',
                    'Each student sees only their own data, and the server checks this on every request.',
                    'The advisor sees a schedule only after its owner asks for a review.',
                  ]
              ).map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            {dataset?.quotes.Privacy && <div className="mt-4"><CitationCard citation={dataset.quotes.Privacy} lang={lang} /></div>}
          </div>
        </div>
      )}
    </div>
  );
}
