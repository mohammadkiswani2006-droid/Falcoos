// Everyone reads the union advisors' reviews here. An advisor also writes, changes or deletes their own.
import { Pencil, Star, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ReviewList } from '../components/ReviewList';
import type { Lang } from '../lib/i18n';
import type { Course, CourseReview } from '../lib/types';
import { useAppStore } from '../store/useAppStore';

export function CourseReviewsPage() {
  const { lang, me, dataset, reviews } = useAppStore();
  const [query, setQuery] = useState('');
  const [onlyReviewed, setOnlyReviewed] = useState(me?.role !== 'advisor');
  const [editing, setEditing] = useState<string | null>(null);

  if (!dataset || !me) return null;
  const isAdvisor = me.role === 'advisor';
  const mine = reviews.filter((r) => r.authorId === me.id);
  const shown = dataset.catalog.filter(
    (c) =>
      (c.code.includes(query.trim()) || c.name.includes(query.trim())) &&
      (!onlyReviewed || reviews.some((r) => r.courseCode === c.code)),
  );

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <h2 className="text-xl font-bold text-slate-900">{lang === 'ar' ? 'تقييم المواد' : 'Course Reviews'}</h2>
        <p className="mt-1 text-sm text-slate-600">
          {isAdvisor
            ? lang === 'ar'
              ? 'قيّم أي مادة واكتب تعليقك واسمك. يظهر التقييم لكل الطلاب، فلا تذكر اسم أي طالب.'
              : 'Rate any course with a comment and your name. Every student sees it, so do not name a student.'
            : lang === 'ar'
              ? 'رأي مرشدي اتحاد الطلبة في المواد. لا يؤثر على القواعد ولا على الجداول المقترحة.'
              : 'What the student union advisors think of the courses. It does not affect the rules or the suggested schedules.'}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={lang === 'ar' ? 'ابحث عن مادة' : 'Search courses'}
            placeholder={lang === 'ar' ? 'ابحث باسم المادة أو رمزها...' : 'Search course name or code...'}
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
          />
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input type="checkbox" checked={onlyReviewed} onChange={(e) => setOnlyReviewed(e.target.checked)} />
            {lang === 'ar' ? 'المواد المقيّمة فقط' : 'Reviewed courses only'}
          </label>
        </div>
      </div>

      {shown.length === 0 && (
        <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          {query.trim()
            ? lang === 'ar' ? 'لا توجد مادة بهذا البحث.' : 'No course matches this search.'
            : lang === 'ar' ? 'لم يقيّم المرشدون أي مادة بعد.' : 'The advisors have not reviewed any course yet.'}
        </p>
      )}

      <div className="grid items-start gap-4 md:grid-cols-2">
        {shown.map((course) => {
          const own = mine.find((r) => r.courseCode === course.code);
          return (
            <div key={course.code} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="font-mono text-xs text-slate-500">{course.code}</span>
                  <h3 className="font-bold text-sm text-slate-900">{course.name}</h3>
                </div>
                {isAdvisor && editing !== course.code && (
                  <button
                    onClick={() => setEditing(course.code)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#0E3D68] hover:bg-[#F1F7FB] cursor-pointer"
                  >
                    {own ? <Pencil className="h-3.5 w-3.5" /> : <Star className="h-3.5 w-3.5" />}
                    {own ? (lang === 'ar' ? 'عدّل تقييمك' : 'Edit yours') : lang === 'ar' ? 'قيّم' : 'Review'}
                  </button>
                )}
              </div>
              <ReviewList reviews={reviews.filter((r) => r.courseCode === course.code)} lang={lang} />
              {editing === course.code && (
                <ReviewForm
                  course={course}
                  own={own}
                  name={own?.authorName ?? mine.at(-1)?.authorName ?? ''}
                  lang={lang}
                  close={() => setEditing(null)}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ReviewForm({ course, own, name: known, lang, close }: {
  course: Course;
  own?: CourseReview;
  name: string;
  lang: Lang;
  close: () => void;
}) {
  const { saveReview, deleteReview } = useAppStore();
  const [stars, setStars] = useState(own?.stars ?? 0);
  const [name, setName] = useState(known);
  const [comment, setComment] = useState(own?.comment ?? '');
  const [busy, setBusy] = useState(false);
  const ready = stars > 0 && name.trim() !== '' && comment.trim() !== '';

  const run = async (action: Promise<boolean>) => {
    setBusy(true);
    if (await action) close();
    else setBusy(false); // what was typed stays, and the reason is shown at the top
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready) run(saveReview(course.code, { stars, name, comment }));
  };
  const field = 'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900';

  return (
    <form onSubmit={submit} className="mt-3 space-y-3 border-t border-slate-200 pt-3">
      <fieldset>
        <legend className="text-xs font-semibold text-slate-700">{lang === 'ar' ? 'التقييم' : 'Rating'}</legend>
        <div className="mt-1 flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer rounded p-0.5 focus-within:ring-2 focus-within:ring-sky-500">
              <input type="radio" name="stars" className="sr-only" checked={stars === n} onChange={() => setStars(n)} aria-label={`${n}/5`} />
              <Star className={`h-6 w-6 ${n <= stars ? 'fill-amber-400 text-amber-400' : 'text-slate-400'}`} />
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block text-xs font-semibold text-slate-700">
        {lang === 'ar' ? 'التعليق' : 'Comment'}
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={3} dir="auto" className={field} />
      </label>
      <label className="block text-xs font-semibold text-slate-700">
        {lang === 'ar' ? 'اسمك (يظهر للطلاب)' : 'Your name (students see it)'}
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} dir="auto" className={field} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={!ready || busy}
          className="rounded-xl bg-[#0E3D68] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A2E50] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
        >
          {lang === 'ar' ? 'انشر التقييم' : 'Publish review'}
        </button>
        <button type="button" onClick={close} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer">
          {lang === 'ar' ? 'إلغاء' : 'Cancel'}
        </button>
        {own && (
          <button
            type="button"
            disabled={busy}
            onClick={() => run(deleteReview(course.code))}
            className="ms-auto inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-800 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {lang === 'ar' ? 'احذف تقييمي' : 'Delete my review'}
          </button>
        )}
      </div>
    </form>
  );
}
