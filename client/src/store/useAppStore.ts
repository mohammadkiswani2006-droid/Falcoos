// What the server sent for the signed-in user, and the actions that change it on the server.
// Nothing about a student is kept in the browser: only the chosen language is.
import { create } from 'zustand';
import { api, ApiError } from '../lib/api';
import type { Lang } from '../lib/i18n';
import type { Actor, CourseReview, DataIssue, Dataset, Grade, SavedSchedule, ScheduleOption, StudentPlan } from '../lib/types';

export type FileKind = 'catalog' | 'timetable' | 'guide';

export interface UploadedFile {
  ok: boolean;
  savedAs: 'Catalog' | 'Timetable' | 'Guide' | null;
  issues: DataIssue[];
}

interface ServerState {
  me: Actor;
  dataset: Dataset;
  plan: StudentPlan | null;
  schedules: SavedSchedule[];
  reviews: CourseReview[];
}

export type Theme = 'light' | 'dark';

interface AppState {
  lang: Lang;
  theme: Theme;
  status: 'loading' | 'signed-out' | 'ready' | 'offline';
  me: Actor | null;
  dataset: Dataset | null;
  plan: StudentPlan | null; // of the signed-in student only
  schedules: SavedSchedule[]; // own ones for a student, submitted ones for the advisor
  reviews: CourseReview[]; // of all advisors
  lastRequest: string;
  notice: string | null; // why the last change was refused
  version: number; // goes up after every change, so open pages load again

  setLang: (lang: Lang) => void;
  toggleTheme: () => void;
  clearNotice: () => void;
  refresh: () => Promise<void>;
  login: (id: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;

  /** savedAs is what the file really is: a good file in the wrong place goes to its own place. */
  uploadFile: (kind: FileKind, file: File) => Promise<UploadedFile>;
  useReceived: (set: 'main' | 'report-sample') => Promise<void>;

  /** Returns why the file was rejected, or null. */
  uploadPlan: (file: File) => Promise<string | null>;
  answerQuestion: (questionId: string, answer: string) => Promise<void>;
  changeGrade: (line: string, grade: Grade | null) => Promise<void>;
  removeLine: (line: string) => Promise<void>;
  addLine: (code: string, grade: Grade, term: string) => Promise<void>;
  confirmPlan: () => Promise<void>;
  deletePlan: () => Promise<void>;

  setLastRequest: (text: string) => void;
  saveSchedule: (option: ScheduleOption, requestText: string, askAdvisor: boolean) => Promise<void>;
  confirmSchedule: (id: string) => Promise<void>;
  decide: (id: string, approve: boolean, note: string) => Promise<void>;

  /** False when the server refused it. */
  saveReview: (code: string, review: { stars: number; name: string; comment: string }) => Promise<boolean>;
  deleteReview: (code: string) => Promise<boolean>;
}

const LANG_KEY = 'falcoos-lang';
const nobody = { me: null, dataset: null, plan: null, schedules: [], reviews: [], lastRequest: '' };
const THEME_KEY = 'falcoos-theme';

export const useAppStore = create<AppState>((set, get) => {
  const tryChange = async (action: Promise<unknown>) => {
    let done = false;
    try {
      await action;
      set({ notice: null });
      done = true;
    } catch (e) {
      const refused = get().lang === 'ar' ? 'لم يتم التغيير. راجع البيانات وحاول مرة أخرى.' : 'Nothing was changed. Check the data and try again.';
      set({ notice: (e as ApiError).message || refused });
    }
    await get().refresh(); // also after a refusal, so the page shows what the server really has
    return done;
  };
  const change = async (action: Promise<unknown>) => {
    await tryChange(action);
  };

  return {
    lang: localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'ar',
    theme: localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light',
    status: 'loading',
    ...nobody,
    notice: null,
    version: 0,

    setLang: (lang) => {
      localStorage.setItem(LANG_KEY, lang);
      set({ lang });
    },

    toggleTheme: () => {
      const next: Theme = get().theme === 'dark' ? 'light' : 'dark';
      localStorage.setItem(THEME_KEY, next);
      set({ theme: next });
    },

    clearNotice: () => set({ notice: null }),

    refresh: async () => {
      try {
        const state = await api.get<ServerState>('/state');
        set((s) => ({ ...state, status: 'ready', version: s.version + 1 }));
      } catch (e) {
        set({ ...nobody, status: (e as ApiError).status === 401 ? 'signed-out' : 'offline' });
      }
    },

    login: async (id, password) => {
      try {
        await api.post('/login', { id, password });
      } catch (e) {
        if ((e as ApiError).status === 401) return false;
        set({ status: 'offline' });
        return true;
      }
      set(nobody);
      await get().refresh();
      return true;
    },

    logout: async () => {
      await api.post('/logout').catch(() => null);
      history.replaceState(null, '', '/'); // the next user starts on their own first page
      set({ ...nobody, status: 'signed-out' });
    },

    uploadFile: async (kind, file) => {
      try {
        const result = await api.upload<UploadedFile>(`/admin/files/${kind}`, file);
        if (result.ok) await get().refresh();
        return result;
      } catch (e) {
        const text = (e as ApiError).message || 'تعذر رفع الملف.';
        return { ok: false, savedAs: null, issues: [{ level: 'error', message: { ar: text, en: text } }] };
      }
    },
    useReceived: (name) => change(api.post(`/admin/received/${name}`)),

    uploadPlan: async (file) => {
      try {
        const { error } = await api.upload<{ error: string | null }>('/plan', file);
        if (!error) await get().refresh();
        return error;
      } catch (e) {
        return (e as ApiError).message || 'تعذر رفع الملف.';
      }
    },
    answerQuestion: (questionId, answer) => change(api.post('/plan/answers', { questionId, answer })),
    changeGrade: (line, grade) => change(api.put(`/plan/lines/${line}`, { grade })),
    removeLine: (line) => change(api.remove(`/plan/lines/${line}`)),
    addLine: (code, grade, term) => change(api.post('/plan/lines', { code, grade, term })),
    confirmPlan: () => change(api.post('/plan/confirm')),
    deletePlan: () => change(api.remove('/plan')),

    setLastRequest: (lastRequest) => set({ lastRequest }),
    saveSchedule: (option, requestText, askAdvisor) =>
      change(api.post('/schedules', { sections: option.sections, requestText, askAdvisor })),
    confirmSchedule: (id) => change(api.post(`/schedules/${id}/confirm`)),
    decide: (id, approve, note) => change(api.post(`/schedules/${id}/decision`, { approve, note })),

    saveReview: (code, review) => tryChange(api.put(`/reviews/${code}`, review)),
    deleteReview: (code) => tryChange(api.remove(`/reviews/${code}`)),
  };
});
