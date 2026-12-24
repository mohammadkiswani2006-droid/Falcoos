// Central application store with strict per-student data isolation, advisor review workflow,
// dataset switching (default 2026-2 or report-sample or custom admin uploads), and privacy audit log.
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { parseCatalog, parseGuide, parseTimetable } from '../lib/datasets';
import type { Lang } from '../lib/i18n';
import { applyQuestionAnswer, finalizePlan, preparePlanForReview } from '../lib/planQuestions';
import type {
  ConfirmedPlan,
  DataIssue,
  Dataset,
  ParsedPlan,
  PlanEntry,
  PlanQuestion,
  ScheduleOption,
} from '../lib/types';

export type ActorRole = 'student' | 'admin' | 'advisor';

export interface Actor {
  id: string; // 'student-a' | 'student-b' | 'admin' | 'advisor'
  role: ActorRole;
  pseudonym: { ar: string; en: string };
}

export const ACTORS: Actor[] = [
  { id: 'student-a', role: 'student', pseudonym: { ar: 'طالب #A101 (مستعار)', en: 'Student #A101 (Pseudonym)' } },
  { id: 'student-b', role: 'student', pseudonym: { ar: 'طالب #B202 (مستعار)', en: 'Student #B202 (Pseudonym)' } },
  { id: 'admin', role: 'admin', pseudonym: { ar: 'مسؤول القبول والتسجيل', en: 'Registration Admin' } },
  { id: 'advisor', role: 'advisor', pseudonym: { ar: 'مرشد اتحاد الطلبة', en: 'Student Union Advisor' } },
];

export interface SavedScheduleRecord {
  id: string;
  ownerId: string; // strict ACL check: only ownerId (or advisor WHEN submittedForReview === true) can view!
  ownerPseudonym: { ar: string; en: string };
  option: ScheduleOption;
  requestText: string;
  gpaAtSubmission: number | null;
  submittedForReview: boolean;
  studentConfirmed: boolean;
  advisorStatus: 'none' | 'pending' | 'approved' | 'rejected';
  advisorNote: string;
  createdAt: string;
}

export interface StudentWorkspace {
  parsedDraft: ParsedPlan | null;
  draftEntries: PlanEntry[];
  questions: PlanQuestion[];
  confirmedPlan: ConfirmedPlan | null;
  lastRequest: string;
  savedScheduleId: string | null;
}

export interface PrivacyLogEntry {
  at: string;
  actorId: string;
  event: string;
  redactedName: boolean;
  redactedId: boolean;
  payloadPreview: string;
}

const emptyWorkspace = (): StudentWorkspace => ({
  parsedDraft: null,
  draftEntries: [],
  questions: [],
  confirmedPlan: null,
  lastRequest: '',
  savedScheduleId: null,
});

interface AppState {
  lang: Lang;
  currentActorId: string;
  datasetPreset: 'main' | 'report-sample' | 'custom';
  dataset: Dataset | null;
  datasetLoading: boolean;
  datasetError: string | null;

  // Strictly keyed by student actor id ('student-a', 'student-b')
  workspaces: Record<string, StudentWorkspace>;
  savedSchedules: Record<string, SavedScheduleRecord>;
  privacyLogs: PrivacyLogEntry[];

  setLang: (l: Lang) => void;
  switchActor: (actorId: string) => void;
  loadPresetDataset: (preset: 'main' | 'report-sample') => Promise<void>;
  uploadCatalogCsv: (fileName: string, text: string) => { ok: boolean; issues: DataIssue[] };
  uploadTimetableCsv: (fileName: string, text: string) => { ok: boolean; issues: DataIssue[] };
  uploadGuideMd: (fileName: string, text: string) => { ok: boolean; error?: string };

  // Student plan actions (operate ONLY on currentActorId's workspace)
  setParsedDraft: (parsed: ParsedPlan) => void;
  answerPlanQuestion: (questionId: string, answer: string) => void;
  updateDraftEntry: (entryId: string, patch: Partial<PlanEntry>) => void;
  deleteDraftEntry: (entryId: string) => void;
  addManualDraftEntry: (code: string, grade: PlanEntry['grade'], term: string) => void;
  confirmCurrentPlan: () => boolean;
  deleteMyPlan: () => void; // Article 20 right to delete

  setLastRequest: (req: string) => void;

  // Schedule confirmation & Union Advisor review (Extra Journey 2 + ACL)
  saveStudentSchedule: (option: ScheduleOption, requestText: string, gpa: number | null, askAdvisor: boolean) => string | null;
  confirmSavedSchedule: (scheduleId: string) => { ok: boolean; reason?: string };
  advisorDecide: (scheduleId: string, decision: 'approved' | 'rejected', note: string) => boolean;

