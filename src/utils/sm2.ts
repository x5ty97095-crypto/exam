import { Question, ReviewRecord, SM2Rating } from '../types/exam';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_EASE_FACTOR = 2.5;
export const MIN_EASE_FACTOR = 1.3;

export interface SM2CalculationResult {
  repetitions: number;
  interval: number;
  easeFactor: number;
  nextReviewDate: number;
  markWrong: boolean;
  previewLabel: string;
}

export function createDefaultReviewRecord(questionId: string): ReviewRecord {
  return {
    questionId,
    isWrongMarked: false,
    wrongCount: 0,
    correctStreak: 0,
    repetitions: 0,
    interval: 0,
    easeFactor: DEFAULT_EASE_FACTOR,
    nextReviewDate: null,
    lastReviewedAt: null,
    userNote: '',
    lastChoice: null,
    isCorrect: null,
    attempts: 0,
  };
}

function roundEF(ef: number): number {
  return Math.round(Math.max(MIN_EASE_FACTOR, ef) * 100) / 100;
}

/**
 * Pure SM-2 scheduling calculation matching the exact Phase 2 rules:
 *  - 0 (忘記): repetitions = 0, interval = 1, nextReviewDate = same-day re-drill (now), auto-mark wrong
 *  - 1 (困難): EF = max(1.3, EF - 0.15), interval = max(1, round(interval * 1.2))
 *  - 2 (良好): 1st = 1d, 2nd = 6d, thereafter = round(interval * EF)
 *  - 3 (簡單): EF = EF + 0.15, 1st = 4d, thereafter = round(interval * EF * 1.3)
 */
export function calculateSM2(
  record: ReviewRecord | undefined,
  rating: SM2Rating,
  now: number = Date.now()
): SM2CalculationResult {
  const prevRep = record?.repetitions ?? 0;
  const prevInterval = record?.interval ?? 0;
  const prevEF = record?.easeFactor ?? DEFAULT_EASE_FACTOR;

  if (rating === 0) {
    return {
      repetitions: 0,
      interval: 1,
      easeFactor: roundEF(prevEF),
      // Set due immediately for same-day re-drill while keeping interval = 1
      nextReviewDate: now,
      markWrong: true,
      previewLabel: '當日重刷',
    };
  }

  if (rating === 1) {
    const nextEF = roundEF(prevEF - 0.15);
    const baseInterval = prevInterval > 0 ? prevInterval : 1;
    const nextInterval = Math.max(1, Math.round(baseInterval * 1.2));
    return {
      repetitions: Math.max(1, prevRep),
      interval: nextInterval,
      easeFactor: nextEF,
      nextReviewDate: now + nextInterval * DAY_MS,
      markWrong: false,
      previewLabel: `${nextInterval} 天後`,
    };
  }

  if (rating === 2) {
    let nextInterval: number;
    if (prevRep === 0) {
      nextInterval = 1;
    } else if (prevRep === 1) {
      nextInterval = 6;
    } else {
      const baseInterval = prevInterval > 0 ? prevInterval : 6;
      nextInterval = Math.max(1, Math.round(baseInterval * prevEF));
    }
    return {
      repetitions: prevRep + 1,
      interval: nextInterval,
      easeFactor: roundEF(prevEF),
      nextReviewDate: now + nextInterval * DAY_MS,
      markWrong: false,
      previewLabel: `${nextInterval} 天後`,
    };
  }

  // rating === 3 (簡單)
  const nextEF = roundEF(prevEF + 0.15);
  let nextInterval: number;
  if (prevRep === 0) {
    nextInterval = 4;
  } else {
    const baseInterval = prevInterval > 0 ? prevInterval : 4;
    nextInterval = Math.max(1, Math.round(baseInterval * nextEF * 1.3));
  }
  return {
    repetitions: prevRep + 1,
    interval: nextInterval,
    easeFactor: nextEF,
    nextReviewDate: now + nextInterval * DAY_MS,
    markWrong: false,
    previewLabel: `${nextInterval} 天後`,
  };
}

export function previewAllSM2Ratings(
  record: ReviewRecord | undefined,
  now: number = Date.now()
): Record<SM2Rating, SM2CalculationResult> {
  return {
    0: calculateSM2(record, 0, now),
    1: calculateSM2(record, 1, now),
    2: calculateSM2(record, 2, now),
    3: calculateSM2(record, 3, now),
  };
}

/**
 * Returns all due questions (nextReviewDate <= now), sorted by most overdue first.
 */
export function getDueQuestions(
  questions: Question[],
  records: Record<string, ReviewRecord>,
  now: number = Date.now()
): Question[] {
  return questions
    .filter((q) => {
      const rec = records[q.id];
      return rec && rec.nextReviewDate !== null && rec.nextReviewDate <= now;
    })
    .sort((a, b) => {
      const dueA = records[a.id]?.nextReviewDate ?? Number.MAX_SAFE_INTEGER;
      const dueB = records[b.id]?.nextReviewDate ?? Number.MAX_SAFE_INTEGER;
      // Most overdue (earliest timestamp) first
      return dueA - dueB;
    });
}

export function formatNextReviewRelative(nextReviewDate: number | null, now: number = Date.now()): string {
  if (nextReviewDate === null) return '尚未排程';
  const diffMs = nextReviewDate - now;
  if (diffMs <= 0) {
    const overdueDays = Math.floor(Math.abs(diffMs) / DAY_MS);
    return overdueDays >= 1 ? `已逾期 ${overdueDays} 天` : '今日到期';
  }
  const days = Math.ceil(diffMs / DAY_MS);
  if (days <= 1) return '1 天後到期';
  return `${days} 天後到期`;
}
