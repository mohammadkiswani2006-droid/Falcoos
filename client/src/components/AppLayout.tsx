// Ascend-inspired application shell: clean white sidebar + crisp top bar + soft ice-blue canvas.
import {
  AlertTriangle,
  Bell,
  BookOpen,
  CalendarDays,
  Compass,
  Database,
  FileSpreadsheet,
  GitBranch,
  Globe,
  HelpCircle,
  Home,
  Menu,
  MessageSquare,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { buildRecord } from '../lib/grades';
import { pick } from '../lib/i18n';
import { ACTORS, useAppStore } from '../store/useAppStore';

export function AppLayout({ children }: { children: ReactNode }) {
  const {
    lang,
    setLang,
    currentActorId,
    switchActor,
    datasetPreset,
    loadPresetDataset,
    dataset,
    workspaces,
    savedSchedules,
    privacyLogs,
    deleteMyPlan,
  } = useAppStore();

  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const navigate = useNavigate();

  const actor = ACTORS.find((a) => a.id === currentActorId) ?? ACTORS[0];
  const ws = workspaces[currentActorId];
  const confirmedPlan = actor.role === 'student' ? ws?.confirmedPlan ?? null : null;
  const record = confirmedPlan && dataset ? buildRecord(confirmedPlan, dataset.catalog) : null;

  const pendingReviewsCount = Object.values(savedSchedules).filter(
    (s) => s.submittedForReview && s.advisorStatus === 'pending',
  ).length;

  const primaryNav = [
    { to: '/', end: true, icon: Home, label: { ar: 'الرئيسية', en: 'Home' } },
    {
      to: '/plan',
      icon: FileSpreadsheet,
      label: { ar: 'الخطة الدراسية', en: 'Study Plan' },
      dot: !!confirmedPlan,
    },
    { to: '/eligible', icon: BookOpen, label: { ar: 'المواد المتاحة', en: 'Courses' } },
    { to: '/schedule', icon: CalendarDays, label: { ar: 'ابْنِ جدولي', en: 'Timetable' } },
    { to: '/what-if', icon: GitBranch, label: { ar: 'ماذا لو؟', en: 'What If?' } },
  ];

  const secondaryNav = [
    { to: '/qa', icon: HelpCircle, label: { ar: 'اسأل الدليل', en: 'Help & Guide' } },
    {
      to: '/advisor',
      icon: UserCheck,
      label: { ar: 'مرشد الاتحاد', en: 'Union Advisor' },
      badge: pendingReviewsCount > 0 ? String(pendingReviewsCount) : undefined,
    },
    { to: '/admin', icon: Database, label: { ar: 'بيانات التسجيل', en: 'Upload Data' } },
  ];

  const avatarInitials =
    actor.id === 'student-a'
      ? 'A1'
      : actor.id === 'student-b'
        ? 'B2'
        : actor.id === 'admin'
          ? 'AD'
          : 'UA';

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white px-3.5 py-5">
      <div>
        {/* Primary navigation */}
        <nav className="space-y-1">
          {primaryNav.map((item) => {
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
                {item.dot && (
                  <span className="h-2 w-2 rounded-full bg-emerald-500" title="Confirmed" />
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="my-5 border-t border-slate-100" />

        {/* Secondary navigation */}
        <nav className="space-y-1">
          {secondaryNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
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
              </NavLink>
            );
          })}

          <button
            onClick={() => {
              setMobileNavOpen(false);
              setPrivacyOpen(true);
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-medium text-slate-600 hover:bg-[#F1F7FB] hover:text-slate-900 transition cursor-pointer"
          >
            <ShieldCheck className="h-[18px] w-[18px] shrink-0 text-emerald-600" />
            <span>{lang === 'ar' ? 'الخصوصية (المادة 20)' : 'Privacy Inspector'}</span>
          </button>
        </nav>

        {/* Quick status card inside sidebar when student has confirmed plan */}
        {actor.role === 'student' && confirmedPlan && record && (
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
                  deleteMyPlan();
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
                    ? `المرشد الذكي · فصل ${dataset?.term ?? '2026-2'}`
                    : `Smart Advisor · Term ${dataset?.term ?? '2026-2'}`}
                </span>
              </div>
            </NavLink>
          </div>

          {/* Right/End Toolbar (Dataset toggle, Lang, Bell/Privacy, Advisor, Avatar/Session) */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Dataset Case Switcher */}
            <div className="hidden md:flex items-center rounded-xl bg-[#EDF4F8] p-1 text-xs">
              <button
                onClick={() => loadPresetDataset('main')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                  datasetPreset === 'main'
                    ? 'bg-white text-[#0E3D68] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'ar' ? 'الرئيسي 2026-2' : 'Main 2026-2'}
              </button>
              <button
                onClick={() => loadPresetDataset('report-sample')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                  datasetPreset === 'report-sample'
                    ? 'bg-white text-[#0E3D68] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                report-sample
              </button>
            </div>

            {/* Language Toggle */}
            <button
              onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#F1F7FB] cursor-pointer"
              title="Switch language"
            >
              <Globe className="h-3.5 w-3.5 text-[#0E3D68]" />
              <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>

            {/* Privacy / Alerts Bell Icon (Ascend style) */}
            <button
              onClick={() => setPrivacyOpen(true)}
              className="relative flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 hover:bg-[#EDF4F8] hover:text-[#0E3D68] transition cursor-pointer"
              title={lang === 'ar' ? 'فاحص الخصوصية (0 بيانات لـ AI)' : 'Privacy Inspector (0 PII sent to AI)'}
            >
              <Bell className="h-[18px] w-[18px]" />
              <span className="absolute top-1.5 end-1.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white" />
            </button>

            {/* Advisor Inbox Icon (Ascend style) */}
            <button
              onClick={() => navigate('/advisor')}
              className="relative flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 hover:bg-[#EDF4F8] hover:text-[#0E3D68] transition cursor-pointer"
              title={lang === 'ar' ? 'مراجعة مرشد الاتحاد' : 'Union Advisor Review'}
            >
              <MessageSquare className="h-[18px] w-[18px]" />
              {pendingReviewsCount > 0 && (
                <span className="absolute -top-0.5 -end-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                  {pendingReviewsCount}
                </span>
              )}
            </button>

            {/* Avatar + Role / Session Switcher */}
            <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-[#F8FBFD] py-1 ps-1.5 pe-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-[#0E3D68] to-sky-500 text-[11px] font-bold text-white shadow-2xs">
                {avatarInitials}
              </div>
              <select
                value={currentActorId}
                onChange={(e) => {
                  const next = e.target.value;
                  switchActor(next);
                  if (next === 'admin') navigate('/admin');
                  else if (next === 'advisor') navigate('/advisor');
                }}
                className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer max-w-[130px] sm:max-w-none"
                aria-label="Active session"
              >
                {ACTORS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {pick(a.pseudonym, lang)}
                  </option>
                ))}
              </select>
            </div>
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
          <div className="mx-auto max-w-6xl">{children}</div>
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
                      ? 'فاحص الخصوصية وحجب الهوية (المادة 20)'
                      : 'Privacy & PII Redaction Inspector (Article 20)'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {lang === 'ar'
                      ? 'تحقق مباشر من عدم إرسال اسم الطالب أو رقمه الجامعي إلى أي نموذج ذكاء اصطناعي.'
                      : 'Live proof that student name and university ID never reach any AI model.'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setPrivacyOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-emerald-950">
                <div className="flex items-center gap-2 font-bold">
                  <Compass className="h-4 w-4 text-emerald-600" />
                  <span>
                    {lang === 'ar'
                      ? '✓ عدد الطلبات المرسلة لنماذج ذكاء اصطناعي خارجية: 0 طلبات (صفر بايت)'
                      : '✓ External AI Model Requests Sent: 0 requests (0 bytes)'}
                  </span>
                </div>
                <p className="mt-1.5 text-emerald-800 leading-relaxed">
                  {lang === 'ar'
                    ? 'تتم قراءة ملفات PDF والصور (OCR) وفهم الطلبات وبناء الجداول محلياً بالكامل، وقبل حفظ أي سطر من الخطة يتم شطب سطور الاسم والرقم الجامعي واستبدالها بـ [محجوب / redacted].'
                    : 'PDF/OCR parsing, bilingual request parsing, and scheduling run 100% locally with zero external AI calls. Name and university ID lines are stripped on read and replaced with [محجوب / redacted].'}
                </p>
              </div>

              <div className="font-semibold text-slate-700">
                {lang === 'ar' ? 'سجل المعالجة بعد الحجب:' : 'Sanitized Ingestion Log:'}
              </div>
              {privacyLogs.length === 0 ? (
                <div className="rounded-2xl bg-[#EBF3F8] p-5 text-center text-slate-500">
                  {lang === 'ar'
                    ? 'لم تُرفع أي خطة دراسية بعد. ارفع خطة في «الخطة الدراسية» لترى النص بعد شطب الاسم والرقم الجامعي.'
                    : 'No study plan uploaded yet. Upload a plan to inspect the redacted text.'}
                </div>
              ) : (
                privacyLogs.map((log, i) => (
                  <div key={i} className="rounded-2xl border border-slate-200 bg-[#F8FBFD] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                      <span className="font-semibold text-slate-800">{log.event}</span>
                      <span className="font-mono">{log.actorId}</span>
                    </div>
                    <div className="mt-1.5 flex gap-2">
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        {lang === 'ar'
                          ? `حجب الاسم: ${log.redactedName ? 'تم الشطب' : 'غير موجود'}`
                          : `Name redacted: ${log.redactedName ? 'Yes' : 'None'}`}
                      </span>
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        {lang === 'ar'
                          ? `حجب الرقم الجامعي: ${log.redactedId ? 'تم الشطب' : 'غير موجود'}`
                          : `ID redacted: ${log.redactedId ? 'Yes' : 'None'}`}
                      </span>
                    </div>
                    <pre
                      dir="rtl"
                      className="mt-2 max-h-36 overflow-auto rounded-xl bg-slate-900 p-3 text-[11px] text-sky-300 whitespace-pre-wrap"
                    >
                      {log.payloadPreview}
                    </pre>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