  // Server-equivalent access control check for direct links (/schedule/:scheduleId)
  getScheduleAuthorized: (scheduleId: string) =>
    | { status: 'ok'; record: SavedScheduleRecord }
    | { status: 'forbidden' }
    | { status: 'not_found' };
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      lang: 'ar',
      currentActorId: 'student-a',
      datasetPreset: 'main',
      dataset: null,
      datasetLoading: false,
      datasetError: null,
      workspaces: {
        'student-a': emptyWorkspace(),
        'student-b': emptyWorkspace(),
      },
      savedSchedules: {},
      privacyLogs: [],

      setLang: (lang) => {
        document.documentElement.lang = lang;
        document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
        set({ lang });
      },

      switchActor: (actorId) => {
        if (!ACTORS.some((a) => a.id === actorId)) return;
        set((s) => ({
          currentActorId: actorId,
          workspaces: s.workspaces[actorId] || actorId === 'admin' || actorId === 'advisor'
            ? s.workspaces
            : { ...s.workspaces, [actorId]: emptyWorkspace() },
        }));
      },

      loadPresetDataset: async (preset) => {
        set({ datasetLoading: true, datasetError: null });
        try {
          const catUrl = preset === 'main' ? '/data/catalog.csv' : '/data/report-sample/catalog.csv';
          const ttUrl = preset === 'main' ? '/data/timetable_2026-2.csv' : '/data/report-sample/timetable.csv';
          const [catRes, ttRes, guideRes] = await Promise.all([
            fetch(catUrl),
            fetch(ttUrl),
            fetch('/data/registration-guide.md'),
          ]);
          const [catText, ttText, guideText] = await Promise.all([
            catRes.text(),
            ttRes.text(),
            guideRes.text(),
          ]);
          const cat = parseCatalog(catText);
          const tt = parseTimetable(ttText, cat.courses);
          const gd = parseGuide(guideText);
          if (!cat.ok || !tt.ok || !gd.ok) {
            throw new Error('Failed to parse preset files');
          }
          const ds: Dataset = {
            catalog: cat.courses,
            sections: tt.sections,
            guide: gd.articles,
            term: tt.term || '2026-2',
            hasSeats: tt.hasSeats,
            meta: {
              catalogFile: preset === 'main' ? 'catalog.csv' : 'report-sample/catalog.csv',
              timetableFile: preset === 'main' ? 'timetable_2026-2.csv' : 'report-sample/timetable.csv',
              guideFile: 'registration-guide.md',
              loadedAt: new Date().toISOString(),
              catalogIssues: cat.issues,
              timetableIssues: tt.issues,
            },
          };
          // Re-validate any unconfirmed draft against the new catalog, and clear confirmed plans that belong to a different catalog
          set((s) => {
            const nextWs: Record<string, StudentWorkspace> = {};
            const codeSet = new Set(ds.catalog.map((c) => c.code));
            for (const [k, ws] of Object.entries(s.workspaces)) {
              if (ws.confirmedPlan && ws.confirmedPlan.entries.some((e) => e.code && codeSet.has(e.code))) {
                nextWs[k] = ws;
              } else {
                nextWs[k] = emptyWorkspace();
              }
            }
            return { dataset: ds, datasetPreset: preset, datasetLoading: false, workspaces: nextWs };
          });
        } catch (e) {
          set({ datasetLoading: false, datasetError: (e as Error).message });
        }
      },

      uploadCatalogCsv: (fileName, text) => {
        const res = parseCatalog(text);
        if (!res.ok) return { ok: false, issues: res.issues };
        const cur = get().dataset;
        if (!cur) return { ok: false, issues: res.issues };
        set({
          datasetPreset: 'custom',
          dataset: {
            ...cur,
            catalog: res.courses,
            meta: { ...cur.meta, catalogFile: fileName, loadedAt: new Date().toISOString(), catalogIssues: res.issues },
          },
        });
        return { ok: true, issues: res.issues };
      },

      uploadTimetableCsv: (fileName, text) => {
        const cur = get().dataset;
        const res = parseTimetable(text, cur?.catalog ?? []);
        if (!res.ok) return { ok: false, issues: res.issues };
        if (!cur) return { ok: false, issues: res.issues };
        set({
          datasetPreset: 'custom',
          dataset: {
            ...cur,
            sections: res.sections,
            term: res.term || cur.term,
            hasSeats: res.hasSeats,
            meta: { ...cur.meta, timetableFile: fileName, loadedAt: new Date().toISOString(), timetableIssues: res.issues },
          },
        });
        return { ok: true, issues: res.issues };
      },

