// Core Journey 2: Reads courses and grades from a PDF or image (PNG/JPG), matches every course
// against the catalog, turns anything unclear into an explicit question, compares printed vs calculated
// GPA & credit hours, and locks usage until the student confirms the plan.
import {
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
import { pick } from '../lib/i18n';
import { GRADES, type Grade } from '../lib/types';
import { useAppStore } from '../store/useAppStore';

const MAIN_SAMPLES = ['s1001-plan.pdf', 's1001-plan.png', 's1002-plan.pdf', 's1003-plan.png'];

const gradeLabel = (g: Grade, lang: 'ar' | 'en') =>
  g === 'IP' ? (lang === 'ar' ? 'تدرس (IP)' : 'In progress (IP)') : g === 'P' ? (lang === 'ar' ? 'ناجح / معفى (P)' : 'Passed / exempt (P)') : g;

export function PlanUploadPage() {
  const { lang, dataset, plan, uploadPlan, answerQuestion, changeGrade, removeLine, addLine, confirmPlan } = useAppStore();

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [manualGrade, setManualGrade] = useState<Grade>('B');
  const [manualTerm, setManualTerm] = useState('');
  const navigate = useNavigate();

  if (!dataset) return null;

  async function processFile(file: File) {
    setBusy(true);
    setErrorMsg(await uploadPlan(file));
    setBusy(false);
  }

  async function loadSample(name: string) {
    const res = await fetch(`/api/samples/${name}`);
    if (res.ok) await processFile(new File([await res.blob()], name));
    else setErrorMsg(lang === 'ar' ? 'تعذر تحميل الملف التجريبي.' : 'The sample file could not be loaded.');
  }

  const samples = dataset.meta.catalogFile.startsWith('report-sample') ? ['plan-report.pdf'] : MAIN_SAMPLES;
  const entries = plan?.entries ?? [];
  const questions = plan?.questions ?? [];
  const record = plan?.record;
  const unansweredCount = questions.length;

  const catalogByCode = new Map(dataset.catalog.map((c) => [c.code, c]));
  // Detect repeated courses so the UI highlights Article 12 behavior clearly
  const codeCounts = new Map<string, number>();
  for (const e of entries) {
    if (e.code && e.grade) {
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
              <span className="text-sm font-semibold text-[#0E3D68]">{lang === 'ar' ? 'جاري قراءة الملف...' : 'Reading the file...'}</span>
            </div>
          ) : (
            <>
              <Upload className="h-8 w-8 text-[#0E3D68]" />
              <div className="mt-2 font-bold text-sm text-slate-900">
                {lang === 'ar'
                  ? 'اضغط لاختيار ملف الخطة الدراسية (PDF أو PNG / JPG)'
                  : 'Click to choose your study plan (PDF or PNG / JPG)'}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {lang === 'ar'
                  ? 'لا نحفظ اسمك ولا رقمك الجامعي (المادة 20)'
                  : 'Your name and university number are not stored (Article 20)'}
              </div>
            </>
          )}
          <input
            type="file"
            accept=".pdf,image/png,image/jpeg"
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
          {samples.map((name) => (
            <button
              key={name}
              disabled={busy}
              onClick={() => loadSample(name)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              {name.endsWith('.png') ? <FileImage className="h-3.5 w-3.5 text-emerald-600" /> : <FileText className="h-3.5 w-3.5 text-[#0E3D68]" />}
              <span>{name}</span>
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="mt-4 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-medium text-rose-900">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Review, Questions, Comparison & Confirmation */}
      {plan && record && (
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
                  ? `الملف: ${plan.fileName}. نحفظ المواد والعلامات فقط، بدون الاسم والرقم الجامعي.`
                  : `File: ${plan.fileName}. Only courses and grades are stored, without the name or university number.`}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">
                {lang === 'ar' ? 'مقارنة المعدل التراكمي (المادة 12 و15)' : 'GPA Verification (Articles 12 & 15)'}
              </div>
              <div className="mt-1.5 flex items-baseline justify-between">
                <div>
                  <span className="text-2xl font-bold text-slate-900">
                    {record.gpa?.toFixed(2) ?? '—'}
                  </span>
                  <span className="ms-1.5 text-xs text-slate-500">
                    {lang === 'ar' ? '(محسوب)' : '(calculated)'}
                  </span>
                </div>
                <div className="text-xs text-slate-600">
                  {lang === 'ar' ? 'المطبوع:' : 'Printed:'}{' '}
                  <span className="font-mono font-bold">
                    {plan.printedGPA != null ? plan.printedGPA.toFixed(2) : '—'}
                  </span>
                </div>
              </div>
              {record.probation && (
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
                  <span className="text-2xl font-bold text-[#0E3D68]">{record.completedHours}</span>
                  <span className="ms-1.5 text-xs text-slate-500">
                    / {record.planHours} {lang === 'ar' ? '(محسوب)' : '(calc)'}
                  </span>
                </div>
                <div className="text-xs text-slate-600">
                  {lang === 'ar' ? 'المطبوع:' : 'Printed:'}{' '}
                  <span className="font-mono font-bold">{plan.printedHours ?? '—'}</span>
                </div>
              </div>
              {record.inProgress > 0 && (
                <div className="mt-1.5 text-[11px] text-amber-800">
                  {lang === 'ar'
                    ? `${record.inProgress} مواد «تدرس» (لا تدخل في المعدل أو المنجز)`
                    : `${record.inProgress} in-progress courses (excluded from GPA & completed)`}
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
                      ? `أسئلة قبل اعتماد الخطة: باقي ${questions.length}`
                      : `Questions before confirmation: ${questions.length} left`}
                  </span>
                </div>
              </div>
              <p className="mt-1 text-xs text-amber-900">
                {lang === 'ar'
                  ? 'النظام لا يخمّن أبداً: أجب عن النقاط غير الواضحة أدناه ليتم تفعيل زر تأكيد الخطة.'
                  : 'The system never guesses: please answer each item below to unlock plan confirmation.'}
              </p>

              <div className="mt-3 space-y-3">
                {questions.map((q) => (
                  <div key={q.id} className="rounded-xl border border-amber-300 bg-white p-3.5 text-xs shadow-2xs">
                    <div className="font-semibold text-slate-900">{pick(q.message, lang)}</div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {q.options.map((opt) => (
                        <button
                          key={opt.value}
                          onClick={() => answerQuestion(q.id, opt.value)}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-800 transition hover:border-sky-300 hover:bg-[#EAF5FD] cursor-pointer"
                        >
                          {pick(opt.label, lang)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {plan.notes.length > 0 && (
            <ul className="rounded-2xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-700 space-y-1">
              {plan.notes.map((n, i) => (
                <li key={i}>• {n}</li>
              ))}
            </ul>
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
                {plan.confirmed ? (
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
                    onClick={confirmPlan}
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
            {plan.requirements.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {plan.requirements.map((r) => (
                  <span
                    key={r.name}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700"
                  >
                    <strong className="text-slate-900">{r.name}:</strong>{' '}
                    {r.required} {lang === 'ar' ? 'س' : 'cr'}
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
                            onChange={(ev) => changeGrade(e.id, (ev.target.value || null) as Grade | null)}
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-semibold"
                          >
                            <option value="">{lang === 'ar' ? '— غير مقروء —' : '— Not read —'}</option>
                            {GRADES.map((g) => (
                              <option key={g} value={g}>
                                {gradeLabel(g, lang)}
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
                        </td>
                        <td className="px-2 py-2 text-end">
                          <button
                            onClick={() => removeLine(e.id)}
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
                {GRADES.map((g) => (
                  <option key={g} value={g}>
                    {gradeLabel(g, lang)}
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
                    addLine(manualCode, manualGrade, manualTerm);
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
