// The JSON shapes the server sends. They match server/src/SmartAdvisor.Api/Views.cs.

export type Day = 'Sat' | 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri';

export type Bi = { ar: string; en: string };

export interface Course {
  code: string;
  name: string;
  credits: number;
  prerequisites: string[];
  minCompletedHours: number | null; // from tokens like "90CH"
  corequisites: string[];
  difficulty: number;
  notes: string;
}

export interface Section {
  code: string;
  name: string;
  credits: number | null;
  section: string;
  days: Day[];
  start: number | null; // minutes since midnight
  end: number | null;
  room: string;
  instructor: string;
  seats: number | null; // null = not listed
}

export interface DataIssue {
  level: 'error' | 'warning' | 'info';
  row?: number | null;
  message: Bi;
}

export interface Citation {
  article: number;
  page: number | null;
  title: string;
  quote: string | null; // exact sentence from the guide in use, or null if it has none
}

export interface Dataset {
  catalog: Course[];
  sections: Section[];
  guide: { number: number; title: string; page: number; sentences: string[] }[];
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
  quotes: Record<string, Citation | null>;
}

export type Role = 'student' | 'admin' | 'advisor';

export interface Actor {
  id: string;
  role: Role;
  pseudonym: Bi;
}

// ---------- Study plan ----------

/** IP = in progress, P = passed or exempt (no points). */
export const GRADES = [
  'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F', 'W', 'I', 'P', 'IP',
] as const;
export type Grade = (typeof GRADES)[number];

export interface PlanEntry {
  id: string;
  rawCode: string;
  code: string | null; // null = not in the catalog
  rawName: string;
  credits: number | null;
  rawGrade: string;
  grade: Grade | null; // null = could not be read, so there is a question about it
  term: string;
}

export interface PlanQuestion {
  id: string;
  message: Bi;
  options: { value: string; label: Bi }[];
}

export interface StudentPlan {
  fileName: string;
  printedGPA: number | null;
  printedHours: number | null;
  requirements: { name: string; required: number }[];
  entries: PlanEntry[];
  questions: PlanQuestion[]; // only the ones that still need an answer
  answered: number;
  notes: string[];
  confirmed: boolean;
  record: {
    gpa: number | null;
    completedHours: number;
    planHours: number;
    probation: boolean;
    inProgress: number;
    passedCourses: number;
  };
}

// ---------- Rules and schedules ----------

export type RuleCode = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8' | 'R9';

export const RULE_LABELS: Record<RuleCode, { ar: string; en: string; article: string }> = {
  R1: { ar: 'المتطلب السابق ناجح بتقدير D أو أعلى', en: 'Prerequisite passed with D or higher', article: '6' },
  R2: { ar: 'المتطلب المتزامن ناجح أو في الجدول نفسه', en: 'Corequisite passed or in the same schedule', article: '7' },
  R3: { ar: 'لا تعارض بين المحاضرات ولو بدقيقة', en: 'No overlapping lectures, not even by a minute', article: '9' },
  R4: { ar: 'العبء بين 12 و18 ساعة (12 كحد أقصى تحت الإنذار)', en: '12–18 credit hours (max 12 on probation)', article: '3، 4، 5' },
  R5: { ar: 'في الشعبة مقعد شاغر', en: 'Section has a free seat', article: '10' },
  R6: { ar: 'المادة مطروحة هذا الفصل', en: 'Course offered this term', article: '8' },
  R7: { ar: 'لا إعادة لمادة ناجحة بـ C أو أعلى', en: 'No repeating a course passed with C or higher', article: '12' },
  R8: { ar: 'شعبة واحدة لكل مادة', en: 'One section per course', article: '10' },
  R9: { ar: 'مادتان صعبتان كحد أقصى (واحدة تحت الإنذار)', en: 'At most two hard courses (one on probation)', article: '11' },
};

export interface Reason {
  rule: RuleCode | 'DATA';
  ok: boolean;
  message: Bi;
  citation: Citation | null;
}

export type EligibilityStatus = 'allowed' | 'conditional' | 'blocked' | 'passed' | 'in_progress';

export interface Eligibility {
  course: Course;
  status: EligibilityStatus;
  reasons: Reason[];
  isRetake: boolean;
  requiresCoreqs: string[]; // codes that must be in the same schedule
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
  preferenceNotes: Bi[];
  explanation: Reason[];
  requiresAdvisorApproval: boolean;
  sections: { courseCode: string; sectionNumber: string }[];
}

/** An opinion of a union advisor. It never changes the rules or the schedules. */
export interface CourseReview {
  authorId: string;
  authorName: string;
  courseCode: string;
  stars: number;
  comment: string;
}

export interface ScheduleResult {
  understood: { kind: 'condition' | 'preference' | 'refused' | 'unknown'; text: Bi }[];
  readByAi: boolean;
  options: ScheduleOption[];
  notes: Bi[];
  refused: Bi[];
}

export interface SavedSchedule {
  id: string;
  ownerId: string;
  ownerPseudonym: Bi;
  option: ScheduleOption;
  requestText: string;
  gpaAtSubmission: number | null;
  submittedForReview: boolean;
  studentConfirmed: boolean;
  advisorStatus: 'none' | 'pending' | 'approved' | 'rejected';
  advisorNote: string;
  createdAt: string;
}

export interface QaAnswer {
  found: boolean;
  refusedInjection: boolean;
  answer: Bi;
  citations: Citation[];
}

export type WhatIfAction = 'postpone' | 'fail' | 'grade';

export interface WhatIfResult {
  target: Course;
  currentGpa: number | null;
  projectedGpa: number | null;
  currentHours: number;
  projectedHours: number;
  entersProbation: boolean;
  leavesProbation: boolean;
  linkedCoreqs: Course[];
  blockedChain: { course: Course; depth: number; via: Course; offeredThisTerm: boolean }[];
  termDelayEstimate: number;
  summary: Bi[];
  citations: Citation[];
}
