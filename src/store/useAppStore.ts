import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FALLBACK_QUESTIONS,
  getBuiltInDeckId,
  isChoiceCorrect,
  isMultipleChoiceCorrect,
  normalizeQuestion,
  parseQuestionsText,
} from '../data/fallbackQuestions';
import { examDb } from '../db/examDb';
import {
  AppSettings,
  BUILT_IN_SUBJECTS,
  DashboardStats,
  Deck,
  ExamHistoryEntry,
  FontSizeMode,
  ImageBlobEntry,
  OptionKey,
  Question,
  ReviewRecord,
  SM2Rating,
  StudyBackupPayload,
  SubjectDashboardStat,
  ThemeMode,
} from '../types/exam';
import { StagedImageBlob } from '../utils/markdownParser';
import { calculateSM2, createDefaultReviewRecord } from '../utils/sm2';

const STORAGE_KEYS = {
  SETTINGS: 'tcm_exam_settings_v1',
  EXAM_HISTORY: 'tcm_exam_history_v1',
  LEGACY_PROGRESS: 'tcm_exam_progress_v1',
  LEGACY_CUSTOM_BANKS: 'tcm_exam_custom_banks_v1',
  MIGRATED_FLAG: 'tcm_exam_idb_migrated_v1',
  CATALOG_SIGNATURE: 'tcm_exam_catalog_sig_v1',
} as const;

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  fontSize: 'md',
  confirmBeforeSubmit: false,
  swipeNavigation: true,
};

function safeReadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJSON(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function normalizeSettings(raw?: Partial<AppSettings>): AppSettings {
  return {
    theme:
      raw?.theme === 'light' || raw?.theme === 'dark' || raw?.theme === 'system'
        ? raw.theme
        : DEFAULT_SETTINGS.theme,
    fontSize:
      raw?.fontSize === 'sm' || raw?.fontSize === 'md' || raw?.fontSize === 'lg'
        ? raw.fontSize
        : DEFAULT_SETTINGS.fontSize,
    confirmBeforeSubmit:
      typeof raw?.confirmBeforeSubmit === 'boolean'
        ? raw.confirmBeforeSubmit
        : DEFAULT_SETTINGS.confirmBeforeSubmit,
    swipeNavigation:
      typeof raw?.swipeNavigation === 'boolean'
        ? raw.swipeNavigation
        : DEFAULT_SETTINGS.swipeNavigation,
  };
}

/** Fast O(1) comparator avoiding Intl.Collator / localeCompare overhead on 1,920+ questions */
function compareQuestionsFast(a: Question, b: Question): number {
  if (a.exam_code !== b.exam_code) {
    if (a.exam_code.length !== b.exam_code.length) {
      return a.exam_code.length - b.exam_code.length;
    }
    return a.exam_code < b.exam_code ? -1 : 1;
  }
  if (a.subject_no !== b.subject_no) return a.subject_no - b.subject_no;
  return a.question_number - b.question_number;
}

function sortDecksFast(decks: Deck[]): Deck[] {
  return [...decks].sort((a, b) => {
    if (a.isBuiltIn && b.isBuiltIn) {
      return (a.subjectNo ?? 99) - (b.subjectNo ?? 99);
    }
    if (a.isBuiltIn) return -1;
    if (b.isBuiltIn) return 1;
    return b.createdAt - a.createdAt;
  });
}

function buildBuiltInDecks(builtInQuestions: Question[]): Deck[] {
  const now = Date.now();
  const counts = new Map<number, number>();
  const scopes = new Map<number, string>();
  for (const q of builtInQuestions) {
    counts.set(q.subject_no, (counts.get(q.subject_no) ?? 0) + 1);
    if (q.subject_scope && !scopes.has(q.subject_no)) {
      scopes.set(q.subject_no, q.subject_scope);
    }
  }
  return BUILT_IN_SUBJECTS.map((subj) => ({
    id: subj.deckId,
    name: subj.name,
    shortName: subj.shortName,
    description: scopes.get(subj.subject_no) ?? subj.description,
    isBuiltIn: true,
    subjectNo: subj.subject_no,
    questionCount: counts.get(subj.subject_no) ?? 0,
    createdAt: now,
    updatedAt: now,
  }));
}

function computeCatalogSignature(questions: Question[], usedFallback: boolean, byteLength: number): string {
  const firstId = questions[0]?.id ?? '';
  const lastId = questions[questions.length - 1]?.id ?? '';
  let modCount = 0;
  for (const q of questions) {
    if (q.is_modified || q.is_all_credit) modCount += 1;
  }
  return `v2:${usedFallback ? 'fb' : 'real'}:${questions.length}:${byteLength}:${modCount}:${firstId}:${lastId}`;
}

export type ImageBlobMeta = Omit<ImageBlobEntry, 'blob'> & { size: number };

export function useAppStore() {
  const [settings, setSettings] = useState<AppSettings>(() =>
    normalizeSettings(safeReadJSON<Partial<AppSettings>>(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS))
  );

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const [decks, setDecks] = useState<Deck[]>(() => buildBuiltInDecks(FALLBACK_QUESTIONS));
  const [allQuestions, setAllQuestions] = useState<Question[]>(FALLBACK_QUESTIONS);
  const [reviewRecords, setReviewRecords] = useState<Record<string, ReviewRecord>>({});
  const [imageBlobsMeta, setImageBlobsMeta] = useState<ImageBlobMeta[]>([]);
  const [isUsingFallback, setIsUsingFallback] = useState<boolean>(true);
  const [isLoadingStore, setIsLoadingStore] = useState<boolean>(true);
  const [idbReady, setIdbReady] = useState<boolean>(false);

  const [examHistory, setExamHistory] = useState<ExamHistoryEntry[]>(() =>
    safeReadJSON<ExamHistoryEntry[]>(STORAGE_KEYS.EXAM_HISTORY, [])
  );

  const recordsRef = useRef<Record<string, ReviewRecord>>(reviewRecords);
  recordsRef.current = reviewRecords;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const resolvedDark =
    settings.theme === 'dark' || (settings.theme === 'system' && systemPrefersDark);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedDark);
    root.setAttribute('data-font-size', settings.fontSize);

    // Keep browser / iOS standalone status bar theme-color synchronized with Warm Paper / Soft Slate
    const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.content = resolvedDark ? '#191B1F' : '#F6F4EE';
    }

    safeWriteJSON(STORAGE_KEYS.SETTINGS, settings);
  }, [resolvedDark, settings]);

  useEffect(() => {
    safeWriteJSON(STORAGE_KEYS.EXAM_HISTORY, examHistory);
  }, [examHistory]);

  /**
   * Cache-First IndexedDB Hydration + Background Smart Catalog Sync:
   * 1. Immediately reads existing IndexedDB stores in parallel so 1,920 questions render
   *    instantly offline or on repeat launches without blocking on network fetch.
   * 2. Fetches /data/questions.json with an abort timeout and skips rewriting IndexedDB
   *    when the catalog signature matches what is already persisted.
   */
  useEffect(() => {
    let cancelled = false;

    async function hydrateFromIDB(): Promise<{
      storedBuiltInCount: number;
      hadStoredData: boolean;
    }> {
      const alreadyMigrated = localStorage.getItem(STORAGE_KEYS.MIGRATED_FLAG) === '1';
      if (!alreadyMigrated) {
        const existingRecords = await examDb.getAllReviewRecords();
        if (existingRecords.length === 0) {
          const legacyProgress = safeReadJSON<
            Record<
              string,
              {
                questionId: string;
                lastChoice: OptionKey | null;
                isCorrect: boolean | null;
                attempts: number;
                wrongCount: number;
                inWrongBook: boolean;
                mastered: boolean;
                flagged: boolean;
                note: string;
                updatedAt: number;
              }
            >
          >(STORAGE_KEYS.LEGACY_PROGRESS, {});

          const migratedRecs: ReviewRecord[] = Object.values(legacyProgress).map((old) => ({
            questionId: old.questionId,
            isWrongMarked: Boolean((old.inWrongBook && !old.mastered) || old.flagged),
            wrongCount: old.wrongCount ?? 0,
            correctStreak: old.isCorrect ? 1 : 0,
            repetitions: old.isCorrect ? 1 : 0,
            interval: old.isCorrect ? 1 : 0,
            easeFactor: 2.5,
            nextReviewDate: null,
            lastReviewedAt: old.updatedAt ?? null,
            userNote: old.note ?? '',
            lastChoice: old.lastChoice ?? null,
            isCorrect: old.isCorrect ?? null,
            attempts: old.attempts ?? 0,
          }));

          if (migratedRecs.length > 0) {
            await examDb.putReviewRecords(migratedRecs);
          }
        }

        const legacyBanks = safeReadJSON<
          Array<{ id: string; name: string; createdAt: number; questions: unknown[] }>
        >(STORAGE_KEYS.LEGACY_CUSTOM_BANKS, []);
        if (legacyBanks.length > 0) {
          for (const b of legacyBanks) {
            const normalizedQs: Question[] = [];
            b.questions.forEach((rawItem, idx) => {
              const q = normalizeQuestion(rawItem, idx, b.id);
              if (q) normalizedQs.push(q);
            });
            if (normalizedQs.length > 0) {
              const deck: Deck = {
                id: b.id,
                name: b.name,
                shortName: b.name.slice(0, 14),
                description: `匯入自訂題庫（共 ${normalizedQs.length} 題）`,
                isBuiltIn: false,
                questionCount: normalizedQs.length,
                createdAt: b.createdAt,
                updatedAt: Date.now(),
              };
              await examDb.putDecks([deck]);
              await examDb.putQuestions(normalizedQs);
            }
          }
        }

        localStorage.setItem(STORAGE_KEYS.MIGRATED_FLAG, '1');
      }

      const [storedDecks, storedQuestions, storedRecords, storedBlobs] = await Promise.all([
        examDb.getAllDecks(),
        examDb.getAllQuestions(),
        examDb.getAllReviewRecords(),
        examDb.getAllImageBlobMeta(),
      ]);

      let storedBuiltInCount = 0;
      for (const q of storedQuestions) {
        if (q.deckId.startsWith('builtin-')) storedBuiltInCount += 1;
      }

      if (!cancelled && storedQuestions.length > 0) {
        const sortedDecks = sortDecksFast(storedDecks);
        const sortedQuestions = [...storedQuestions].sort(compareQuestionsFast);
        const recMap: Record<string, ReviewRecord> = {};
        for (const rec of storedRecords) {
          recMap[rec.questionId] = rec;
        }
        const savedSig = localStorage.getItem(STORAGE_KEYS.CATALOG_SIGNATURE) ?? '';

        startTransition(() => {
          setDecks(sortedDecks);
          setAllQuestions(sortedQuestions);
          setReviewRecords(recMap);
          setImageBlobsMeta(storedBlobs);
          setIsUsingFallback(
            savedSig.includes(':fb:') ||
              savedSig.startsWith('fb:') ||
              storedBuiltInCount <= FALLBACK_QUESTIONS.length
          );
          setIdbReady(true);
          setIsLoadingStore(false);
        });
      }

      return { storedBuiltInCount, hadStoredData: storedQuestions.length > 0 };
    }

    async function bootstrapIndexedDB() {
      let storedBuiltInCount = 0;
      let hadStoredData = false;
      let idbAvailable = true;

      // Step 1: Instant Cache-First Hydration from IndexedDB
      try {
        const res = await hydrateFromIDB();
        storedBuiltInCount = res.storedBuiltInCount;
        hadStoredData = res.hadStoredData;
      } catch {
        idbAvailable = false;
      }

      // Step 2: Check /data/questions.json (or fallback to /data/questions.jsonl) with fast abort when offline
      let builtInList: Question[] = FALLBACK_QUESTIONS;
      let usedFallback = true;
      let rawByteLength = 0;
      let fetchSucceeded = false;

      const dataUrls = ['/data/questions.json', '/data/questions.jsonl'];
      for (const dataUrl of dataUrls) {
        if (fetchSucceeded) break;
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 4500);
        try {
          const res = await fetch(dataUrl, {
            cache: 'no-cache',
            signal: controller.signal,
          });
          if (res.ok) {
            const contentType = res.headers.get('content-type') || '';
            const text = await res.text();
            if (!contentType.includes('text/html') && !text.trim().startsWith('<')) {
              const rawList = parseQuestionsText(text);
              const normalized: Question[] = [];
              for (let idx = 0; idx < rawList.length; idx++) {
                const q = normalizeQuestion(rawList[idx], idx);
                if (q) {
                  normalized.push({
                    ...q,
                    deckId: getBuiltInDeckId(q.subject_no),
                  });
                }
              }

              if (normalized.length > 0) {
                rawByteLength = text.length;
                builtInList = normalized;
                usedFallback = false;
                fetchSucceeded = true;
              }
            }
          }
        } catch {
          // Offline or 404: try next candidate or retain cached IndexedDB data
        } finally {
          window.clearTimeout(timeoutId);
        }
      }

      // If offline and we already hydrated real stored data from IndexedDB, do NOT overwrite with 5-question fallback!
      if (!fetchSucceeded && hadStoredData && storedBuiltInCount > FALLBACK_QUESTIONS.length) {
        if (!cancelled) {
          setIsLoadingStore(false);
        }
        return;
      }

      const incomingSig = computeCatalogSignature(builtInList, usedFallback, rawByteLength);
      const cachedSig = localStorage.getItem(STORAGE_KEYS.CATALOG_SIGNATURE);

      // Step 3: Skip expensive 1,920-item IndexedDB rewrite if signature is unchanged!
      if (
        idbAvailable &&
        hadStoredData &&
        cachedSig === incomingSig &&
        storedBuiltInCount === builtInList.length
      ) {
        if (!cancelled) {
          setIsUsingFallback(usedFallback);
          setIsLoadingStore(false);
        }
        return;
      }

      const builtInDecks = buildBuiltInDecks(builtInList);

      if (!idbAvailable) {
        if (!cancelled) {
          setDecks(builtInDecks);
          setAllQuestions([...builtInList].sort(compareQuestionsFast));
          setIsUsingFallback(usedFallback);
          setIdbReady(false);
          setIsLoadingStore(false);
        }
        return;
      }

      try {
        await examDb.syncBuiltInCatalog(builtInDecks, builtInList);
        localStorage.setItem(STORAGE_KEYS.CATALOG_SIGNATURE, incomingSig);

        const [storedDecks, storedQuestions, storedRecords, storedBlobs] = await Promise.all([
          examDb.getAllDecks(),
          examDb.getAllQuestions(),
          examDb.getAllReviewRecords(),
          examDb.getAllImageBlobMeta(),
        ]);

        if (!cancelled) {
          const sortedDecks = sortDecksFast(storedDecks);
          const sortedQuestions = [...storedQuestions].sort(compareQuestionsFast);
          const recMap: Record<string, ReviewRecord> = {};
          for (const rec of storedRecords) {
            recMap[rec.questionId] = rec;
          }

          startTransition(() => {
            setDecks(sortedDecks);
            setAllQuestions(sortedQuestions);
            setReviewRecords(recMap);
            setImageBlobsMeta(storedBlobs);
            setIsUsingFallback(usedFallback);
            setIdbReady(true);
            setIsLoadingStore(false);
          });
        }
      } catch {
        if (!cancelled) {
          setDecks(builtInDecks);
          setAllQuestions([...builtInList].sort(compareQuestionsFast));
          setIsUsingFallback(usedFallback);
          setIdbReady(false);
          setIsLoadingStore(false);
        }
      }
    }

    bootstrapIndexedDB();
    return () => {
      cancelled = true;
    };
  }, []);

  // Single-pass derived catalog indices (only recomputed when allQuestions changes)
  const catalogIndex = useMemo(() => {
    const builtIn: Question[] = [];
    const map = new Map<string, Question>();
    const examCodeSet = new Set<string>();
    const examSessionLabels: Record<string, string> = {};
    const subjectBuckets = new Map<number, string[]>();
    const subjectScopes = new Map<number, string>();
    for (const s of BUILT_IN_SUBJECTS) {
      subjectBuckets.set(s.subject_no, []);
    }

    for (const q of allQuestions) {
      map.set(q.id, q);
      if (q.exam_code) {
        examCodeSet.add(q.exam_code);
        if (q.session_label && !examSessionLabels[q.exam_code]) {
          examSessionLabels[q.exam_code] = q.session_label;
        }
      }
      if (q.deckId.startsWith('builtin-')) {
        builtIn.push(q);
        const bucket = subjectBuckets.get(q.subject_no);
        if (bucket) bucket.push(q.id);
        if (q.subject_scope && !subjectScopes.has(q.subject_no)) {
          subjectScopes.set(q.subject_no, q.subject_scope);
        }
      }
    }

    const examCodes = Array.from(examCodeSet).sort((a, b) => {
      if (a.length !== b.length) return b.length - a.length;
      return a < b ? 1 : a > b ? -1 : 0;
    });

    return {
      builtInQuestions: builtIn,
      questionMap: map,
      availableExamCodes: examCodes,
      examSessionLabels,
      subjectBuckets,
      subjectScopes,
    };
  }, [allQuestions]);

  const customDecks = useMemo(() => decks.filter((d) => !d.isBuiltIn), [decks]);

  /**
   * Single-Pass O(N) Dashboard Metrics & SM-2 Due Queue:
   * Computes total questions, today's due count, wrong count, overall accuracy,
   * and all 4 built-in subjects' progress/accuracy in ONE single loop (<1ms for 1,920 questions).
   */
  const { dashboardStats, dueQuestions } = useMemo(() => {
    const now = Date.now();
    let answered = 0;
    let correct = 0;
    let wrongMarked = 0;
    let scheduledCount = 0;
    let earliestUpcoming: number | null = null;
    const dueList: Array<{ q: Question; dueAt: number }> = [];

    const subjAgg = new Map<
      number,
      { total: number; answered: number; correct: number; due: number }
    >();
    for (const s of BUILT_IN_SUBJECTS) {
      subjAgg.set(s.subject_no, { total: 0, answered: 0, correct: 0, due: 0 });
    }

    for (const q of allQuestions) {
      const isBuiltIn = q.deckId.startsWith('builtin-');
      const sAgg = isBuiltIn ? subjAgg.get(q.subject_no) : undefined;
      if (sAgg) sAgg.total += 1;

      const rec = reviewRecords[q.id];
      if (!rec) continue;

      if ((rec.attempts ?? 0) > 0) {
        answered += 1;
        if (rec.isCorrect) correct += 1;
        if (sAgg) {
          sAgg.answered += 1;
          if (rec.isCorrect) sAgg.correct += 1;
        }
      }

      if (rec.isWrongMarked) {
        wrongMarked += 1;
      }

      if (rec.nextReviewDate !== null) {
        scheduledCount += 1;
        if (rec.nextReviewDate <= now) {
          dueList.push({ q, dueAt: rec.nextReviewDate });
          if (sAgg) sAgg.due += 1;
        } else if (earliestUpcoming === null || rec.nextReviewDate < earliestUpcoming) {
          earliestUpcoming = rec.nextReviewDate;
        }
      }
    }

    // Sort overdue questions most-overdue first
    dueList.sort((a, b) => a.dueAt - b.dueAt);

    const subjectStats: SubjectDashboardStat[] = BUILT_IN_SUBJECTS.map((subj) => {
      const agg = subjAgg.get(subj.subject_no) ?? { total: 0, answered: 0, correct: 0, due: 0 };
      return {
        ...subj,
        description: catalogIndex.subjectScopes.get(subj.subject_no) ?? subj.description,
        questionIds: catalogIndex.subjectBuckets.get(subj.subject_no) ?? [],
        total: agg.total,
        answered: agg.answered,
        correct: agg.correct,
        due: agg.due,
        accuracy: agg.answered > 0 ? Math.round((agg.correct / agg.answered) * 100) : 0,
      };
    });

    const stats: DashboardStats = {
      total: allQuestions.length,
      answered,
      correct,
      accuracy: answered > 0 ? Math.round((correct / answered) * 100) : 0,
      wrongMarked,
      dueCount: dueList.length,
      scheduledCount,
      earliestUpcoming,
      subjectStats,
    };

    return {
      dashboardStats: stats,
      dueQuestions: dueList.map((item) => item.q),
    };
  }, [allQuestions, catalogIndex.subjectBuckets, catalogIndex.subjectScopes, reviewRecords]);

  const setTheme = useCallback((theme: ThemeMode) => {
    setSettings((prev) => ({ ...prev, theme }));
  }, []);

  const cycleTheme = useCallback(() => {
    setSettings((prev) => {
      const next: ThemeMode =
        prev.theme === 'system' ? 'light' : prev.theme === 'light' ? 'dark' : 'system';
      return { ...prev, theme: next };
    });
  }, []);

  const setFontSize = useCallback((fontSize: FontSizeMode) => {
    setSettings((prev) => ({ ...prev, fontSize }));
  }, []);

  const setConfirmBeforeSubmit = useCallback((confirmBeforeSubmit: boolean) => {
    setSettings((prev) => ({ ...prev, confirmBeforeSubmit }));
  }, []);

  const setSwipeNavigation = useCallback((swipeNavigation: boolean) => {
    setSettings((prev) => ({ ...prev, swipeNavigation }));
  }, []);

  const persistRecord = useCallback((nextRecord: ReviewRecord) => {
    setReviewRecords((prev) => ({
      ...prev,
      [nextRecord.questionId]: nextRecord,
    }));
    examDb.putReviewRecord(nextRecord).catch(() => {});
  }, []);

  const recordAnswer = useCallback(
    (question: Question, choice: OptionKey): { isCorrect: boolean; record: ReviewRecord } => {
      const correct = isChoiceCorrect(question, choice);
      const now = Date.now();
      const existing = recordsRef.current[question.id] ?? createDefaultReviewRecord(question.id);

      const nextRecord: ReviewRecord = {
        ...existing,
        lastChoice: choice,
        isCorrect: correct,
        attempts: (existing.attempts ?? 0) + 1,
        wrongCount: existing.wrongCount + (correct ? 0 : 1),
        isWrongMarked: correct ? existing.isWrongMarked : true,
        correctStreak: correct ? existing.correctStreak + 1 : 0,
        lastReviewedAt: now,
      };

      persistRecord(nextRecord);
      return { isCorrect: correct, record: nextRecord };
    },
    [persistRecord]
  );

  const recordMultiAnswer = useCallback(
    (question: Question, choices: OptionKey[]): { isCorrect: boolean; record: ReviewRecord } => {
      const correct = isMultipleChoiceCorrect(question, choices);
      const now = Date.now();
      const existing = recordsRef.current[question.id] ?? createDefaultReviewRecord(question.id);

      const nextRecord: ReviewRecord = {
        ...existing,
        lastChoice: choices[0] ?? null,
        lastChoices: [...choices].sort(),
        isCorrect: correct,
        attempts: (existing.attempts ?? 0) + 1,
        wrongCount: existing.wrongCount + (correct ? 0 : 1),
        isWrongMarked: correct ? existing.isWrongMarked : true,
        correctStreak: correct ? existing.correctStreak + 1 : 0,
        lastReviewedAt: now,
      };

      persistRecord(nextRecord);
      return { isCorrect: correct, record: nextRecord };
    },
    [persistRecord]
  );

  const recordShortReveal = useCallback(
    (question: Question, selfMarkedCorrect: boolean): ReviewRecord => {
      const now = Date.now();
      const existing = recordsRef.current[question.id] ?? createDefaultReviewRecord(question.id);
      const nextRecord: ReviewRecord = {
        ...existing,
        isCorrect: selfMarkedCorrect,
        attempts: (existing.attempts ?? 0) + 1,
        wrongCount: existing.wrongCount + (selfMarkedCorrect ? 0 : 1),
        isWrongMarked: selfMarkedCorrect ? existing.isWrongMarked : true,
        correctStreak: selfMarkedCorrect ? existing.correctStreak + 1 : 0,
        lastReviewedAt: now,
      };
      persistRecord(nextRecord);
      return nextRecord;
    },
    [persistRecord]
  );

  const rateSM2 = useCallback(
    (questionId: string, rating: SM2Rating): ReviewRecord => {
      const now = Date.now();
      const existing = recordsRef.current[questionId] ?? createDefaultReviewRecord(questionId);
      const sm2 = calculateSM2(existing, rating, now);

      const nextRecord: ReviewRecord = {
        ...existing,
        repetitions: sm2.repetitions,
        interval: sm2.interval,
        easeFactor: sm2.easeFactor,
        nextReviewDate: sm2.nextReviewDate,
        lastReviewedAt: now,
        isWrongMarked: sm2.markWrong ? true : existing.isWrongMarked,
      };

      persistRecord(nextRecord);
      return nextRecord;
    },
    [persistRecord]
  );

  const recordBatchAnswers = useCallback(
    (answers: Array<{ question: Question; choice: OptionKey }>) => {
      const now = Date.now();
      const updatedList: ReviewRecord[] = [];
      const nextMap = { ...recordsRef.current };

      for (const { question, choice } of answers) {
        const correct = isChoiceCorrect(question, choice);
        const existing = nextMap[question.id] ?? createDefaultReviewRecord(question.id);
        const nextRec: ReviewRecord = {
          ...existing,
          lastChoice: choice,
          isCorrect: correct,
          attempts: (existing.attempts ?? 0) + 1,
          wrongCount: existing.wrongCount + (correct ? 0 : 1),
          isWrongMarked: correct ? existing.isWrongMarked : true,
          correctStreak: correct ? existing.correctStreak + 1 : 0,
          lastReviewedAt: now,
        };
        nextMap[question.id] = nextRec;
        updatedList.push(nextRec);
      }

      setReviewRecords(nextMap);
      examDb.putReviewRecords(updatedList).catch(() => {});
    },
    []
  );

  const toggleWrongMark = useCallback(
    (questionId: string): boolean => {
      const existing = recordsRef.current[questionId] ?? createDefaultReviewRecord(questionId);
      const nextMarked = !existing.isWrongMarked;
      const nextRecord: ReviewRecord = {
        ...existing,
        isWrongMarked: nextMarked,
        correctStreak: nextMarked ? 0 : existing.correctStreak,
        lastReviewedAt: existing.lastReviewedAt ?? Date.now(),
      };
      persistRecord(nextRecord);
      return nextMarked;
    },
    [persistRecord]
  );

  const setWrongMark = useCallback(
    (questionId: string, marked: boolean) => {
      const existing = recordsRef.current[questionId] ?? createDefaultReviewRecord(questionId);
      const nextRecord: ReviewRecord = {
        ...existing,
        isWrongMarked: marked,
        correctStreak: marked ? 0 : existing.correctStreak,
      };
      persistRecord(nextRecord);
    },
    [persistRecord]
  );

  const saveUserNote = useCallback(
    (questionId: string, userNote: string) => {
      const existing = recordsRef.current[questionId] ?? createDefaultReviewRecord(questionId);
      const nextRecord: ReviewRecord = {
        ...existing,
        userNote,
      };
      persistRecord(nextRecord);
    },
    [persistRecord]
  );

  const addExamHistory = useCallback((entry: ExamHistoryEntry) => {
    setExamHistory((prev) => [entry, ...prev].slice(0, 30));
  }, []);

  const resetProgressForIds = useCallback((questionIds?: string[]) => {
    if (!questionIds) {
      setReviewRecords({});
      setExamHistory([]);
      examDb.deleteReviewRecords(undefined).catch(() => {});
      return;
    }
    const idSet = new Set(questionIds);
    setReviewRecords((prev) => {
      const next: Record<string, ReviewRecord> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!idSet.has(k)) next[k] = v;
      }
      return next;
    });
    examDb.deleteReviewRecords(questionIds).catch(() => {});
  }, []);

  const commitImportedDeck = useCallback(
    async (
      deckName: string,
      deckId: string,
      questions: Question[],
      stagedImages: StagedImageBlob[]
    ): Promise<{ ok: boolean; count: number; imageCount: number }> => {
      if (questions.length === 0) {
        return { ok: false, count: 0, imageCount: 0 };
      }

      const now = Date.now();
      const finalName = deckName.trim() || `匯入題庫 (${new Date().toLocaleDateString('zh-TW')})`;
      const newDeck: Deck = {
        id: deckId,
        name: finalName,
        shortName: finalName.slice(0, 14),
        description: `外部匯入題庫（共 ${questions.length} 題）`,
        isBuiltIn: false,
        questionCount: questions.length,
        createdAt: now,
        updatedAt: now,
      };

      await examDb.putDecks([newDeck]);
      await examDb.putQuestions(questions);

      for (const img of stagedImages) {
        await examDb.putImageBlob(img.deckId, img.filename, img.blob);
      }

      const [freshDecks, freshQs, freshBlobs] = await Promise.all([
        examDb.getAllDecks(),
        examDb.getAllQuestions(),
        examDb.getAllImageBlobMeta(),
      ]);

      startTransition(() => {
        setDecks(sortDecksFast(freshDecks));
        setAllQuestions([...freshQs].sort(compareQuestionsFast));
        setImageBlobsMeta(freshBlobs);
      });

      return { ok: true, count: questions.length, imageCount: stagedImages.length };
    },
    []
  );

  const deleteCustomDeck = useCallback(async (deckId: string) => {
    if (deckId.startsWith('builtin-')) return;
    await examDb.deleteDeckAndAssets(deckId);
    setDecks((prev) => prev.filter((d) => d.id !== deckId));
    setAllQuestions((prev) => prev.filter((q) => q.deckId !== deckId));
    setImageBlobsMeta((prev) => prev.filter((m) => m.deckId !== deckId));
  }, []);

  const uploadImageBlobs = useCallback(
    async (deckId: string, files: File[]): Promise<ImageBlobMeta[]> => {
      const uploaded: ImageBlobMeta[] = [];
      for (const file of files) {
        const entry = await examDb.putImageBlob(deckId, file.name, file);
        const { blob, ...meta } = entry;
        uploaded.push({ ...meta, size: blob.size });
      }
      const freshMeta = await examDb.getAllImageBlobMeta();
      setImageBlobsMeta(freshMeta);
      return uploaded;
    },
    []
  );

  const deleteImageBlob = useCallback(async (key: string) => {
    await examDb.deleteImageBlob(key);
    setImageBlobsMeta((prev) => prev.filter((m) => m.key !== key));
  }, []);

  const createBackupPayload = useCallback((): StudyBackupPayload => {
    return {
      version: 3,
      exportedAt: Date.now(),
      settings,
      reviewRecords: Object.values(recordsRef.current),
    };
  }, [settings]);

  const restoreBackupPayload = useCallback(
    async (raw: unknown): Promise<{ ok: boolean; recordCount?: number; error?: string }> => {
      if (!raw || typeof raw !== 'object') {
        return { ok: false, error: '備份檔案格式無效。' };
      }

      const data = raw as Partial<StudyBackupPayload> & {
        progress?: Record<
          string,
          {
            questionId: string;
            lastChoice: OptionKey | null;
            isCorrect: boolean | null;
            attempts: number;
            wrongCount: number;
            inWrongBook: boolean;
            mastered: boolean;
            flagged: boolean;
            note: string;
            updatedAt: number;
          }
        >;
      };

      let incomingRecords: ReviewRecord[] = [];
      if (Array.isArray(data.reviewRecords)) {
        incomingRecords = data.reviewRecords;
      } else if (data.progress && typeof data.progress === 'object') {
        incomingRecords = Object.values(data.progress).map((old) => ({
          questionId: old.questionId,
          isWrongMarked: Boolean((old.inWrongBook && !old.mastered) || old.flagged),
          wrongCount: old.wrongCount ?? 0,
          correctStreak: old.isCorrect ? 1 : 0,
          repetitions: old.isCorrect ? 1 : 0,
          interval: old.isCorrect ? 1 : 0,
          easeFactor: 2.5,
          nextReviewDate: null,
          lastReviewedAt: old.updatedAt ?? null,
          userNote: old.note ?? '',
          lastChoice: old.lastChoice ?? null,
          isCorrect: old.isCorrect ?? null,
          attempts: old.attempts ?? 0,
        }));
      } else {
        return { ok: false, error: '備份檔案缺少學習紀錄資料（reviewRecords）。' };
      }

      if (data.settings) {
        setSettings((prev) => normalizeSettings({ ...prev, ...data.settings }));
      }

      await examDb.putReviewRecords(incomingRecords);
      const nextMap: Record<string, ReviewRecord> = { ...recordsRef.current };
      for (const rec of incomingRecords) {
        nextMap[rec.questionId] = rec;
      }
      setReviewRecords(nextMap);

      return { ok: true, recordCount: incomingRecords.length };
    },
    []
  );

  return {
    settings,
    resolvedDark,
    setTheme,
    cycleTheme,
    setFontSize,
    setConfirmBeforeSubmit,
    setSwipeNavigation,
    decks,
    customDecks,
    builtInQuestions: catalogIndex.builtInQuestions,
    allQuestions,
    questionMap: catalogIndex.questionMap,
    availableExamCodes: catalogIndex.availableExamCodes,
    examSessionLabels: catalogIndex.examSessionLabels,
    dashboardStats,
    dueQuestions,
    isUsingFallback,
    isLoadingStore,
    idbReady,
    reviewRecords,
    imageBlobsMeta,
    examHistory,
    recordAnswer,
    recordMultiAnswer,
    recordShortReveal,
    rateSM2,
    recordBatchAnswers,
    toggleWrongMark,
    setWrongMark,
    saveUserNote,
    addExamHistory,
    resetProgressForIds,
    commitImportedDeck,
    deleteCustomDeck,
    uploadImageBlobs,
    deleteImageBlob,
    createBackupPayload,
    restoreBackupPayload,
  };
}
