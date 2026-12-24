// Shared data shapes between every part of the system.

export type Day = 'Sat' | 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri';
export const ALL_DAYS: Day[] = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
export const WEEK_DAYS: Day[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'];

export type Bi = { ar: string; en: string };

export interface Course {
  code: string;
  name: string;
  credits: number;
  prerequisites: string[]; // course codes
  minCompletedHours: number | null; // from tokens like "90CH"
  corequisites: string[];
  difficulty: number | null;
  year: number | null;
  category: string | null;
  notes: string;
}

export interface Section {
  term: string;
  code: string;
  name: string;
  credits: number | null;
  section: string;
  days: Day[];
  start: number | null; // minutes since midnight
  end: number | null;
  room: string;
  instructor: string;
  seats: number | null; // null = unknown / not listed
}

export interface GuideArticle {
  number: number;
  title: string;
  chapter: string;
  page: number;
  sentences: string[];
}

export interface DataIssue {
  level: 'error' | 'warning' | 'info';
  row?: number;
  message: Bi;
}

export interface Dataset {
  catalog: Course[];
  sections: Section[];
  guide: GuideArticle[];
  term: string;
  hasSeats: boolean;
  meta: {
    catalogFile: string;
    timetableFile: string;
    guideFile: string;
    loadedAt: string;
    catalogIssues: DataIssue[];
    timetableIssues: DataIssue[];
  };
}

// ---------- Study plan ----------

/** Normalised grade symbol. IP = in progress, EX = exempt, P = pass (no points). */
export type Grade =
  | 'A' | 'A-' | 'B+' | 'B' | 'B-' | 'C+' | 'C' | 'C-' | 'D+' | 'D' | 'F'
  | 'W' | 'I' | 'P' | 'EX' | 'IP';

export interface PlanEntry {
  id: string;
  rawCode: string;
  code: string | null; // catalog code after matching (null = unresolved)
  rawName: string;
  credits: number | null;
  rawGrade: string;
  grade: Grade | null; // null = not taken yet / unreadable (see question)
  /** For cells like "تدرس/هـ": an earlier failed attempt that still counts in the GPA. */
  previousGrade?: Grade | null;
  term: string;
  requirement?: string; // plan section (report layout)
  note?: string;
}

export type QuestionKind =
  | 'code_fuzzy'
  | 'code_unknown'
  | 'grade_unreadable'
  | 'grade_unknown'
  | 'grade_compound'
  | 'credits_mismatch'
  | 'gpa_mismatch'
  | 'hours_mismatch'
  | 'injection';

export interface PlanQuestion {
  id: string;
  kind: QuestionKind;
  entryId?: string;
  message: Bi;
  options: { value: string; label: Bi }[];
  answer?: string;
}

export interface PlanRequirement {
  name: string;
  required: number | null;
  printedCompleted: number | null;
}

export interface ParsedPlan {
  format: 'table' | 'report' | 'ocr' | 'manual';
  fileName: string;
  entries: PlanEntry[];
  requirements: PlanRequirement[];
  printedGPA: number | null;
  printedHours: number | null;
  planHours: number | null;
  currentTerm: string | null;
  redactions: { name: boolean; id: boolean };
  suspicious: string[]; // lines that look like instructions — kept as data, never obeyed
  rawText: string; // redacted text, for transparency
}

export interface ConfirmedPlan {
  entries: PlanEntry[];
  requirements: PlanRequirement[];
  planHours: number;
  confirmedAt: string;
  fileName: string;
}

// ---------- Rules & eligibility ----------

export type RuleCode = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8' | 'R9';

export interface Citation {
  article: number;
  page: number | null;
  title: string;
  quote: string | null; // exact sentence from the guide, or null if the guide has none
}

export interface Reason {
  rule: RuleCode | 'REQ' | 'IP' | 'DATA';
  ok: boolean;
  message: Bi;
  citation?: Citation | null;
}

export type EligibilityStatus = 'allowed' | 'conditional' | 'blocked' | 'passed' | 'in_progress';

export interface Eligibility {
  course: Course;
  status: EligibilityStatus;
  reasons: Reason[];
  isRetake: boolean;
  requiresCoreqs: string[]; // codes that must be in the same schedule
  conditionalOn: string[]; // prerequisites currently in progress
  alternativeOffer?: { code: string; name: string } | null;
}

// ---------- Requests & schedules ----------

export interface ParsedRequest {
  targetCredits: number | null;
  earliestStart: { minutes: number; hard: boolean } | null;
  latestEnd: { minutes: number; hard: boolean } | null;
  freeDays: { day: Day; hard: boolean }[];
  include: { code: string; hard: boolean }[];
  exclude: string[];
  preferEasy: boolean;
  injection: boolean;
  understood: UnderstoodItem[];
}

export interface UnderstoodItem {
  kind: 'condition' | 'preference' | 'refused' | 'unknown' | 'info';
  text: Bi;
  source: string;
}

export interface ScheduledSection {
  course: Course;
  section: Section;
  conditional: boolean;
  isRetake: boolean;
}

export interface ScheduleOption {
  id: string;
  items: ScheduledSection[];
  credits: number;
  score: number;
  preferenceNotes: Bi[];
  explanation: Reason[];
  requiresAdvisorApproval: boolean;
}

export interface ScheduleResult {
  request: ParsedRequest;
  options: ScheduleOption[];
  notes: Bi[];
  refused: Bi[];
  limits: { min: number; max: number; hardMax: number; probation: boolean };
}