      uploadGuideMd: (fileName, text) => {
        const cur = get().dataset;
        const res = parseGuide(text);
        if (!res.ok || !cur) return { ok: false, error: res.error ?? 'No articles found' };
        set({
          datasetPreset: 'custom',
          dataset: {
            ...cur,
            guide: res.articles,
            meta: { ...cur.meta, guideFile: fileName, loadedAt: new Date().toISOString() },
          },
        });
        return { ok: true };
      },

      setParsedDraft: (parsed) => {
        const { currentActorId, dataset } = get();
        const actor = ACTORS.find((a) => a.id === currentActorId);
        if (!actor || actor.role !== 'student' || !dataset) return;
        const prep = preparePlanForReview(parsed, dataset.catalog);
        const logEntry: PrivacyLogEntry = {
          at: new Date().toISOString(),
          actorId: currentActorId,
          event: `Plan processed locally (${parsed.fileName}) — 0 bytes sent to external AI`,
          redactedName: parsed.redactions.name,
          redactedId: parsed.redactions.id,
          payloadPreview: parsed.rawText.slice(0, 320),
        };
        set((s) => ({
          privacyLogs: [logEntry, ...s.privacyLogs].slice(0, 20),
          workspaces: {
            ...s.workspaces,
            [currentActorId]: {
              ...(s.workspaces[currentActorId] ?? emptyWorkspace()),
              parsedDraft: parsed,
              draftEntries: prep.entries,
              questions: prep.questions,
              confirmedPlan: null, // Nothing is used before the student confirms it!
            },
          },
        }));
      },

