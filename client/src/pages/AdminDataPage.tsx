// Core Journey 1: Registration admin uploads course catalog, timetable, and optional guide.
// Works dynamically on any valid CSV without code changes, and rejects wrong/swapped files with clear messages.
import { AlertCircle, CheckCircle2, FileUp, Info, RefreshCw, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { CitationCard } from '../components/CitationCard';
import { cite, RULE_LABELS } from '../lib/citations';
import { pick } from '../lib/i18n';
import { fmtTime } from '../lib/text';
import type { DataIssue, RuleCode } from '../lib/types';
import { useAppStore } from '../store/useAppStore';

const ALL_RULES: RuleCode[] = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', 'R9'];

export function AdminDataPage() {
  const {
    lang,
    dataset,
    datasetPreset,
    loadPresetDataset,
    uploadCatalogCsv,
    uploadTimetableCsv,
    uploadGuideMd,
  } = useAppStore();

  const [lastFeedback, setLastFeedback] = useState<{
    target: string;
    ok: boolean;
    issues: DataIssue[];
  } | null>(null);
  const [previewTab, setPreviewTab] = useState<'catalog' | 'timetable' | 'rules'>('catalog');
  const [search, setSearch] = useState('');

  async function handleFile(kind: 'catalog' | 'timetable' | 'guide', file: File) {
    const text = await file.text();
    if (kind === 'catalog') {
      const res = uploadCatalogCsv(file.name, text);
      setLastFeedback({ target: file.name, ok: res.ok, issues: res.issues });
    } else if (kind === 'timetable') {
      const res = uploadTimetableCsv(file.name, text);
      setLastFeedback({ target: file.name, ok: res.ok, issues: res.issues });
    } else {
      const res = uploadGuideMd(file.name, text);
      setLastFeedback({
        target: file.name,
        ok: res.ok,
        issues: [
          {
            level: res.ok ? 'info' : 'error',
            message: res.ok
              ? { ar: 'تم تحديث دليل التسجيل بنجاح.', en: 'Registration guide updated.' }
              : { ar: `ملف الدليل غير صالح: ${res.error}`, en: `Invalid guide markdown: ${res.error}` },
          },
        ],
      });
    }
  }

  // 1-click self-test for the hint: "What happens if the admin uploads the catalog in place of the timetable?"
  async function simulateSwappedUpload() {
    const res = await fetch('/data/catalog.csv');
    const catText = await res.text();
    const out = uploadTimetableCsv('catalog.csv (uploaded into timetable slot)', catText);
    setLastFeedback({ target: 'catalog.csv → Timetable', ok: out.ok, issues: out.issues });
  }

  if (!dataset) return null;

  const filteredCatalog = dataset.catalog.filter(
    (c) => !search || c.code.includes(search) || c.name.includes(search),
  );
  const filteredSections = dataset.sections.filter(
    (s) => !search || s.code.includes(search) || s.name.includes(search) || s.instructor.includes(search),
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-block rounded-full bg-[#C9E8FB] px-2.5 py-0.5 text-xs font-bold text-[#0E3D68]">
              {lang === 'ar' ? 'الرحلة الأساسية 1' : 'Core Journey 1'}
            </span>
            <h2 className="mt-1 text-xl font-bold text-slate-900">
              {lang === 'ar'
                ? 'رفع بيانات التسجيل (دليل المواد والجدول الدراسي)'
                : 'Upload Registration Data (Course Catalog & Timetable)'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {lang === 'ar'
                ? 'يقبل النظام أي ملف CSV جديد فوراً دون تعديل الكود، ويرفض الملفات الخاطئة أو المعكوسة برسالة واضحة.'
                : 'Accepts any new CSV immediately with zero code changes, and rejects wrong or swapped files with a clear explanation.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={simulateSwappedUpload}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
            >
              <ShieldAlert className="h-4 w-4 text-amber-600" />
              <span>
                {lang === 'ar'
                  ? 'اختبار رفع دليل المواد مكان الجدول'
                  : 'Test uploading catalog into timetable'}
              </span>
            </button>
            <button
              onClick={() => loadPresetDataset(datasetPreset === 'report-sample' ? 'report-sample' : 'main')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              <span>{lang === 'ar' ? 'إعادة ضبط البيانات' : 'Reset preset'}</span>
            </button>
          </div>
        </div>

        {/* Upload Cards */}
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {/* Catalog upload */}
          <label className="group flex flex-col justify-between rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 hover:border-sky-400 hover:bg-[#EAF5FD]/30 transition cursor-pointer">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-slate-900">
                  {lang === 'ar' ? '1. دليل المواد (Catalog CSV)' : '1. Course Catalog (CSV)'}
                </span>
                <FileUp className="h-4 w-4 text-[#0E3D68]" />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {lang === 'ar'
                  ? 'الأعمدة: الرمز، الاسم، الساعات، المتطلبات السابقة/المتزامنة، الصعوبة (1–5)'
                  : 'Columns: code, name, credits, prerequisites, corequisites, difficulty (1–5)'}
              </p>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2 text-xs">
              <span className="font-mono text-[#0E3D68] truncate">{dataset.meta.catalogFile}</span>
              <span className="font-semibold text-slate-700">
                {dataset.catalog.length} {lang === 'ar' ? 'مادة' : 'courses'}
              </span>
            </div>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile('catalog', f);
                e.target.value = '';
              }}
            />
          </label>

          {/* Timetable upload */}
          <label className="group flex flex-col justify-between rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 hover:border-sky-400 hover:bg-[#EAF5FD]/30 transition cursor-pointer">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-slate-900">
                  {lang === 'ar' ? '2. الجدول الدراسي (Timetable CSV)' : '2. Term Timetable (CSV)'}
                </span>
                <FileUp className="h-4 w-4 text-[#0E3D68]" />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {lang === 'ar'
                  ? 'الأعمدة: الفصل، الرمز، الشعبة، الأيام، البداية، النهاية، القاعة، المقاعد (إن وجدت)'
                  : 'Columns: term, code, section, days, start, end, room, seats (optional)'}
              </p>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2 text-xs">
              <span className="font-mono text-[#0E3D68] truncate">{dataset.meta.timetableFile}</span>
              <span className="font-semibold text-slate-700">
                {dataset.sections.length} {lang === 'ar' ? 'شعبة' : 'sections'}
              </span>
            </div>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile('timetable', f);
                e.target.value = '';
              }}
            />
          </label>

          {/* Guide upload */}
          <label className="group flex flex-col justify-between rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 hover:border-sky-400 hover:bg-[#EAF5FD]/30 transition cursor-pointer">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-slate-900">
                  {lang === 'ar' ? '3. دليل التسجيل (Markdown)' : '3. Registration Guide (MD)'}
                </span>
                <FileUp className="h-4 w-4 text-[#0E3D68]" />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {lang === 'ar'
                  ? 'مصدر الاقتباسات الحرفية للقواعد والمواد (20 مادة)'
                  : 'Source of verbatim rule citations and Q&A answers'}
              </p>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2 text-xs">
              <span className="font-mono text-[#0E3D68] truncate">{dataset.meta.guideFile}</span>
              <span className="font-semibold text-slate-700">
                {dataset.guide.length} {lang === 'ar' ? 'مادة قانونية' : 'articles'}
              </span>
            </div>
            <input
              type="file"
              accept=".md,text/markdown,text/plain"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile('guide', f);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        {/* Upload validation feedback */}
        {lastFeedback && (
          <div
            className={`mt-4 rounded-xl border p-4 text-xs ${
              lastFeedback.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                : 'border-rose-300 bg-rose-50 text-rose-950'
            }`}
          >
            <div className="flex items-center gap-2 font-bold text-sm">
              {lastFeedback.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <AlertCircle className="h-4 w-4 text-rose-600" />
              )}
              <span>
                {lastFeedback.target} —{' '}
                {lastFeedback.ok
                  ? lang === 'ar'
                    ? 'تم التحقق وقبول الملف'
                    : 'Validated & accepted'
                  : lang === 'ar'
                    ? 'تم رفض الملف (لم تتأثر البيانات الحالية)'
                    : 'File rejected (active dataset kept intact)'}
              </span>
            </div>
            <ul className="mt-2 space-y-1">
              {lastFeedback.issues.map((iss, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <Info className="h-3.5 w-3.5 mt-0.5 shrink-0 opacity-75" />
                  <span>
                    {iss.row ? `[Row ${iss.row}] ` : ''}
                    {pick(iss.message, lang)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Data & Rules Explorer */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex gap-1.5">
            {(['catalog', 'timetable', 'rules'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setPreviewTab(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  previewTab === tab
                    ? 'bg-[#0E3D68] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab === 'catalog'
                  ? lang === 'ar'
                    ? `دليل المواد (${dataset.catalog.length})`
                    : `Catalog (${dataset.catalog.length})`
                  : tab === 'timetable'
                    ? lang === 'ar'
                      ? `الجدول الدراسي (${dataset.sections.length})`
                      : `Timetable (${dataset.sections.length})`
                    : lang === 'ar'
                      ? 'القواعد التسع (R1–R9)'
                      : 'Nine Schedule Rules (R1–R9)'}
              </button>
            ))}
          </div>
          {previewTab !== 'rules' && (
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'ar' ? 'ابحث بالرمز أو الاسم...' : 'Filter by code or name...'}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-[#0E3D68] focus:outline-none"
            />
          )}
        </div>

        {previewTab === 'catalog' && (
          <div className="mt-4 max-h-96 overflow-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-start">{lang === 'ar' ? 'الرمز' : 'Code'}</th>
                  <th className="px-3 py-2 text-start">{lang === 'ar' ? 'اسم المادة' : 'Course Name'}</th>
                  <th className="px-3 py-2 text-center">{lang === 'ar' ? 'الساعات' : 'Credits'}</th>
                  <th className="px-3 py-2 text-start">{lang === 'ar' ? 'المتطلب السابق' : 'Prerequisite'}</th>
                  <th className="px-3 py-2 text-start">{lang === 'ar' ? 'المتطلب المتزامن' : 'Corequisite'}</th>
                  <th className="px-3 py-2 text-center">{lang === 'ar' ? 'الصعوبة' : 'Difficulty'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCatalog.map((c) => (
                  <tr key={c.code} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono text-slate-700">{c.code}</td>
                    <td className="px-3 py-2 font-medium text-slate-900">{c.name}</td>
                    <td className="px-3 py-2 text-center">{c.credits}</td>
                    <td className="px-3 py-2 font-mono text-slate-500">
                      {[...c.prerequisites, ...(c.minCompletedHours ? [`${c.minCompletedHours}CH`] : [])].join(', ') || '—'}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-500">{c.corequisites.join(', ') || '—'}</td>
                    <td className="px-3 py-2 text-center">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          (c.difficulty ?? 0) >= 4
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {c.difficulty ?? '—'}/5
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {previewTab === 'timetable' && (
          <div className="mt-4 max-h-96 overflow-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-start">{lang === 'ar' ? 'الرمز' : 'Code'}</th>
                  <th className="px-3 py-2 text-start">{lang === 'ar' ? 'المادة' : 'Name'}</th>
                  <th className="px-3 py-2 text-center">{lang === 'ar' ? 'شعبة' : 'Sec'}</th>
                  <th className="px-3 py-2 text-start">{lang === 'ar' ? 'الأيام' : 'Days'}</th>
                  <th className="px-3 py-2 text-start">{lang === 'ar' ? 'الوقت' : 'Time'}</th>
                  {dataset.hasSeats && (
                    <th className="px-3 py-2 text-center">{lang === 'ar' ? 'المقاعد' : 'Seats'}</th>
                  )}
                  <th className="px-3 py-2 text-start">{lang === 'ar' ? 'المدرس' : 'Instructor'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSections.slice(0, 120).map((s) => (
                  <tr key={`${s.code}-${s.section}`} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono text-slate-700">{s.code}</td>
                    <td className="px-3 py-2 font-medium text-slate-900">{s.name}</td>
                    <td className="px-3 py-2 text-center font-mono">{s.section}</td>
                    <td className="px-3 py-2 text-slate-600">
                      {s.days.length ? s.days.join(' | ') : lang === 'ar' ? 'بلا وقت محدد' : 'No fixed time'}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-600">
                      {s.start != null ? `${fmtTime(s.start)}–${fmtTime(s.end)}` : '—'}
                    </td>
                    {dataset.hasSeats && (
                      <td className="px-3 py-2 text-center">
                        {s.seats === null ? (
                          <span className="text-slate-400">{lang === 'ar' ? 'غير محدد' : 'Unknown'}</span>
                        ) : s.seats === 0 ? (
                          <span className="rounded bg-rose-100 px-1.5 py-0.5 font-bold text-rose-800">
                            {lang === 'ar' ? '0 (مكتملة)' : '0 (Full)'}
                          </span>
                        ) : (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-800">
                            {s.seats}
                          </span>
                        )}
                      </td>
                    )}
                    <td className="px-3 py-2 text-slate-500">{s.instructor || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {previewTab === 'rules' && (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {ALL_RULES.map((code) => {
              const info = RULE_LABELS[code];
              const citation = cite(dataset.guide, code === 'R4' ? 'R4_MAX' : code);
              return (
                <div key={code} className="rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="rounded-md bg-[#0E3D68] px-2 py-0.5 font-mono text-xs font-bold text-white">
                      {code}
                    </span>
                    <span className="text-xs text-slate-500">
                      {lang === 'ar' ? `المادة ${info.article}` : `Article ${info.article}`}
                    </span>
                  </div>
                  <div className="mt-1.5 font-semibold text-sm text-slate-900">{info[lang]}</div>
                  {citation && <CitationCard citation={citation} lang={lang} compact />}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
