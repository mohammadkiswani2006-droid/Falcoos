// What the union advisors wrote about one course. It is an opinion, so it looks different from the guide quotes.
import { Star } from 'lucide-react';
import type { Lang } from '../lib/i18n';
import type { CourseReview } from '../lib/types';

export function Stars({ value, lang }: { value: number; lang: Lang }) {
  return (
    <span
      role="img"
      aria-label={lang === 'ar' ? `${value} من 5 نجوم` : `${value} of 5 stars`}
      className="inline-flex shrink-0"
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`h-3.5 w-3.5 ${n <= value ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
      ))}
    </span>
  );
}

export function ReviewList({ reviews, lang }: { reviews: CourseReview[]; lang: Lang }) {
  if (reviews.length === 0) return null;
  return (
    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
      <p className="text-[11px] font-bold text-amber-900">
        {lang === 'ar' ? 'رأي مرشدي الاتحاد (ليس من دليل التسجيل)' : 'Union advisors’ opinion (not from the guide)'}
      </p>
      <ul className="mt-2 space-y-2">
        {reviews.map((r) => (
          <li key={r.authorId} className="text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-900 break-words min-w-0">{r.authorName}</span>
              <Stars value={r.stars} lang={lang} />
            </div>
            <p dir="auto" className="mt-0.5 whitespace-pre-line break-words leading-relaxed text-slate-700">{r.comment}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