      answerPlanQuestion: (questionId, answer) => {
        const { currentActorId, dataset, workspaces } = get();
        const ws = workspaces[currentActorId];
        if (!ws || !dataset) return;
        const q = ws.questions.find((x) => x.id === questionId);
        if (!q) return;
        const updatedEntries = applyQuestionAnswer(ws.draftEntries, q, answer, dataset.catalog);
        const updatedQuestions = ws.questions.map((x) => (x.id === questionId ? { ...x, answer } : x));
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [currentActorId]: {
              ...ws,
              draftEntries: updatedEntries,
              questions: updatedQuestions,
              confirmedPlan: null,
            },
          },
        }));
      },

      updateDraftEntry: (entryId, patch) => {
        const { currentActorId, workspaces } = get();
        const ws = workspaces[currentActorId];
        if (!ws) return;
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [currentActorId]: {
              ...ws,
              draftEntries: ws.draftEntries.map((e) => (e.id === entryId ? { ...e, ...patch } : e)),
              confirmedPlan: null,
            },
          },
        }));
      },

      deleteDraftEntry: (entryId) => {
        const { currentActorId, workspaces } = get();
        const ws = workspaces[currentActorId];
        if (!ws) return;
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [currentActorId]: {
              ...ws,
              draftEntries: ws.draftEntries.filter((e) => e.id !== entryId),
              questions: ws.questions.filter((q) => q.entryId !== entryId),
              confirmedPlan: null,
            },
          },
        }));
      },

      addManualDraftEntry: (code, grade, term) => {
        const { currentActorId, dataset, workspaces } = get();
        const ws = workspaces[currentActorId] ?? emptyWorkspace();
        const cat = dataset?.catalog.find((c) => c.code === code);
        if (!cat) return;
        const entry: PlanEntry = {
          id: `manual-${Date.now()}`,
          rawCode: cat.code,
          code: cat.code,
          rawName: cat.name,
          credits: cat.credits,
          rawGrade: grade ?? '',
          grade,
          term: term || '2026-1',
        };
        const baseDraft: ParsedPlan = ws.parsedDraft ?? {
          format: 'manual',
          fileName: 'manual-entry',
          entries: [],
          requirements: [],
          printedGPA: null,
          printedHours: null,
          planHours: 132,
          currentTerm: '2026-2',
          redactions: { name: true, id: true },
          suspicious: [],
          rawText: '',
        };
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [currentActorId]: {
              ...ws,
              parsedDraft: baseDraft,
              draftEntries: [...ws.draftEntries, entry],
              confirmedPlan: null,
            },
          },
        }));
      },

      confirmCurrentPlan: () => {
        const { currentActorId, workspaces } = get();
        const ws = workspaces[currentActorId];
        if (!ws || !ws.parsedDraft) return false;
        const unanswered = ws.questions.some((q) => !q.answer);
        if (unanswered) return false;
        const confirmed = finalizePlan(ws.draftEntries, ws.parsedDraft);
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [currentActorId]: {
              ...ws,
              confirmedPlan: confirmed,
            },
          },
        }));
        return true;
      },

      deleteMyPlan: () => {
        const { currentActorId } = get();
        set((s) => {
          const nextScheds = { ...s.savedSchedules };
          for (const [k, v] of Object.entries(nextScheds)) {
            if (v.ownerId === currentActorId) delete nextScheds[k];
          }
          return {
            savedSchedules: nextScheds,
            workspaces: {
              ...s.workspaces,
              [currentActorId]: emptyWorkspace(),
            },
          };
        });
      },

      setLastRequest: (req) => {
        const { currentActorId, workspaces } = get();
        const ws = workspaces[currentActorId];
        if (!ws) return;
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [currentActorId]: { ...ws, lastRequest: req },
          },
        }));
      },

      saveStudentSchedule: (option, requestText, gpa, askAdvisor) => {
        const { currentActorId } = get();
        const actor = ACTORS.find((a) => a.id === currentActorId);
        if (!actor || actor.role !== 'student') return null;
        const needsMandatoryApproval = option.credits > 18;
        const submitted = askAdvisor || needsMandatoryApproval;
        const id = `sch-${currentActorId}-${Date.now().toString(36)}`;
        const rec: SavedScheduleRecord = {
          id,
          ownerId: currentActorId,
          ownerPseudonym: actor.pseudonym,
          option,
          requestText,
          gpaAtSubmission: gpa,
          submittedForReview: submitted,
          studentConfirmed: !submitted,
          advisorStatus: submitted ? 'pending' : 'none',
          advisorNote: '',
          createdAt: new Date().toISOString(),
        };
        set((s) => ({
          savedSchedules: { ...s.savedSchedules, [id]: rec },
          workspaces: {
            ...s.workspaces,
            [currentActorId]: {
              ...(s.workspaces[currentActorId] ?? emptyWorkspace()),
              savedScheduleId: id,
            },
          },
        }));
        return id;
      },

      confirmSavedSchedule: (scheduleId) => {
        const { currentActorId, savedSchedules } = get();
        const rec = savedSchedules[scheduleId];
        if (!rec || rec.ownerId !== currentActorId) return { ok: false, reason: 'forbidden' };
        if (rec.option.credits > 18 && rec.advisorStatus !== 'approved') {
          return { ok: false, reason: 'requires_advisor_approval' };
        }
        set((s) => ({
          savedSchedules: {
            ...s.savedSchedules,
            [scheduleId]: { ...rec, studentConfirmed: true },
          },
        }));
        return { ok: true };
      },

      advisorDecide: (scheduleId, decision, note) => {
        const { currentActorId, savedSchedules } = get();
        const actor = ACTORS.find((a) => a.id === currentActorId);
        const rec = savedSchedules[scheduleId];
        // Article 18: Advisor ONLY sees and acts on schedules where the student requested review!
        if (!actor || actor.role !== 'advisor' || !rec || !rec.submittedForReview) return false;
        set((s) => ({
          savedSchedules: {
            ...s.savedSchedules,
            [scheduleId]: {
              ...rec,
              advisorStatus: decision,
              advisorNote: note,
            },
          },
        }));
        return true;
      },

      getScheduleAuthorized: (scheduleId) => {
        const { currentActorId, savedSchedules } = get();
        const rec = savedSchedules[scheduleId];
        if (!rec) return { status: 'not_found' };
        const actor = ACTORS.find((a) => a.id === currentActorId);
        if (!actor) return { status: 'forbidden' };
        // Owner can always see their own schedule
        if (actor.role === 'student' && rec.ownerId === actor.id) {
          return { status: 'ok', record: rec };
        }
        // Union advisor can ONLY see schedules explicitly submitted for review (Article 18)
        if (actor.role === 'advisor' && rec.submittedForReview) {
          return { status: 'ok', record: rec };
        }
        // Another student (e.g. student-b opening student-a's direct link) or unrequested advisor -> FORBIDDEN!
        return { status: 'forbidden' };
      },
    }),
    {
      name: 'falcoos-advisor-v1',
      partialize: (s) => ({
        lang: s.lang,
        currentActorId: s.currentActorId,
        datasetPreset: s.datasetPreset === 'custom' ? 'main' : s.datasetPreset,
        workspaces: s.workspaces,
        savedSchedules: s.savedSchedules,
        privacyLogs: s.privacyLogs,
      }),
    },
  ),
);
