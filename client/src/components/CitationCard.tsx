// Displays an exact word-for-word citation from registration-guide.md with article & page number.
import { BookOpen } from 'lucide-react';
import type { Lang } from '../lib/i18n';
import type { Citation } from '../lib/types';

export function CitationCard({ citation, lang, compact = false }: { citation: Citation; lang: Lang; compact?: boolean }) {
  const artLabel =
    lang === 'ar'
      ? `دليل التسجيل · المادة ${citation.article}${citation.page ? ` (ص ${citation.page})` : ''} — ${citation.title}`
      : `Registration Guide · Article ${citation.article}${citation.page ? ` (p. ${citation.page})` : ''} — ${citation.title}`;

  if (compact) {
    return (
      <div className="mt-1.5 rounded-xl border border-sky-200/70 bg-[#EEF7FD] px-3 py-2 text-xs text-slate-700">
        <div className="flex items-center gap-1.5 font-semibold text-[#0E3D68]">
          <BookOpen className="h-3.5 w-3.5 shrink-0 text-sky-600" />
          <span>{artLabel}</span>
        </div>
        {citation.quote && (
          <blockquote dir="rtl" className="mt-1 border-s-2 border-sky-400 ps-2 text-slate-700 italic">
            «{citation.quote}»
          </blockquote>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-sky-200/80 bg-[#EEF7FD] p-3.5 text-sm">
      <div className="flex items-center gap-2 font-semibold text-[#0E3D68]">
        <BookOpen className="h-4 w-4 shrink-0 text-sky-600" />
        <span>{artLabel}</span>
      </div>
      {citation.quote ? (
        <blockquote dir="rtl" className="mt-1.5 border-s-3 border-sky-500 ps-3 text-slate-800 leading-relaxed">
          «{citation.quote}»
        </blockquote>
      ) : (
        <p className="mt-1 text-xs text-slate-500">
          {lang === 'ar' ? 'لا يوجد اقتباس نصي مباشر في النسخة المرفوعة.' : 'No verbatim quote in the uploaded guide.'}
        </p>
      )}
    </div>
  );
}
