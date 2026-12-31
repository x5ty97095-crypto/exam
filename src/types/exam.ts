export type OptionKey = 'A' | 'B' | 'C' | 'D';

export const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D'];

export type QuestionType = 'single' | 'multiple' | 'boolean' | 'short';

export interface Deck {
  id: string;
  name: string;
  shortName: string;
  description: string;
  isBuiltIn: boolean;
  subjectNo?: number;
  questionCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface QuestionSource {
  archive?: string | null;
  question_pdf?: string | null;
  ans_pdf?: string | null;
  mod_pdf?: string | null;
}

export interface Question {
  id: string;
  /** IndexedDB deck foreign key (e.g. 'builtin-s1'..'builtin-s4' or 'custom-...') */
  deckId: string;
  /** Mirrored camelCase index field for IndexedDB examCode index */
  examCode: string;
  exam_code: string;
  roc_year: number;
  session_no: number;
  session_label: string;
  exam_name: string;
  subject_no: number;
  subject_code: string;
  subject_name: string;
  /** Official exam subject scope (e.g. 包括傷寒論（學）、溫病學...) */
  subject_scope?: string | null;
  question_number: number;
  /** Question type for external Markdown banks (defaults to 'single') */
  questionType?: QuestionType;
  /** Optional category label from Markdown [分類] */
  category?: string;
  stem: string;
  options: Record<OptionKey, string>;
  answer: string;
  accepted_answers: string[];
  /** Optional official/author explanation from Markdown [解析] */
  explanation?: string | null;
  is_all_credit: boolean;
  is_modified: boolean;
  original_answer: string | null;
  mod_note: string | null;
  images: string[];
  /** Original official exam archive & PDF filenames */
  source?: QuestionSource | null;
}

export interface ReviewRecord {
  questionId: string;
  isWrongMarked: boolean;
  wrongCount: number;
  correctStreak: number;
  repetitions: number;
  interval: number;
  easeFactor: number;
  nextReviewDate: number | null;
  lastReviewedAt: number | null;
  userNote: string;
  lastChoice: OptionKey | null;
  /** Multi-choice answers recorded for multiple-choice questions */
  lastChoices?: OptionKey[];
  isCorrect: boolean | null;
  attempts: number;
}

export interface ImageBlobEntry {
  /** Key strictly formatted as `idb://{deckId}/{filename}` */
  key: string;
  deckId: string;
  filename: string;
  blob: Blob;
  mimeType: string;
  createdAt: number;
}

export type SM2Rating = 0 | 1 | 2 | 3;

export type WrongSortMode = 'wrong_desc' | 'recent_wrong' | 'random';

export interface ExamHistoryEntry {
  id: string;
  title: string;
  completedAt: number;
  totalQuestions: number;
  correctCount: number;
  score: number;
  durationSec: number;
  timeLimitSec: number;
  subjectBreakdown: Array<{
    subjectName: string;
    total: number;
    correct: number;
  }>;
  wrongQuestionIds: string[];
  questionIds: string[];
}

export type ThemeMode = 'system' | 'light' | 'dark';
export type FontSizeMode = 'sm' | 'md' | 'lg';
export type TabId = 'home' | 'quiz' | 'wrong' | 'banks';
export type QuizMode = 'practice' | 'sm2' | 'wrong' | 'exam';

export interface AppSettings {
  theme: ThemeMode;
  fontSize: FontSizeMode;
  /** Anti-misclick mode: tap highlights option first, requires tapping Confirm to grade */
  confirmBeforeSubmit: boolean;
  /** Horizontal swipe left/right to navigate prev/next question */
  swipeNavigation: boolean;
}

export interface SubjectDashboardStat {
  deckId: string;
  subject_no: number;
  name: string;
  shortName: string;
  description: string;
  questionIds: string[];
  total: number;
  answered: number;
  correct: number;
  due: number;
  accuracy: number;
}

export interface DashboardStats {
  total: number;
  answered: number;
  correct: number;
  accuracy: number;
  wrongMarked: number;
  dueCount: number;
  scheduledCount: number;
  earliestUpcoming: number | null;
  subjectStats: SubjectDashboardStat[];
}

export interface QuizSession {
  id: string;
  title: string;
  mode: QuizMode;
  questionIds: string[];
  currentIndex: number;
  sessionAnswers: Record<string, OptionKey>;
  /** Highlighted choice awaiting confirmation when confirmBeforeSubmit is enabled */
  pendingAnswers?: Record<string, OptionKey>;
  /** Pending or submitted multi-choice selections for multiple-choice questions */
  sessionMultiAnswers?: Record<string, OptionKey[]>;
  revealedIds: Record<string, boolean>;
  sessionRatings: Record<string, SM2Rating>;
  streakPromptHandled: Record<string, boolean>;
  startedAt: number;
  timeLimitSec: number;
  remainingSec: number;
  isSubmitted: boolean;
  reviewFilter: 'all' | 'wrong';
}

export interface BuiltInSubjectMeta {
  deckId: string;
  subject_no: number;
  name: string;
  shortName: string;
  description: string;
}

export const BUILT_IN_SUBJECTS: BuiltInSubjectMeta[] = [
  {
    deckId: 'builtin-s1',
    subject_no: 1,
    name: '中醫臨床醫學（一）',
    shortName: '臨床醫學（一）',
    description: '包括傷寒論（學）、溫病學、金匱要略、中醫證治學、中醫診斷學',
  },
  {
    deckId: 'builtin-s2',
    subject_no: 2,
    name: '中醫臨床醫學（二）',
    shortName: '臨床醫學（二）',
    description: '包括中醫內科學、中醫婦科學、中醫兒科學',
  },
  {
    deckId: 'builtin-s3',
    subject_no: 3,
    name: '中醫臨床醫學（三）',
    shortName: '臨床醫學（三）',
    description: '包括中醫外科學、中醫傷科學、中醫五官科學',
  },
  {
    deckId: 'builtin-s4',
    subject_no: 4,
    name: '中醫臨床醫學（四）',
    shortName: '臨床醫學（四）',
    description: '包括針灸科學',
  },
];

/**
 * Lightweight study progress backup payload:
 * Exports ONLY `reviewRecords` (wrong marks, SM-2 progress, user notes) and `settings`
 * so backup files remain ultra-lightweight across mobile and tablet devices.
 */
export interface StudyBackupPayload {
  version: 3;
  exportedAt: number;
  settings: AppSettings;
  reviewRecords: ReviewRecord[];
}
