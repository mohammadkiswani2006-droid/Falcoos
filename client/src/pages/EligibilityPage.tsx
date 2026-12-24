// Core Journey 3: "What can I take?"
// Shows allowed, conditional (prerequisite in progress), and not-allowed courses this term,
// where EVERY course has an explicit reason and a word-for-word source citation from registration-guide.md.
import { AlertCircle, ArrowRight, CheckCircle2, Clock, Lock, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CitationCard } from '../components/CitationCard';
import { CourseCover } from '../components/CourseCover';
import { Loading } from '../components/Loading';
import { ReviewList } from '../components/ReviewList';
import { pick } from '../lib/i18n';
import { useApi } from '../lib/api';
import type { Eligibility, EligibilityStatus } from '../lib/types';
import { useAppStore } from '../store/useAppStore';

export function EligibilityPage() {
  const { lang, plan, reviews } = useAppStore();
  const { data: all } = useApi<Eligibility[]>(plan?.confirmed ? '/eligibility' : null);
  const [filter, setFilter] = useState<'all' | 'allowed' | 'blocked' | 'passed'>('all');
  const [query, setQuery] = useState('');

  if (!plan?.confirmed) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-2xs">
        <Lock className="mx-auto h-10 w-10 text-sky-600" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">
          {lang === 'ar'
            ? 'يرجى رفع وتأكيد خطتك الدراسية أولاً'
            : 'Please upload and confirm your study plan first'}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {lang === 'ar'
            ? 'لا يستخدم النظام أي بيانات غير مؤكدة قبل مراجعتك واعتمادك في الخطوة 2.'
            : 'Nothing is used before you review and confirm your study plan in Step 2.'}
        </p>
        <Link
          to="/plan"
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#0E3D68] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#0A2E50]"
        >
          <span>{lang === 'ar' ? 'انتقل إلى رفع الخطة الدراسية' : 'Go to Upload Study Plan'}</span>
          <ArrowRight className="h-4 w-4 rtl:rotate-180" />
        </Link>
      </div>
    );
  }

  if (!all) return <Loading lang={lang} />;

  const counts = {
    allowed: all.filter((e) => e.status === 'allowed' || e.status === 'conditional').length,
    blocked: all.filter((e) => e.status === 'blocked').length,
    passed: all.filter((e) => e.status === 'passed' || e.status === 'in_progress').length,
  };

  const shown = all.filter((e) => {
    if (filter === 'allowed' && e.status !== 'allowed' && e.status !== 'conditional') return false;
    if (filter === 'blocked' && e.status !== 'blocked') return false;
    if (filter === 'passed' && e.status !== 'passed' && e.status !== 'in_progress') return false;
    if (query && !e.course.code.includes(query) && !e.course.name.includes(query)) return false;
    return true;
  });

  const statusBadge = (st: EligibilityStatus, isRetake: boolean) => {
    if (st === 'allowed')
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {isRetake
            ? lang === 'ar'
              ? 'مسموح (إعادة اختيارية)'
              : 'Allowed (Optional Retake)'
            : lang === 'ar'
              ? 'مسموح هذا الفصل'
              : 'Allowed This Term'}
        </span>
      );
    if (st === 'conditional')
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
          <AlertCircle className="h-3.5 w-3.5" />
          {lang === 'ar' ? 'مسموح بشرط النجاح في متطلبه الحالي' : 'Allowed Conditionally (IP Prereq)'}
        </span>
      );
    if (st === 'in_progress')
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-900">
          <Clock className="h-3.5 w-3.5" />
          {lang === 'ar' ? 'قيد الدراسة حالياً («تدرس»)' : 'Currently In Progress'}
        </span>
      );
    if (st === 'passed')
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
          <CheckCircle2 className="h-3.5 w-3.5 text-slate-500" />
          {lang === 'ar' ? 'منجزة (غير مسموح إعادتها)' : 'Completed (Cannot Repeat)'}
        </span>
      );
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800">
        <XCircle className="h-3.5 w-3.5" />
        {lang === 'ar' ? 'غير مسموح هذا الفصل' : 'Not Allowed This Term'}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-block rounded-full bg-[#C9E8FB] px-2.5 py-0.5 text-xs font-bold text-[#0E3D68]">
              {lang === 'ar' ? 'الرحلة الأساسية 3' : 'Core Journey 3'}
            </span>
            <h2 className="mt-1 text-xl font-bold text-slate-900">
              {lang === 'ar'
                ? 'ماذا أستطيع تسجيله هذا الفصل؟ (مع السبب والمصدر لكل مادة)'
                : 'What Can I Take This Term? (Every Course With Reason & Source)'}
            </h2>
          </div>
          <Link
            to="/schedule"
            className="inline-flex items-center gap-2 rounded-xl bg-[#0E3D68] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#0A2E50]"
          >
            <span>{lang === 'ar' ? 'انتقل لبناء الجدول الذكي' : 'Go to Build My Schedule'}</span>
            <ArrowRight className="h-4 w-4 rtl:rotate-180" />
          </Link>
        </div>

        {/* Filter Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 text-xs">
            <button
              onClick={() => setFilter('all')}
              className={`rounded-lg px-3 py-1.5 font-semibold cursor-pointer ${
                filter === 'all' ? 'bg-[#0E3D68] text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {lang === 'ar' ? `الكل (${all.length})` : `All (${all.length})`}
            </button>
            <button
              onClick={() => setFilter('allowed')}
              className={`rounded-lg px-3 py-1.5 font-semibold cursor-pointer ${
                filter === 'allowed' ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-800'
              }`}
            >
              {lang === 'ar' ? `المسموح (${counts.allowed})` : `Allowed (${counts.allowed})`}
            </button>
            <button
              onClick={() => setFilter('blocked')}
              className={`rounded-lg px-3 py-1.5 font-semibold cursor-pointer ${
                filter === 'blocked' ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-800'
              }`}
            >
              {lang === 'ar' ? `غير المسموح (${counts.blocked})` : `Not Allowed (${counts.blocked})`}
            </button>
            <button
              onClick={() => setFilter('passed')}
              className={`rounded-lg px-3 py-1.5 font-semibold cursor-pointer ${
                filter === 'passed' ? 'bg-slate-700 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {lang === 'ar' ? `المنجزة / قيد الدراسة (${counts.passed})` : `Passed / In Progress (${counts.passed})`}
            </button>
          </div>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={lang === 'ar' ? 'ابحث باسم المادة أو رمزها...' : 'Search course name or code...'}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-[#0E3D68] focus:outline-none"
          />
        </div>
      </div>

      {/* Course Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {shown.map((el) => {
          // Deduplicate citations per card so quotes are crisp and readable
          const seenArticles = new Set<string>();
          const uniqueCitations = el.reasons
            .map((r) => r.citation)
            .filter((c): c is NonNullable<typeof c> => {
              if (!c) return false;
              const k = `${c.article}:${c.quote ?? ''}`;
              if (seenArticles.has(k)) return false;
              seenArticles.add(k);
              return true;
            });

          return (
            <div
              key={el.course.code}
              className={`overflow-hidden rounded-2xl border bg-white shadow-[0_1px_4px_rgba(15,23,42,0.03)] ${
                el.status === 'allowed'
                  ? 'border-sky-200'
                  : el.status === 'conditional'
                    ? 'border-amber-300'
                    : el.status === 'blocked'
                      ? 'border-rose-200'
                      : 'border-slate-200/80'
              }`}
            >
              <CourseCover
                name={el.course.name}
                code={el.course.code}
                badge={`${el.course.credits} ${lang === 'ar' ? 'ساعات' : 'cr'}`}
                height="h-20"
              />
              <div className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-slate-500">{el.course.code}</span>
                    {el.course.difficulty != null && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                          el.course.difficulty >= 4
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-[#EBF3F8] text-slate-700'
                        }`}
                      >
                        {lang === 'ar' ? `صعوبة ${el.course.difficulty}/5` : `Diff ${el.course.difficulty}/5`}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1 font-bold text-base text-slate-900">{el.course.name}</h3>
                </div>
                {statusBadge(el.status, el.isRetake)}
              </div>

              {/* Reasons list */}
              <ul className="mt-3 space-y-1.5 text-xs">
                {el.reasons.map((r, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span
                      className={`mt-0.5 rounded px-1.5 py-0.2 font-mono text-[10px] font-bold ${
                        r.ok ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {r.rule === 'DATA' ? (lang === 'ar' ? 'بيانات' : 'Data') : r.rule}
                    </span>
                    <span className="text-slate-700 leading-relaxed">{pick(r.message, lang)}</span>
                  </li>
                ))}
              </ul>

              {/* Verbatim guide citations */}
              <div className="mt-2 space-y-1.5">
                {uniqueCitations.slice(0, 2).map((c, idx) => (
                  <CitationCard key={idx} citation={c} lang={lang} compact />
                ))}
              </div>
              <ReviewList reviews={reviews.filter((r) => r.courseCode === el.course.code)} lang={lang} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
