// Core Journey 2: Reads courses and grades from a PDF or image (PNG/JPG), matches every course
// against the catalog, turns anything unclear into an explicit question, compares printed vs calculated
// GPA & credit hours, and locks usage until the student confirms the plan.
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileImage,
  FileText,
  HelpCircle,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { readStudyPlanFile } from '../lib/fileReader';
import { buildRecord, GRADE_POINTS } from '../lib/grades';
import { pick } from '../lib/i18n';
import type { Grade } from '../lib/types';
import { ACTORS, useAppStore } from '../store/useAppStore';

const ALL_GRADES: Grade[] = [
  'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F', 'W', 'I', 'P', 'EX', 'IP',
];

export function PlanUploadPage() {
  const {
    lang,
    currentActorId,
    switchActor,
    dataset,
    datasetPreset,
    loadPresetDataset,
    workspaces,
    setParsedDraft,
    answerPlanQuestion,
    updateDraftEntry,
    deleteDraftEntry,
    addManualDraftEntry,
    confirmCurrentPlan,
  } = useAppStore();

  const [busy, setBusy] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [manualGrade, setManualGrade] = useState<Grade>('B');
  const [manualTerm, setManualTerm] = useState('2026-1');
  const navigate = useNavigate();

  const actor = ACTORS.find((a) => a.id === currentActorId) ?? ACTORS[0];
  const ws = workspaces[currentActorId];

  if (!dataset) return null;

  // If user is signed in as Admin or Advisor, prompt to switch to a Student session
  if (actor.role !== 'student') {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
        <AlertTriangle className="mx-auto h-8 w-8 text-amber-600" />
        <h3 className="mt-2 font-bold text-base text-slate-900">
          {lang === 'ar'
            ? 'أنت مسجل حالياً بصفة غير طلابية'
            : 'You are currently in a non-student role'}
        </h3>
        <p className="mt-1 text-xs text-slate-600">
          {lang === 'ar'
            ? 'وفق المادة 20، كل طالب يرفع ويؤكد خطته الدراسية في جلسته الخاصة فقط.'
            : 'Per Article 20, study plans belong strictly to an authenticated student session.'}
        </p>
        <button
          onClick={() => switchActor('student-a')}
          className="mt-4 rounded-xl bg-[#0E3D68] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A2E50] cursor-pointer"
        >
          {lang === 'ar' ? 'التبديل إلى جلسة طالب #A101' : 'Switch to Student #A101 session'}
        </button>
      </div>
    );
  }

  async function processFile(file: File) {
    setBusy(true);
    setErrorMsg(null);
    setProgressMsg(lang === 'ar' ? 'جاري قراءة الملف وحجب البيانات الشخصية...' : 'Reading file & redacting PII...');
    try {
      const parsed = await readStudyPlanFile(file, (p) => {
        const pct = Math.round((p.progress ?? 0) * 100);
        setProgressMsg(
          lang === 'ar'
            ? `جاري القراءة الضوئية (OCR): ${pct}%`
            : `Running optical character recognition (OCR): ${pct}%`,
        );
      });
      if (!parsed.entries.length) {
        setErrorMsg(
          lang === 'ar'
            ? 'لم يُعثر على مواد دراسية مقروءة في هذا الملف. تأكد من أن الملف كشف خطة دراسية واضح (PDF أو صورة).'
            : 'No readable course rows were found in this file. Please upload a clear study plan PDF or image.',
        );
      } else {
        setParsedDraft(parsed);
      }
    } catch {
      setErrorMsg(
        lang === 'ar'
          ? 'صيغة الملف غير مدعومة أو الملف تالف. ارفع ملف PDF أو صورة (PNG/JPG).'
          : 'Unsupported or corrupted file. Please upload a PDF or image (PNG/JPG).',
      );
    } finally {
      setBusy(false);
      setProgressMsg('');
    }
  }

  async function loadSample(samplePath: string, fileName: string, neededPreset: 'main' | 'report-sample') {
    setBusy(true);
    setErrorMsg(null);
    try {
      if (datasetPreset !== neededPreset) {
        await loadPresetDataset(neededPreset);
      }
      const res = await fetch(samplePath);
      const blob = await res.blob();
      const mime = fileName.endsWith('.pdf') ? 'application/pdf' : 'image/png';
      const file = new File([blob], fileName, { type: mime });
      await processFile(file);
    } catch {
      setErrorMsg(lang === 'ar' ? 'تعذّر تحميل الملف التجريبي.' : 'Failed to load sample file.');
      setBusy(false);
    }
  }

  const draft = ws?.parsedDraft ?? null;
  const entries = ws?.draftEntries ?? [];
  const questions = ws?.questions ?? [];
  const confirmed = ws?.confirmedPlan ?? null;
  const unansweredCount = questions.filter((q) => !q.answer).length;

  const catalogByCode = new Map(dataset.catalog.map((c) => [c.code, c]));
  const previewRecord = draft
    ? buildRecord(
        {
          entries: entries.filter((e) => e.code != null),
          requirements: draft.requirements,
          planHours: draft.planHours ?? 132,
          confirmedAt: '',
          fileName: draft.fileName,
        },
        dataset.catalog,
      )
    : null;

  // Detect repeated courses so the UI highlights Article 12 behavior clearly
  const codeCounts = new Map<string, number>();
  for (const e of entries) {
    if (e.code && (e.grade || e.previousGrade)) {
      codeCounts.set(e.code, (codeCounts.get(e.code) ?? 0) + 1);
    }
  }

  return (
    <div className="space-y-6">
      {/* Upload Box */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <span className="inline-block rounded-full bg-[#C9E8FB] px-2.5 py-0.5 text-xs font-bold text-[#0E3D68]">
          {lang === 'ar' ? 'الرحلة الأساسية 2' : 'Core Journey 2'}
        </span>
        <h2 className="mt-1 text-xl font-bold text-slate-900">
          {lang === 'ar'
            ? 'رفع الخطة الدراسية وتأكيد المواد والتقديرات'
            : 'Upload Study Plan & Confirm Courses and Grades'}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {lang === 'ar'
            ? 'يقرأ النظام ملفات PDF والصور (OCR)، يطابق كل مادة مع دليل المواد، يحوّل أي غموض إلى سؤال للطالب، ولا يستخدم أي معلومة قبل تأكيدك.'
            : 'Reads PDFs and images (OCR), matches every course to the catalog, turns anything unclear into a question, and uses nothing before you confirm.'}
        </p>

        <label className="mt-4 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-sky-300 bg-[#EAF5FD]/40 p-6 text-center hover:bg-[#EAF5FD]/80 transition cursor-pointer">
          {busy ? (
            <div className="flex flex-col items-center gap-2 py-2">
              <Loader2 className="h-8 w-8 animate-spin text-[#0E3D68]" />
              <span className="text-sm font-semibold text-[#0E3D68]">{progressMsg}</span>
            </div>
          ) : (
            <>
              <Upload className="h-8 w-8 text-[#0E3D68]" />
              <div className="mt-2 font-bold text-sm text-slate-900">
                {lang === 'ar'
                  ? 'اسحب ملف الخطة الدراسية هنا أو اضغط للاختيار (PDF أو PNG / JPG)'
                  : 'Drop your study plan here or click to browse (PDF or PNG / JPG)'}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {lang === 'ar'
                  ? 'يتم شطب الاسم والرقم الجامعي تلقائياً فور القراءة (المادة 20)'
                  : 'Student name and university ID are automatically redacted on read (Article 20)'}
              </div>
            </>
          )}
          <input
            type="file"
            accept=".pdf,image/png,image/jpeg,image/webp"
            disabled={busy}
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) processFile(f);
              e.target.value = '';
            }}
          />
        </label>

        {/* Quick Sample Files for fast demo testing */}
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-500">
            {lang === 'ar' ? 'ملفات الحقيبة للتجربة السريعة:' : 'Quick-load provided files:'}
          </span>
          <button
            disabled={busy}
            onClick={() => loadSample('/samples/s1001-plan.pdf', 's1001-plan.pdf', 'main')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5 text-[#0E3D68]" />
            <span>s1001-plan.pdf (GPA 2.87 · 50 س)</span>
          </button>
          <button
            disabled={busy}
            onClick={() => loadSample('/samples/s1002-plan.pdf', 's1002-plan.pdf', 'main')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5 text-[#0E3D68]" />
            <span>s1002-plan.pdf (GPA 3.45 · 79 س)</span>
          </button>
          <button
            disabled={busy}
            onClick={() => loadSample('/samples/s1003-plan.png', 's1003-plan.png', 'main')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <FileImage className="h-3.5 w-3.5 text-emerald-600" />
            <span>s1003-plan.png (OCR · إنذار 1.45)</span>
          </button>
          <button
            disabled={busy}
            onClick={() => loadSample('/samples/plan-report.pdf', 'plan-report.pdf', 'report-sample')}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-[#EAF5FD] px-2.5 py-1.5 font-semibold text-[#0E3D68] hover:bg-[#C9E8FB] cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5 text-[#0E3D68]" />
            <span>report-sample/plan-report.pdf (GPA 2.83 · 110 س)</span>
          </button>
        </div>

        {errorMsg && (
          <div className="mt-4 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-medium text-rose-900">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Review, Questions, Comparison & Confirmation */}
      {draft && previewRecord && (
        <div className="space-y-5">
          {/* Privacy + Printed vs Calculated Summary */}
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="flex items-center gap-2 font-bold text-sm text-emerald-950">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <span>{lang === 'ar' ? 'حماية الخصوصية (المادة 20)' : 'Privacy Guard (Article 20)'}</span>
              </div>
              <p className="mt-1.5 text-xs text-emerald-900 leading-relaxed">
                {lang === 'ar'
                  ? `الملف: ${draft.fileName} — تم حجب الاسم (${draft.redactions.name ? 'نعم' : '—'}) والرقم الجامعي (${draft.redactions.id ? 'نعم' : '—'}) قبل المعالجة.`
                  : `File: ${draft.fileName} — Name redacted (${draft.redactions.name ? 'Yes' : '—'}), University ID redacted (${draft.redactions.id ? 'Yes' : '—'}).`}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">
                {lang === 'ar' ? 'مقارنة المعدل التراكمي (المادة 12 و15)' : 'GPA Verification (Articles 12 & 15)'}
              </div>
              <div className="mt-1.5 flex items-baseline justify-between">
                <div>
                  <span className="text-2xl font-bold text-slate-900">
                    {previewRecord.gpa?.toFixed(2) ?? '—'}
                  </span>
                  <span className="ms-1.5 text-xs text-slate-500">
                    {lang === 'ar' ? '(محسوب)' : '(calculated)'}
                  </span>
                </div>
                <div className="text-xs text-slate-600">
                  {lang === 'ar' ? 'المطبوع:' : 'Printed:'}{' '}
                  <span className="font-mono font-bold">
                    {draft.printedGPA != null ? draft.printedGPA.toFixed(2) : '—'}
                  </span>
                </div>
              </div>
              {previewRecord.probation && (
                <div className="mt-1.5 text-[11px] font-semibold text-rose-700">
                  {lang === 'ar' ? 'أقل من 2.0 ← تحت الإنذار الأكاديمي (المادة 5)' : 'Below 2.0 → Academic Probation (Article 5)'}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">
                {lang === 'ar' ? 'مقارنة الساعات المنجزة' : 'Completed Credit Hours Verification'}
              </div>
              <div className="mt-1.5 flex items-baseline justify-between">
                <div>
                  <span className="text-2xl font-bold text-[#0E3D68]">{previewRecord.completedHours}</span>
                  <span className="ms-1.5 text-xs text-slate-500">
                    / {previewRecord.planHours} {lang === 'ar' ? '(محسوب)' : '(calc)'}
                  </span>
                </div>
                <div className="text-xs text-slate-600">
                  {lang === 'ar' ? 'المطبوع:' : 'Printed:'}{' '}
                  <span className="font-mono font-bold">{draft.printedHours ?? '—'}</span>
                </div>
              </div>
              {previewRecord.inProgress.length > 0 && (
                <div className="mt-1.5 text-[11px] text-amber-800">
                  {lang === 'ar'
                    ? `${previewRecord.inProgress.length} مواد «تدرس» (لا تدخل في المعدل أو المنجز)`
                    : `${previewRecord.inProgress.length} in-progress courses (excluded from GPA & completed)`}
                </div>
              )}
            </div>
          </div>

          {/* Ambiguity Questions Panel */}
          {questions.length > 0 && (
            <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-base text-amber-950">
                  <HelpCircle className="h-5 w-5 text-amber-600" />
                  <span>
                    {lang === 'ar'
                      ? `أسئلة توضيحية قبل اعتماد الخطة (${questions.length - unansweredCount}/${questions.length} مجابة)`
                      : `Clarification Questions Before Confirmation (${questions.length - unansweredCount}/${questions.length} answered)`}
                  </span>
                </div>
                {unansweredCount > 0 && (
                  <button
                    onClick={() => {
                      for (const q of questions) {
                        if (!q.answer && q.options[0]) {
                          answerPlanQuestion(q.id, q.options[0].value);
                        }
                      }
                    }}
                    className="rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    {lang === 'ar' ? 'اختيار الخيار الأول للكل ثم المراجعة' : 'Select recommended for all & review'}
                  </button>
                )}
              </div>
              <p className="mt-1 text-xs text-amber-900">
                {lang === 'ar'
                  ? 'النظام لا يخمّن أبداً: أجب عن النقاط غير الواضحة أدناه ليتم تفعيل زر تأكيد الخطة.'
                  : 'The system never guesses: please answer each item below to unlock plan confirmation.'}
              </p>

              <div className="mt-3 space-y-3">
                {questions.map((q) => (
                  <div
                    key={q.id}
                    className={`rounded-xl border p-3.5 text-xs ${
                      q.answer ? 'border-emerald-200 bg-white' : 'border-amber-300 bg-white shadow-2xs'
                    }`}
                  >
                    <div className="font-semibold text-slate-900">{pick(q.message, lang)}</div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {q.options.map((opt) => {
                        const active = q.answer === opt.value;
                        return (
                          <button
                            key={opt.value}
                            onClick={() => answerPlanQuestion(q.id, opt.value)}
                            className={`rounded-lg border px-3 py-1.5 font-medium transition cursor-pointer ${
                              active
                                ? 'border-[#0E3D68] bg-[#0E3D68] text-white'
                                : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-sky-300 hover:bg-[#EAF5FD]'
                            }`}
                          >
                            {pick(opt.label, lang)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Plan Courses Table (editable by student before confirmation) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  {lang === 'ar'
                    ? `المواد المستخرجة من الخطة (${entries.length} سطر)`
                    : `Extracted Study Plan Rows (${entries.length} rows)`}
                </h3>
                <p className="text-xs text-slate-500">
                  {lang === 'ar'
                    ? 'يمكنك تعديل أي تقدير في حال وجود خطأ مسح ضوئي قبل الضغط على تأكيد الخطة.'
                    : 'You can inspect or adjust any grade before confirming your plan.'}
                </p>
              </div>

              {/* Confirm button */}
              <div className="flex items-center gap-2">
                {confirmed ? (
                  <>
                    <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-100 px-3 py-2 text-xs font-bold text-emerald-900">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      {lang === 'ar' ? 'تم تأكيد الخطة!' : 'Plan Confirmed!'}
                    </span>
                    <button
                      onClick={() => navigate('/eligible')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E3D68] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A2E50] cursor-pointer"
                    >
                      <span>{lang === 'ar' ? 'ماذا أستطيع تسجيله؟' : 'What Can I Take?'}</span>
                      <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                    </button>
                    <button
                      onClick={() => navigate('/schedule')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-[#EAF5FD] px-3.5 py-2 text-xs font-bold text-[#0E3D68] hover:bg-[#C9E8FB] cursor-pointer"
                    >
                      <span>{lang === 'ar' ? 'ابْنِ جدولي مباشرة' : 'Build Schedule'}</span>
                    </button>
                  </>
                ) : (
                  <button
                    disabled={unansweredCount > 0 || entries.length === 0}
                    onClick={() => confirmCurrentPlan()}
                    className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold transition ${
                      unansweredCount > 0 || entries.length === 0
                        ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                        : 'bg-[#0E3D68] text-white hover:bg-[#0A2E50] shadow-xs cursor-pointer'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {unansweredCount > 0
                        ? lang === 'ar'
                          ? `أجب عن ${unansweredCount} سؤال لتأكيد الخطة`
                          : `Answer ${unansweredCount} question(s) to confirm`
                        : lang === 'ar'
                          ? 'تأكيد الخطة الدراسية واعتمادها'
                          : 'Confirm Study Plan'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Requirement buckets summary if report format */}
            {draft.requirements.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {draft.requirements.map((r) => (
                  <span
                    key={r.name}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700"
                  >
                    <strong className="text-slate-900">{r.name}:</strong>{' '}
                    {r.printedCompleted ?? '—'} / {r.required ?? '—'} {lang === 'ar' ? 'س' : 'cr'}
                  </span>
                ))}
              </div>
            )}

            <div className="mt-4 max-h-[420px] overflow-auto rounded-xl border border-slate-200">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 sticky top-0">
                  <tr>
                    <th className="px-3 py-2 text-start">{lang === 'ar' ? 'الرمز المطابق' : 'Catalog Code'}</th>
                    <th className="px-3 py-2 text-start">{lang === 'ar' ? 'اسم المادة (من الدليل)' : 'Course Name'}</th>
                    <th className="px-3 py-2 text-center">{lang === 'ar' ? 'الساعات' : 'Credits'}</th>
                    <th className="px-3 py-2 text-center">{lang === 'ar' ? 'المقروء' : 'Raw'}</th>
                    <th className="px-3 py-2 text-center">{lang === 'ar' ? 'التقدير المعتمد' : 'Grade'}</th>
                    <th className="px-3 py-2 text-center">{lang === 'ar' ? 'الفصل' : 'Term'}</th>
                    <th className="px-3 py-2 text-start">{lang === 'ar' ? 'ملاحظة' : 'Note'}</th>
                    <th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {entries.map((e) => {
                    const cat = e.code ? catalogByCode.get(e.code) : undefined;
                    const isRepeat = e.code ? (codeCounts.get(e.code) ?? 0) > 1 : false;
                    return (
                      <tr key={e.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 font-mono">
                          {e.code ? (
                            <span className="text-slate-800">{e.code}</span>
                          ) : (
                            <span className="rounded bg-rose-100 px-1.5 py-0.5 text-rose-800">
                              {e.rawCode} (?)
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {cat ? (
                            cat.name
                          ) : (
                            <span className="text-slate-500">{e.rawName}</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-center">{e.credits ?? cat?.credits ?? '—'}</td>
                        <td className="px-3 py-2 text-center font-mono text-slate-500">{e.rawGrade || '—'}</td>
                        <td className="px-3 py-2 text-center">
                          <select
                            value={e.grade ?? ''}
                            onChange={(ev) =>
                              updateDraftEntry(e.id, {
                                grade: (ev.target.value || null) as Grade | null,
                              })
                            }
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-semibold"
                          >
                            <option value="">{lang === 'ar' ? '— لم تُدرس —' : '— Not taken —'}</option>
                            {ALL_GRADES.map((g) => (
                              <option key={g} value={g}>
                                {g === 'IP'
                                  ? lang === 'ar'
                                    ? 'تدرس (IP)'
                                    : 'IP'
                                  : g === 'EX'
                                    ? lang === 'ar'
                                      ? 'معفى (EX)'
                                      : 'EX'
                                    : g in GRADE_POINTS
                                      ? `${g} (${GRADE_POINTS[g]})`
                                      : g}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-center font-mono text-slate-500">{e.term || '—'}</td>
                        <td className="px-3 py-2 text-[11px]">
                          {isRepeat && (
                            <span className="rounded bg-[#EAF5FD] px-1.5 py-0.5 font-medium text-[#0E3D68]">
                              {lang === 'ar' ? 'مكررة — تُعتمد العلامة الأخيرة (م12)' : 'Repeat — last grade counts (Art. 12)'}
                            </span>
                          )}
                          {e.previousGrade && (
                            <span className="ms-1 rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-900">
                              {lang === 'ar' ? `محاولة سابقة: ${e.previousGrade}` : `Prev: ${e.previousGrade}`}
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-end">
                          <button
                            onClick={() => deleteDraftEntry(e.id)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            title={lang === 'ar' ? 'حذف السطر' : 'Remove row'}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Add missing row manually */}
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs">
              <span className="font-semibold text-slate-600">
                {lang === 'ar' ? 'إضافة مادة يدوياً:' : 'Add course manually:'}
              </span>
              <select
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5"
              >
                <option value="">{lang === 'ar' ? 'اختر مادة من الدليل...' : 'Pick catalog course...'}</option>
                {dataset.catalog.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
              <select
                value={manualGrade}
                onChange={(e) => setManualGrade(e.target.value as Grade)}
                className="rounded-lg border border-slate-200 px-2 py-1.5"
              >
                {ALL_GRADES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={manualTerm}
                onChange={(e) => setManualTerm(e.target.value)}
                placeholder="2026-1"
                className="w-24 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
              />
              <button
                disabled={!manualCode}
                onClick={() => {
                  if (manualCode) {
                    addManualDraftEntry(manualCode, manualGrade, manualTerm);
                    setManualCode('');
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 font-semibold text-white hover:bg-slate-900 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{lang === 'ar' ? 'إضافة' : 'Add'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
