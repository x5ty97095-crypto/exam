import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  FileText,
  Grid,
  Play,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { isChoiceCorrect, isMultipleChoiceCorrect } from '../data/fallbackQuestions';
import {
  ExamHistoryEntry,
  OPTION_KEYS,
  OptionKey,
  Question,
  QuestionType,
  QuizSession,
  ReviewRecord,
  SM2Rating,
} from '../types/exam';
import { formatNextReviewRelative, previewAllSM2Ratings } from '../utils/sm2';
import { StartQuizConfig } from './HomeView';
import { MobilePinnedThumbnailBar, QuestionImages } from './QuestionImages';

interface QuizViewProps {
  session: QuizSession | null;
  questionMap: Map<string, Question>;
  allQuestions: Question[];
  dueQuestions: Question[];
  reviewRecords: Record<string, ReviewRecord>;
  isLightboxOpen: boolean;
  confirmBeforeSubmit: boolean;
  swipeNavigation: boolean;
  onUpdateSession: (updater: (prev: QuizSession | null) => QuizSession | null) => void;
  onStartQuiz: (config: StartQuizConfig) => void;
  onRecordAnswer: (
    question: Question,
    choice: OptionKey
  ) => { isCorrect: boolean; record: ReviewRecord };
  onRecordMultiAnswer: (
    question: Question,
    choices: OptionKey[]
  ) => { isCorrect: boolean; record: ReviewRecord };
  onRecordShortReveal: (question: Question, selfMarkedCorrect: boolean) => ReviewRecord;
  onRateSM2: (questionId: string, rating: SM2Rating) => ReviewRecord;
  onRecordBatchAnswers: (answers: Array<{ question: Question; choice: OptionKey }>) => void;
  onAddExamHistory: (entry: ExamHistoryEntry) => void;
  onToggleWrongMark: (questionId: string) => boolean;
  onSetWrongMark: (questionId: string, marked: boolean) => void;
  onSaveUserNote: (questionId: string, note: string) => void;
  onOpenLightbox: (images: string[], index: number) => void;
  onNotify: (message: string) => void;
}

function formatTimer(sec: number): string {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

const SM2_BUTTONS: Array<{
  rating: SM2Rating;
  label: string;
  tone: 'wrong' | 'warn' | 'accent' | 'correct';
}> = [
  { rating: 0, label: '忘記', tone: 'wrong' },
  { rating: 1, label: '困難', tone: 'warn' },
  { rating: 2, label: '良好', tone: 'accent' },
  { rating: 3, label: '簡單', tone: 'correct' },
];

const TYPE_LABELS: Record<QuestionType, string> = {
  single: '單選題',
  multiple: '複選題',
  boolean: '是非題',
  short: '簡答題',
};

export function QuizView({
  session,
  questionMap,
  allQuestions,
  dueQuestions,
  reviewRecords,
  isLightboxOpen,
  confirmBeforeSubmit,
  swipeNavigation,
  onUpdateSession,
  onStartQuiz,
  onRecordAnswer,
  onRecordMultiAnswer,
  onRecordShortReveal,
  onRateSM2,
  onRecordBatchAnswers,
  onAddExamHistory,
  onToggleWrongMark,
  onSetWrongMark,
  onSaveUserNote,
  onOpenLightbox,
  onNotify,
}: QuizViewProps) {
  const [isGridOpen, setIsGridOpen] = useState(false);
  const [isSubmitConfirmOpen, setIsSubmitConfirmOpen] = useState(false);
  const [showExamSummary, setShowExamSummary] = useState(false);
  const [isMobilePinned, setIsMobilePinned] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSavedTick, setNoteSavedTick] = useState(false);
  const [shortScratchpad, setShortScratchpad] = useState('');

  const sm2BaseSnapshotRef = useRef<Record<string, ReviewRecord | undefined>>({});
  const swipeStateRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    active: boolean;
  }>({ startX: 0, startY: 0, startTime: 0, active: false });

  const displayQuestionIds = useMemo(() => {
    if (!session) return [];
    if (session.mode === 'exam' && session.isSubmitted && session.reviewFilter === 'wrong') {
      return session.questionIds.filter((id) => {
        const q = questionMap.get(id);
        if (!q) return false;
        const choice = session.sessionAnswers[id];
        return !choice || !isChoiceCorrect(q, choice);
      });
    }
    return session.questionIds;
  }, [questionMap, session]);

  const safeIndex =
    session && displayQuestionIds.length > 0
      ? Math.min(session.currentIndex, displayQuestionIds.length - 1)
      : 0;
  const currentQuestionId = displayQuestionIds[safeIndex];
  const currentQuestion = currentQuestionId ? questionMap.get(currentQuestionId) ?? null : null;
  const currentRecord = currentQuestion ? reviewRecords[currentQuestion.id] : undefined;

  useEffect(() => {
    setIsMobilePinned(false);
    setNoteDraft(currentRecord?.userNote ?? '');
    setNoteSavedTick(false);
    setShortScratchpad('');
    if (currentQuestionId && !(currentQuestionId in sm2BaseSnapshotRef.current)) {
      sm2BaseSnapshotRef.current[currentQuestionId] = reviewRecords[currentQuestionId];
    }
  }, [currentQuestionId, session?.id]);

  useEffect(() => {
    sm2BaseSnapshotRef.current = {};
  }, [session?.id]);

  // Countdown timer for Mock Exam
  useEffect(() => {
    if (!session || session.mode !== 'exam' || session.isSubmitted) return;

    const timer = window.setInterval(() => {
      onUpdateSession((prev) => {
        if (!prev || prev.mode !== 'exam' || prev.isSubmitted) return prev;
        if (prev.remainingSec <= 1) {
          return { ...prev, remainingSec: 0 };
        }
        return { ...prev, remainingSec: prev.remainingSec - 1 };
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [session?.id, session?.mode, session?.isSubmitted, onUpdateSession]);

  useEffect(() => {
    if (session && session.mode === 'exam' && !session.isSubmitted && session.remainingSec === 0) {
      finalizeExamSubmission();
      onNotify('測驗時間到，已自動交卷並結算成績');
    }
  }, [session?.remainingSec, session?.mode, session?.isSubmitted]);

  const finalizeExamSubmission = () => {
    if (!session || session.isSubmitted) return;

    const batch: Array<{ question: Question; choice: OptionKey }> = [];
    const wrongIds: string[] = [];
    let correctCount = 0;
    const subjectAgg = new Map<string, { total: number; correct: number }>();

    for (const qid of session.questionIds) {
      const q = questionMap.get(qid);
      if (!q) continue;
      const choice = session.sessionAnswers[qid];
      const correct = choice ? isChoiceCorrect(q, choice) : false;

      if (choice) {
        batch.push({ question: q, choice });
      }
      if (correct) {
        correctCount += 1;
      } else {
        wrongIds.push(qid);
      }

      const agg = subjectAgg.get(q.subject_name) ?? { total: 0, correct: 0 };
      agg.total += 1;
      if (correct) agg.correct += 1;
      subjectAgg.set(q.subject_name, agg);
    }

    if (batch.length > 0) {
      onRecordBatchAnswers(batch);
    }

    const total = session.questionIds.length;
    const score = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    const durationSec = Math.max(1, session.timeLimitSec - session.remainingSec);

    onAddExamHistory({
      id: `exam-${Date.now()}`,
      title: session.title,
      completedAt: Date.now(),
      totalQuestions: total,
      correctCount,
      score,
      durationSec,
      timeLimitSec: session.timeLimitSec,
      subjectBreakdown: Array.from(subjectAgg.entries()).map(([subjectName, v]) => ({
        subjectName,
        total: v.total,
        correct: v.correct,
      })),
      wrongQuestionIds: wrongIds,
      questionIds: session.questionIds,
    });

    onUpdateSession((prev) => (prev ? { ...prev, isSubmitted: true } : null));
    setIsSubmitConfirmOpen(false);
    setShowExamSummary(true);
  };

  const handleSaveCurrentNote = (showToast: boolean) => {
    if (!currentQuestion) return;
    const existing = currentRecord?.userNote ?? '';
    if (noteDraft !== existing || showToast) {
      onSaveUserNote(currentQuestion.id, noteDraft);
      setNoteSavedTick(true);
      if (showToast) {
        onNotify('個人筆記已儲存至 IndexedDB');
      }
    }
  };

  const commitSingleChoice = (choice: OptionKey) => {
    if (!session || !currentQuestion) return;
    sm2BaseSnapshotRef.current[currentQuestion.id] = reviewRecords[currentQuestion.id];
    onRecordAnswer(currentQuestion, choice);
    onUpdateSession((prev) => {
      if (!prev) return null;
      const nextPending = { ...(prev.pendingAnswers ?? {}) };
      delete nextPending[currentQuestion.id];
      return {
        ...prev,
        pendingAnswers: nextPending,
        sessionAnswers: { ...prev.sessionAnswers, [currentQuestion.id]: choice },
        revealedIds: { ...prev.revealedIds, [currentQuestion.id]: true },
      };
    });
  };

  const handleSelectOption = (choice: OptionKey) => {
    if (!session || !currentQuestion) return;
    const qType: QuestionType = currentQuestion.questionType ?? 'single';

    if (qType === 'multiple') {
      if (session.mode !== 'exam' && session.revealedIds[currentQuestion.id]) return;
      if (session.mode === 'exam' && session.isSubmitted) return;
      onUpdateSession((prev) => {
        if (!prev) return null;
        const currentList = prev.sessionMultiAnswers?.[currentQuestion.id] ?? [];
        const exists = currentList.includes(choice);
        const nextList = exists
          ? currentList.filter((k) => k !== choice)
          : [...currentList, choice].sort();
        return {
          ...prev,
          sessionMultiAnswers: {
            ...(prev.sessionMultiAnswers ?? {}),
            [currentQuestion.id]: nextList,
          },
        };
      });
      return;
    }

    if (session.mode !== 'exam') {
      if (session.revealedIds[currentQuestion.id]) return;
      // Anti-misclick confirm-before-submit mode: highlight only until user taps Confirm
      if (confirmBeforeSubmit) {
        onUpdateSession((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            pendingAnswers: {
              ...(prev.pendingAnswers ?? {}),
              [currentQuestion.id]: choice,
            },
          };
        });
        return;
      }
      commitSingleChoice(choice);
    } else {
      if (session.isSubmitted) return;
      onUpdateSession((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          sessionAnswers: { ...prev.sessionAnswers, [currentQuestion.id]: choice },
        };
      });
    }
  };

  const handleConfirmPendingChoice = () => {
    if (!session || !currentQuestion) return;
    const pending = session.pendingAnswers?.[currentQuestion.id];
    if (!pending) return;
    commitSingleChoice(pending);
  };

  const handleSubmitMultipleChoice = () => {
    if (!session || !currentQuestion) return;
    const chosen = session.sessionMultiAnswers?.[currentQuestion.id] ?? [];
    if (chosen.length === 0) return;

    sm2BaseSnapshotRef.current[currentQuestion.id] = reviewRecords[currentQuestion.id];
    onRecordMultiAnswer(currentQuestion, chosen);
    onUpdateSession((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        revealedIds: { ...prev.revealedIds, [currentQuestion.id]: true },
      };
    });
  };

  const handleRevealShortAnswer = () => {
    if (!session || !currentQuestion) return;
    sm2BaseSnapshotRef.current[currentQuestion.id] = reviewRecords[currentQuestion.id];
    onUpdateSession((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        revealedIds: { ...prev.revealedIds, [currentQuestion.id]: true },
      };
    });
  };

  const handlePickSM2Rating = (rating: SM2Rating) => {
    if (!session || !currentQuestion) return;
    const baseRec = sm2BaseSnapshotRef.current[currentQuestion.id] ?? currentRecord;
    const previews = previewAllSM2Ratings(baseRec);
    const chosenPreview = previews[rating];

    // For short-answer questions, also record attempt outcome when rating via SM-2
    if ((currentQuestion.questionType ?? 'single') === 'short') {
      onRecordShortReveal(currentQuestion, rating > 0);
    }

    onRateSM2(currentQuestion.id, rating);

    onUpdateSession((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        sessionRatings: { ...prev.sessionRatings, [currentQuestion.id]: rating },
      };
    });

    const labelMap: Record<SM2Rating, string> = {
      0: '忘記（已加入錯題本 · 當日重刷）',
      1: `困難（下次複習：${chosenPreview.previewLabel}）`,
      2: `良好（下次複習：${chosenPreview.previewLabel}）`,
      3: `簡單（下次複習：${chosenPreview.previewLabel}）`,
    };
    onNotify(labelMap[rating]);
  };

  const goPrev = () => {
    if (!session || safeIndex <= 0) return;
    handleSaveCurrentNote(false);
    onUpdateSession((prev) =>
      prev ? { ...prev, currentIndex: Math.max(0, safeIndex - 1) } : null
    );
  };

  const goNext = () => {
    if (!session) return;
    handleSaveCurrentNote(false);
    if (safeIndex < displayQuestionIds.length - 1) {
      onUpdateSession((prev) =>
        prev
          ? { ...prev, currentIndex: Math.min(displayQuestionIds.length - 1, safeIndex + 1) }
          : null
      );
    } else {
      onNotify('已是本回最後一題');
    }
  };

  // Keyboard shortcuts: 1-4 select options, Enter submit/next, F toggle wrong mark
  useEffect(() => {
    if (
      !session ||
      !currentQuestion ||
      isLightboxOpen ||
      isGridOpen ||
      isSubmitConfirmOpen ||
      showExamSummary
    ) {
      return;
    }

    const qType: QuestionType = currentQuestion.questionType ?? 'single';
    const isRevealedNow =
      session.mode !== 'exam'
        ? Boolean(session.revealedIds[currentQuestion.id])
        : session.isSubmitted;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (qType !== 'short' && (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4')) {
        const keyMap: Record<string, OptionKey> = { '1': 'A', '2': 'B', '3': 'C', '4': 'D' };
        const picked = keyMap[e.key];
        if (currentQuestion.options[picked]) {
          e.preventDefault();
          handleSelectOption(picked);
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (
          confirmBeforeSubmit &&
          (qType === 'single' || qType === 'boolean') &&
          !isRevealedNow &&
          session.mode !== 'exam'
        ) {
          const pending = session.pendingAnswers?.[currentQuestion.id];
          if (pending) {
            commitSingleChoice(pending);
            return;
          }
        }
        if (qType === 'multiple' && !isRevealedNow && session.mode !== 'exam') {
          const chosen = session.sessionMultiAnswers?.[currentQuestion.id] ?? [];
          if (chosen.length > 0) {
            handleSubmitMultipleChoice();
            return;
          }
        }
        if (qType === 'short' && !isRevealedNow && session.mode !== 'exam') {
          handleRevealShortAnswer();
          return;
        }
        goNext();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        const nextMarked = onToggleWrongMark(currentQuestion.id);
        onNotify(nextMarked ? '已標記加入錯題本' : '已移出錯題本');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!session || session.questionIds.length === 0) {
    return (
      <div className="flex-1 overflow-y-auto flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center space-y-4">
          <h2 className="text-lg font-bold text-[var(--text-primary)]">選擇刷題模式立即開始</h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            可依 SM-2 記憶曲線複習今日到期題目，或開始一般練習建立複習排程。
          </p>
          <div className="flex flex-col gap-2.5 pt-1">
            {dueQuestions.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onStartQuiz({
                    title: `記憶曲線到期複習（${dueQuestions.length} 題）`,
                    mode: 'sm2',
                    questionIds: dueQuestions.map((q) => q.id),
                  })
                }
                className="min-h-[48px] px-4 rounded-xl bg-[var(--accent)] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90"
              >
                <Brain className="w-4 h-4" />
                <span>記憶曲線到期複習（{dueQuestions.length} 題）</span>
              </button>
            )}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={allQuestions.length === 0}
                onClick={() =>
                  onStartQuiz({
                    title: '全科綜合（一般練習）',
                    mode: 'practice',
                    questionIds: allQuestions.map((q) => q.id),
                  })
                }
                className={`flex-1 min-h-[48px] px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40 ${
                  dueQuestions.length === 0
                    ? 'bg-[var(--accent)] text-white hover:opacity-90'
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)]'
                }`}
              >
                <Play className="w-4 h-4" />
                <span>一般練習</span>
              </button>
              <button
                type="button"
                disabled={allQuestions.length === 0}
                onClick={() =>
                  onStartQuiz({
                    title: '快速計時模擬考',
                    mode: 'exam',
                    questionIds: allQuestions.slice(0, 40).map((q) => q.id),
                    timeLimitSec: Math.min(40, allQuestions.length) * 60,
                  })
                }
                className="flex-1 min-h-[48px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[var(--bg-muted)] disabled:opacity-40"
              >
                <Clock className="w-4 h-4 text-[var(--accent)]" />
                <span>計時模擬考</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Mock Exam Summary View
  if (session.mode === 'exam' && session.isSubmitted && showExamSummary) {
    let correctCount = 0;
    const wrongIds: string[] = [];
    const subjMap = new Map<string, { total: number; correct: number }>();

    for (const qid of session.questionIds) {
      const q = questionMap.get(qid);
      if (!q) continue;
      const choice = session.sessionAnswers[qid];
      const ok = choice ? isChoiceCorrect(q, choice) : false;
      if (ok) correctCount += 1;
      else wrongIds.push(qid);
      const entry = subjMap.get(q.subject_name) ?? { total: 0, correct: 0 };
      entry.total += 1;
      if (ok) entry.correct += 1;
      subjMap.set(q.subject_name, entry);
    }

    const total = session.questionIds.length;
    const score = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    const elapsedSec = Math.max(1, session.timeLimitSec - session.remainingSec);

    return (
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full md:max-w-[680px] lg:max-w-[820px] px-4 md:px-6 py-6 space-y-5">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 md:p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs text-[var(--text-secondary)]">模擬考成績結算</div>
                <h2 className="text-xl font-bold text-[var(--text-primary)] mt-1">{session.title}</h2>
              </div>
              <div className="text-right tabular-nums">
                <div
                  className={`text-3xl font-bold ${
                    score >= 60 ? 'text-[var(--status-correct)]' : 'text-[var(--status-wrong)]'
                  }`}
                >
                  {score} 分
                </div>
                <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                  答對 {correctCount} / {total} 題
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[var(--border-subtle)] tabular-nums">
              <div>
                <div className="text-xs text-[var(--text-secondary)]">正確率</div>
                <div className="text-base font-semibold mt-0.5">{score}%</div>
              </div>
              <div>
                <div className="text-xs text-[var(--text-secondary)]">錯題與未答</div>
                <div className="text-base font-semibold text-[var(--status-wrong)] mt-0.5">
                  {wrongIds.length} 題
                </div>
              </div>
              <div>
                <div className="text-xs text-[var(--text-secondary)]">作答用時</div>
                <div className="text-base font-semibold mt-0.5">{formatTimer(elapsedSec)}</div>
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
              <div className="text-xs font-semibold text-[var(--text-secondary)]">各科表現分析</div>
              <div className="space-y-2">
                {Array.from(subjMap.entries()).map(([name, val]) => {
                  const pct = val.total > 0 ? Math.round((val.correct / val.total) * 100) : 0;
                  return (
                    <div key={name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-[var(--text-primary)] font-medium">{name}</span>
                        <span className="text-[var(--text-secondary)]">
                          {val.correct}/{val.total}（{pct}%）
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--bg-muted)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--accent)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  onUpdateSession((prev) =>
                    prev ? { ...prev, reviewFilter: 'all', currentIndex: 0 } : null
                  );
                  setShowExamSummary(false);
                }}
                className="flex-1 min-h-[48px] px-4 rounded-xl bg-[var(--accent)] text-white text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                逐題檢視解析（{total} 題）
              </button>
              {wrongIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateSession((prev) =>
                      prev ? { ...prev, reviewFilter: 'wrong', currentIndex: 0 } : null
                    );
                    setShowExamSummary(false);
                  }}
                  className="flex-1 min-h-[48px] px-4 rounded-xl border border-[var(--status-wrong)] bg-[var(--status-wrong-soft)] text-[var(--status-wrong)] text-sm font-semibold hover:opacity-90 transition-opacity"
                >
                  僅檢視錯題（{wrongIds.length} 題）
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!currentQuestion) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center space-y-3 max-w-sm">
          <CheckCircle2 className="w-8 h-8 text-[var(--status-correct)] mx-auto" />
          <div className="text-base font-semibold">本回沒有錯題</div>
          <button
            type="button"
            onClick={() => {
              onUpdateSession((prev) =>
                prev ? { ...prev, reviewFilter: 'all', currentIndex: 0 } : null
              );
            }}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] text-white text-sm font-medium"
          >
            檢視全部試題
          </button>
        </div>
      </div>
    );
  }

  const qType: QuestionType = currentQuestion.questionType ?? 'single';
  const hasImages = currentQuestion.images && currentQuestion.images.length > 0;
  const selectedChoice = session.sessionAnswers[currentQuestion.id] ?? null;
  const pendingChoice = session.pendingAnswers?.[currentQuestion.id] ?? null;
  const selectedMultiChoices = session.sessionMultiAnswers?.[currentQuestion.id] ?? [];
  const isRevealed =
    session.mode !== 'exam'
      ? Boolean(session.revealedIds[currentQuestion.id])
      : session.isSubmitted;
  const isWrongMarked = Boolean(currentRecord?.isWrongMarked);
  const answeredCount = Object.keys(session.sessionAnswers).length;

  const isCorrectOutcome =
    qType === 'multiple'
      ? isMultipleChoiceCorrect(currentQuestion, selectedMultiChoices)
      : qType === 'short'
        ? currentRecord?.isCorrect ?? true
        : selectedChoice
          ? isChoiceCorrect(currentQuestion, selectedChoice)
          : false;

  const chosenSM2Rating = session.sessionRatings[currentQuestion.id];
  const sm2Previews = previewAllSM2Ratings(
    sm2BaseSnapshotRef.current[currentQuestion.id] ?? currentRecord
  );

  const showStreakRemovalPrompt =
    session.mode === 'wrong' &&
    isRevealed &&
    isCorrectOutcome &&
    isWrongMarked &&
    (currentRecord?.correctStreak ?? 0) >= 2 &&
    !session.streakPromptHandled[currentQuestion.id];

  const showSM2Bar = isRevealed && session.mode !== 'exam';
  const showConfirmSingleBar =
    confirmBeforeSubmit &&
    !isRevealed &&
    session.mode !== 'exam' &&
    (qType === 'single' || qType === 'boolean');
  const activeOptionKeys = OPTION_KEYS.filter((k) => Boolean(currentQuestion.options[k]));

  // Conflict-free horizontal swipe detection (excludes horizontal scrollers, multi-touch, page zoom, and lightbox)
  const hasHorizontallyScrollableAncestor = (
    target: EventTarget | null,
    boundary: HTMLElement
  ): boolean => {
    let el = target instanceof HTMLElement ? target : null;
    while (el && el !== boundary) {
      if (
        el.dataset.noSwipe === 'true' ||
        el.tagName === 'INPUT' ||
        el.tagName === 'TEXTAREA' ||
        el.tagName === 'SELECT' ||
        el.isContentEditable
      ) {
        return true;
      }
      if (el.scrollWidth > el.clientWidth + 4) {
        const style = window.getComputedStyle(el);
        if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
          return true;
        }
      }
      el = el.parentElement;
    }
    return false;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (
      !swipeNavigation ||
      isLightboxOpen ||
      isGridOpen ||
      isSubmitConfirmOpen ||
      showExamSummary
    ) {
      swipeStateRef.current.active = false;
      return;
    }

    // Exclude multi-touch pinch/zoom gestures and zoomed viewports
    if (e.touches.length !== 1) {
      swipeStateRef.current.active = false;
      return;
    }
    if (window.visualViewport && window.visualViewport.scale > 1.05) {
      swipeStateRef.current.active = false;
      return;
    }

    // Exclude horizontal scrollers, inputs, and marked no-swipe regions
    if (hasHorizontallyScrollableAncestor(e.target, e.currentTarget)) {
      swipeStateRef.current.active = false;
      return;
    }

    const touch = e.touches[0];
    swipeStateRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      active: true,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!swipeStateRef.current.active) return;
    // Cancel immediately if a second finger touches down (pinch/zoom)
    if (e.touches.length > 1) {
      swipeStateRef.current.active = false;
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const state = swipeStateRef.current;
    swipeStateRef.current.active = false;
    if (!state.active || !swipeNavigation || isLightboxOpen) return;
    if (e.changedTouches.length !== 1) return;

    const touch = e.changedTouches[0];
    const dx = touch.clientX - state.startX;
    const dy = touch.clientY - state.startY;
    const elapsed = Date.now() - state.startTime;

    // Require clear intentional horizontal swipe (distance >= 64px, predominantly horizontal, <= 650ms)
    if (elapsed > 650) return;
    if (Math.abs(dx) < 64) return;
    if (Math.abs(dx) < Math.abs(dy) * 1.6) return;

    if (dx < 0) {
      goNext();
    } else {
      goPrev();
    }
  };

  const handleTouchCancel = () => {
    swipeStateRef.current.active = false;
  };

  const stemSection = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-secondary)] tabular-nums">
        <span className="font-semibold text-[var(--accent)]">
          第 {currentQuestion.question_number} 題
        </span>
        {qType !== 'single' && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-[var(--text-primary)]">{TYPE_LABELS[qType]}</span>
          </>
        )}
        <span aria-hidden="true">·</span>
        <span>{currentQuestion.subject_name}</span>
        <span aria-hidden="true">·</span>
        <span>
          {currentQuestion.exam_code === 'EXT'
            ? '外部題庫'
            : currentQuestion.session_label &&
                currentQuestion.session_label !== `${currentQuestion.exam_code} 梯次`
              ? `${currentQuestion.exam_code} · ${currentQuestion.session_label}`
              : `${currentQuestion.exam_code} 梯次`}
        </span>
        {currentRecord?.nextReviewDate !== null && currentRecord?.nextReviewDate !== undefined && (
          <>
            <span aria-hidden="true">·</span>
            <span>{formatNextReviewRelative(currentRecord.nextReviewDate)}</span>
          </>
        )}
      </div>

      <div className="reading-stem font-medium text-[var(--text-primary)] whitespace-pre-wrap break-words">
        {currentQuestion.stem}
      </div>

      {hasImages && (
        <QuestionImages
          images={currentQuestion.images}
          onOpenLightbox={onOpenLightbox}
          showMobilePinButton={true}
          isPinnedOnMobile={isMobilePinned}
          onToggleMobilePin={() => setIsMobilePinned((v) => !v)}
        />
      )}
    </div>
  );

  const optionsAndFeedbackSection = (
    <div className="space-y-5">
      {/* Short Answer Mode vs Choice Modes (Single / Multiple / Boolean) */}
      {qType === 'short' ? (
        <div className="space-y-3">
          {!isRevealed ? (
            <>
              <textarea
                value={shortScratchpad}
                onChange={(e) => setShortScratchpad(e.target.value)}
                rows={4}
                placeholder="可在此先默寫簡答要點（選填），完成後點擊下方檢視參考答案..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 reading-option text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 resize-y"
              />
              <button
                type="button"
                onClick={handleRevealShortAnswer}
                className="w-full min-h-[52px] rounded-xl bg-[var(--accent)] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-92 transition-opacity"
              >
                <Eye className="w-4 h-4" />
                <span>顯示參考答案與解析</span>
              </button>
            </>
          ) : (
            <div className="rounded-xl border border-[var(--status-correct)] bg-[var(--status-correct-soft)] p-4 space-y-1.5">
              <div className="text-xs font-bold text-[var(--status-correct)]">參考答案</div>
              <div className="reading-option text-[var(--text-primary)] whitespace-pre-wrap">
                {currentQuestion.answer}
              </div>
              {shortScratchpad.trim() && (
                <div className="pt-2 mt-2 border-t border-[var(--status-correct)]/25 text-xs text-[var(--text-secondary)]">
                  您的作答草稿：{shortScratchpad}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div
            className="flex flex-col gap-3"
            role={qType === 'multiple' ? 'group' : 'radiogroup'}
            aria-label="試題選項"
          >
            {activeOptionKeys.map((key, idx) => {
              const text = currentQuestion.options[key];
              const isSelected =
                qType === 'multiple'
                  ? selectedMultiChoices.includes(key)
                  : isRevealed
                    ? selectedChoice === key
                    : selectedChoice === key || pendingChoice === key;
              const isAccepted =
                currentQuestion.is_all_credit || currentQuestion.accepted_answers.includes(key);

              let containerClasses =
                'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:border-[var(--accent)]';
              let badgeClasses =
                'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]';
              let stateLabel: string | null = null;

              if (!isRevealed) {
                if (isSelected) {
                  containerClasses =
                    'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]';
                  badgeClasses = 'border-[var(--accent)] bg-[var(--accent)] text-white';
                  stateLabel = showConfirmSingleBar ? '待確認' : '已選';
                }
              } else {
                if (isAccepted && isSelected) {
                  containerClasses =
                    'border-[var(--status-correct)] bg-[var(--status-correct-soft)] text-[var(--text-primary)]';
                  badgeClasses =
                    'border-[var(--status-correct)] bg-[var(--status-correct)] text-white';
                  stateLabel = '答對';
                } else if (isAccepted) {
                  containerClasses =
                    'border-[var(--status-correct)] bg-[var(--status-correct-soft)]/70 text-[var(--text-primary)]';
                  badgeClasses =
                    'border-[var(--status-correct)] bg-[var(--status-correct)] text-white';
                  stateLabel = currentQuestion.is_all_credit ? '一律給分' : '正解';
                } else if (isSelected && !isAccepted) {
                  containerClasses =
                    'border-[var(--status-wrong)] bg-[var(--status-wrong-soft)] text-[var(--text-primary)]';
                  badgeClasses =
                    'border-[var(--status-wrong)] bg-[var(--status-wrong)] text-white';
                  stateLabel = '誤選';
                } else {
                  containerClasses =
                    'border-[var(--border-subtle)] bg-[var(--bg-card)]/60 text-[var(--text-secondary)]';
                }
              }

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectOption(key)}
                  className={`w-full min-h-[52px] px-4 py-3 rounded-xl border text-left flex items-start gap-3 transition-colors duration-150 ${containerClasses}`}
                >
                  <span
                    className={`mt-0.5 w-7 h-7 rounded-lg border text-xs font-bold flex items-center justify-center shrink-0 tabular-nums transition-colors ${badgeClasses}`}
                  >
                    {key}
                  </span>

                  <span className="reading-option flex-1 break-words">{text}</span>

                  <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                    {stateLabel && (
                      <span
                        className={`text-xs font-semibold whitespace-nowrap ${
                          stateLabel === '答對' || stateLabel === '正解' || stateLabel === '一律給分'
                            ? 'text-[var(--status-correct)]'
                            : stateLabel === '誤選'
                              ? 'text-[var(--status-wrong)]'
                              : 'text-[var(--accent)]'
                        }`}
                      >
                        {stateLabel}
                      </span>
                    )}
                    {isRevealed && isAccepted && (
                      <CheckCircle2 className="w-4 h-4 text-[var(--status-correct)]" />
                    )}
                    {isRevealed && isSelected && !isAccepted && (
                      <XCircle className="w-4 h-4 text-[var(--status-wrong)]" />
                    )}
                    {!isRevealed && (
                      <span className="hidden lg:inline text-[11px] text-[var(--text-secondary)]/70 tabular-nums">
                        {idx + 1}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {qType === 'multiple' && !isRevealed && session.mode !== 'exam' && (
            <button
              type="button"
              disabled={selectedMultiChoices.length === 0}
              onClick={handleSubmitMultipleChoice}
              className="w-full min-h-[48px] rounded-xl bg-[var(--accent)] text-white text-sm font-semibold hover:opacity-92 disabled:opacity-40 transition-opacity"
            >
              確認送出複選答案（已選 {selectedMultiChoices.join('、') || '無'}）
            </button>
          )}
        </div>
      )}

      {/* Post-Answer Result Panel */}
      {isRevealed && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-3.5">
          {/* Primary Outcome Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {qType === 'short' ? (
                <>
                  <BookOpen className="w-5 h-5 text-[var(--accent)] shrink-0" />
                  <span className="text-sm font-bold text-[var(--text-primary)]">
                    請對照參考答案並於下方選擇記憶熟練度
                  </span>
                </>
              ) : qType === 'multiple' ? (
                isCorrectOutcome ? (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-[var(--status-correct)] shrink-0" />
                    <span className="text-sm font-bold text-[var(--status-correct)]">
                      複選完全正確（選擇 {selectedMultiChoices.join(' / ')}）
                    </span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 text-[var(--status-wrong)] shrink-0" />
                    <span className="text-sm font-bold text-[var(--status-wrong)]">
                      複選作答錯誤（選 {selectedMultiChoices.join(' / ') || '無'} · 正解{' '}
                      {currentQuestion.accepted_answers.join(' / ')} · 已收錄錯題本）
                    </span>
                  </>
                )
              ) : selectedChoice ? (
                isCorrectOutcome ? (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-[var(--status-correct)] shrink-0" />
                    <span className="text-sm font-bold text-[var(--status-correct)]">
                      作答正確（選擇 {selectedChoice}）
                    </span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 text-[var(--status-wrong)] shrink-0" />
                    <span className="text-sm font-bold text-[var(--status-wrong)]">
                      作答錯誤（選 {selectedChoice} · 正解{' '}
                      {currentQuestion.accepted_answers.join(' / ')} · 已收錄錯題本）
                    </span>
                  </>
                )
              ) : (
                <>
                  <AlertTriangle className="w-5 h-5 text-[var(--status-wrong)] shrink-0" />
                  <span className="text-sm font-bold text-[var(--status-wrong)]">
                    未作答（正解 {currentQuestion.accepted_answers.join(' / ')}）
                  </span>
                </>
              )}
            </div>

            {session.mode !== 'exam' && (
              <button
                type="button"
                onClick={() =>
                  onUpdateSession((prev) => {
                    if (!prev) return null;
                    const nextAns = { ...prev.sessionAnswers };
                    const nextMulti = { ...(prev.sessionMultiAnswers ?? {}) };
                    const nextRev = { ...prev.revealedIds };
                    const nextRatings = { ...prev.sessionRatings };
                    delete nextAns[currentQuestion.id];
                    delete nextMulti[currentQuestion.id];
                    delete nextRev[currentQuestion.id];
                    delete nextRatings[currentQuestion.id];
                    return {
                      ...prev,
                      sessionAnswers: nextAns,
                      sessionMultiAnswers: nextMulti,
                      revealedIds: nextRev,
                      sessionRatings: nextRatings,
                    };
                  })
                }
                className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-muted)] flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>重做本題</span>
              </button>
            )}
          </div>

          {/* Gentle 2-Streak Wrong-Book Removal Prompt */}
          {showStreakRemovalPrompt && (
            <div className="rounded-lg border border-[var(--status-correct)]/45 bg-[var(--status-correct-soft)] px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start gap-2 text-xs leading-relaxed">
                <Sparkles className="w-4 h-4 text-[var(--status-correct)] shrink-0 mt-0.5" />
                <span className="text-[var(--text-primary)] font-medium">
                  已連續答對 {currentRecord?.correctStreak ?? 2} 次，是否移出錯題本？
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onSetWrongMark(currentQuestion.id, false);
                    onUpdateSession((prev) =>
                      prev
                        ? {
                            ...prev,
                            streakPromptHandled: {
                              ...prev.streakPromptHandled,
                              [currentQuestion.id]: true,
                            },
                          }
                        : null
                    );
                    onNotify('已將本題移出錯題本');
                  }}
                  className="min-h-[34px] px-3 rounded-lg bg-[var(--status-correct)] text-white text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                >
                  移出錯題本
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSession((prev) =>
                      prev
                        ? {
                            ...prev,
                            streakPromptHandled: {
                              ...prev.streakPromptHandled,
                              [currentQuestion.id]: true,
                            },
                          }
                        : null
                    )
                  }
                  className="min-h-[34px] px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
                >
                  暫時保留
                </button>
              </div>
            </div>
          )}

          {/* Markdown Explanation [解析] if provided */}
          {currentQuestion.explanation && (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-3 space-y-1">
              <div className="text-xs font-bold text-[var(--accent)]">題目解析</div>
              <p className="reading-note text-[var(--text-primary)] whitespace-pre-wrap">
                {currentQuestion.explanation}
              </p>
            </div>
          )}

          {/* Official All-Credit Notice */}
          {currentQuestion.is_all_credit && (
            <div className="rounded-lg border border-[var(--status-correct)]/40 bg-[var(--status-correct-soft)] px-3 py-2.5 flex items-start gap-2 text-xs leading-relaxed">
              <Award className="w-4 h-4 text-[var(--status-correct)] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-[var(--status-correct)]">官方一律給分</span>
                <span className="text-[var(--text-primary)] ml-1.5">
                  本題經考選部公告無論選答 A、B、C、D 皆予給分。
                </span>
              </div>
            </div>
          )}

          {/* Official Modified Answer Notice */}
          {currentQuestion.is_modified && (
            <div className="rounded-lg border border-[var(--status-warn)]/40 bg-[var(--status-warn-soft)] px-3 py-2.5 flex items-start gap-2 text-xs leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-[var(--status-warn)] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold text-[var(--status-warn)]">
                  更正答案 · 公告採計：{currentQuestion.accepted_answers.join(' / ')}
                  {currentQuestion.original_answer && (
                    <span className="font-normal text-[var(--text-secondary)] ml-2">
                      （原答案：{currentQuestion.original_answer}）
                    </span>
                  )}
                </div>
                {currentQuestion.mod_note && (
                  <p className="text-[var(--text-primary)]">{currentQuestion.mod_note}</p>
                )}
              </div>
            </div>
          )}

          {/* Editable Personal Note (Memo) */}
          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="quiz-user-memo"
                className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>個人筆記（Memo · 失焦或點擊儲存自動寫入本機）</span>
              </label>

              <button
                type="button"
                onClick={() => handleSaveCurrentNote(true)}
                className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                {noteSavedTick ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[var(--status-correct)]" />
                    <span className="text-[var(--status-correct)]">已儲存</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    <span>儲存筆記</span>
                  </>
                )}
              </button>
            </div>

            <textarea
              id="quiz-user-memo"
              value={noteDraft}
              onChange={(e) => {
                setNoteDraft(e.target.value);
                setNoteSavedTick(false);
              }}
              onBlur={() => handleSaveCurrentNote(false)}
              rows={3}
              placeholder="在此記下辨證思路、方劑歌訣或考點摘要..."
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 reading-note text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 resize-y"
            />
          </div>

          {/* Quiet Official Source Citation */}
          {currentQuestion.source &&
            (currentQuestion.source.question_pdf || currentQuestion.source.mod_pdf) && (
              <div className="pt-2 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] space-y-0.5 break-all">
                {currentQuestion.source.question_pdf && (
                  <div>試題出處：{currentQuestion.source.question_pdf}</div>
                )}
                {currentQuestion.source.mod_pdf && (
                  <div>更正公告：{currentQuestion.source.mod_pdf}</div>
                )}
              </div>
            )}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Compact Session Top Bar */}
      <div className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 md:px-6 h-12 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
            {session.title}
          </span>
          <span aria-hidden="true" className="text-[var(--border-subtle)]">
            |
          </span>
          <span className="text-xs sm:text-sm font-semibold text-[var(--accent)] tabular-nums whitespace-nowrap shrink-0">
            {safeIndex + 1} / {displayQuestionIds.length}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {session.mode === 'exam' && !session.isSubmitted && (
            <>
              <div
                className={`flex items-center gap-1.5 text-xs sm:text-sm font-semibold tabular-nums whitespace-nowrap ${
                  session.remainingSec <= 120
                    ? 'text-[var(--status-wrong)]'
                    : 'text-[var(--text-primary)]'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>{formatTimer(session.remainingSec)}</span>
              </div>

              <button
                type="button"
                onClick={() => setIsSubmitConfirmOpen(true)}
                className="min-h-[34px] px-3 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold flex items-center gap-1 hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>交卷</span>
              </button>
            </>
          )}

          {session.mode === 'exam' && session.isSubmitted && (
            <button
              type="button"
              onClick={() => setShowExamSummary(true)}
              className="min-h-[34px] px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-semibold text-[var(--accent)] hover:bg-[var(--bg-muted)] whitespace-nowrap"
            >
              返回成績單
            </button>
          )}

          <span className="hidden xl:inline text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
            快捷鍵：1–4 選答 · Enter 確認／下一題 · F 錯題標記
          </span>
        </div>
      </div>

      {/* Mobile Pinned Thumbnail Strip */}
      {hasImages && isMobilePinned && (
        <MobilePinnedThumbnailBar
          images={currentQuestion.images}
          onOpenLightbox={onOpenLightbox}
          onUnpin={() => setIsMobilePinned(false)}
        />
      )}

      {/* Main Content Area: Split-Screen for Image Questions on >=1024px + Safe Swipe Handler */}
      {hasImages ? (
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchCancel}
          className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden lg:grid lg:grid-cols-2"
        >
          <div className="lg:h-full lg:overflow-y-auto lg:border-r lg:border-[var(--border-subtle)] px-4 md:px-6 lg:px-8 py-5 md:py-6">
            <div className="mx-auto w-full md:max-w-[680px] lg:max-w-none">{stemSection}</div>
          </div>

          <div className="lg:h-full lg:overflow-y-auto px-4 md:px-6 lg:px-8 pb-6 lg:py-6">
            <div className="mx-auto w-full md:max-w-[680px] lg:max-w-none">
              {optionsAndFeedbackSection}
            </div>
          </div>
        </div>
      ) : (
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchCancel}
          className="flex-1 min-h-0 overflow-y-auto px-4 md:px-6 py-5 md:py-7"
        >
          <div className="mx-auto w-full md:max-w-[680px] lg:max-w-[740px] space-y-6">
            {stemSection}
            {optionsAndFeedbackSection}
          </div>
        </div>
      )}

      {/* Bottom Action Area: Anti-Misclick Confirm Button OR SM-2 4-Proficiency Bar + Navigation Controls */}
      <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 md:px-6 py-2.5 md:pb-[calc(0.625rem+env(safe-area-inset-bottom))] space-y-2">
        {showConfirmSingleBar && (
          <div className="mx-auto w-full md:max-w-[680px] lg:max-w-[1040px]">
            <button
              type="button"
              disabled={!pendingChoice}
              onClick={handleConfirmPendingChoice}
              className="w-full min-h-[46px] px-4 rounded-xl bg-[var(--accent)] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-92 disabled:opacity-40 transition-opacity"
            >
              <Check className="w-4 h-4" />
              <span>
                {pendingChoice
                  ? `確認送出（已選 ${pendingChoice}）`
                  : '作答確認模式：請先點選選項'}
              </span>
            </button>
          </div>
        )}

        {showSM2Bar && (
          <div className="mx-auto w-full md:max-w-[680px] lg:max-w-[1040px]">
            <div
              className="grid grid-cols-4 gap-2"
              role="group"
              aria-label="SM-2 記憶熟練度評分"
            >
              {SM2_BUTTONS.map(({ rating, label, tone }) => {
                const preview = sm2Previews[rating].previewLabel;
                const isSelected = chosenSM2Rating === rating;
                const isAutoHighlightForgot =
                  rating === 0 &&
                  qType !== 'short' &&
                  !isCorrectOutcome &&
                  chosenSM2Rating === undefined;

                const toneClasses = {
                  wrong:
                    isSelected || isAutoHighlightForgot
                      ? 'border-[var(--status-wrong)] bg-[var(--status-wrong-soft)] text-[var(--status-wrong)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--status-wrong)]',
                  warn: isSelected
                    ? 'border-[var(--status-warn)] bg-[var(--status-warn-soft)] text-[var(--status-warn)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--status-warn)]',
                  accent: isSelected
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--accent)]',
                  correct: isSelected
                    ? 'border-[var(--status-correct)] bg-[var(--status-correct-soft)] text-[var(--status-correct)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--status-correct)]',
                }[tone];

                return (
                  <button
                    key={rating}
                    type="button"
                    onClick={() => handlePickSM2Rating(rating)}
                    className={`min-h-[48px] px-1.5 py-1.5 rounded-xl border flex flex-col items-center justify-center transition-colors ${toneClasses} ${
                      isSelected || isAutoHighlightForgot ? 'ring-1 ring-current font-semibold' : ''
                    }`}
                  >
                    <span className="text-xs sm:text-sm font-semibold leading-tight whitespace-nowrap">
                      {label}
                    </span>
                    <span className="text-[11px] opacity-80 leading-tight mt-0.5 tabular-nums whitespace-nowrap">
                      {preview}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mx-auto w-full md:max-w-[680px] lg:max-w-[1040px] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={goPrev}
            disabled={safeIndex <= 0}
            className="min-h-[42px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)] disabled:opacity-35 flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>上一題</span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                const nextMarked = onToggleWrongMark(currentQuestion.id);
                onNotify(nextMarked ? '已標記加入錯題本' : '已移出錯題本');
              }}
              className={`min-h-[42px] px-3 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                isWrongMarked
                  ? 'border-[var(--status-wrong)] bg-[var(--status-wrong-soft)] text-[var(--status-wrong)] font-semibold'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title="切換錯題標記（快捷鍵 F）"
            >
              {isWrongMarked ? (
                <BookmarkCheck className="w-4 h-4" />
              ) : (
                <BookmarkPlus className="w-4 h-4" />
              )}
              <span>{isWrongMarked ? '移出錯題' : '標記錯題'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsGridOpen(true)}
              className="min-h-[42px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs sm:text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1.5 transition-colors whitespace-nowrap tabular-nums"
              title="開啟題號作答卡"
            >
              <Grid className="w-4 h-4" />
              <span>題卡</span>
            </button>
          </div>

          <button
            type="button"
            onClick={goNext}
            disabled={safeIndex >= displayQuestionIds.length - 1}
            className="min-h-[42px] px-4 rounded-xl bg-[var(--accent)] text-white text-xs sm:text-sm font-semibold hover:opacity-92 disabled:opacity-35 flex items-center gap-1 transition-opacity whitespace-nowrap"
          >
            <span>下一題</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Question Navigator Grid Sheet */}
      {isGridOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 flex items-end md:items-center justify-center p-0 md:p-6"
          onClick={() => setIsGridOpen(false)}
        >
          <div
            className="w-full md:max-w-lg max-h-[80dvh] rounded-t-2xl md:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">題號作答卡</h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5 tabular-nums">
                  已作答 {answeredCount} / {session.questionIds.length} 題
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsGridOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-lg hover:bg-[var(--bg-muted)] flex items-center justify-center text-[var(--text-secondary)]"
                aria-label="關閉題卡"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto grid grid-cols-5 sm:grid-cols-6 gap-2">
              {displayQuestionIds.map((qid, idx) => {
                const q = questionMap.get(qid);
                const choice = session.sessionAnswers[qid];
                const multi = session.sessionMultiAnswers?.[qid] ?? [];
                const revealed =
                  session.mode !== 'exam'
                    ? Boolean(session.revealedIds[qid])
                    : session.isSubmitted;
                const wrongMarked = Boolean(reviewRecords[qid]?.isWrongMarked);
                const isCurrent = idx === safeIndex;

                let cellStyle =
                  'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)]';
                if (revealed && q) {
                  const ok =
                    (q.questionType ?? 'single') === 'multiple'
                      ? isMultipleChoiceCorrect(q, multi)
                      : (q.questionType ?? 'single') === 'short'
                        ? reviewRecords[qid]?.isCorrect ?? true
                        : choice
                          ? isChoiceCorrect(q, choice)
                          : false;
                  cellStyle = ok
                    ? 'border-[var(--status-correct)] bg-[var(--status-correct-soft)] text-[var(--status-correct)] font-semibold'
                    : 'border-[var(--status-wrong)] bg-[var(--status-wrong-soft)] text-[var(--status-wrong)] font-semibold';
                } else if (choice || multi.length > 0) {
                  cellStyle =
                    'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold';
                }

                return (
                  <button
                    key={qid}
                    type="button"
                    onClick={() => {
                      handleSaveCurrentNote(false);
                      onUpdateSession((prev) => (prev ? { ...prev, currentIndex: idx } : null));
                      setIsGridOpen(false);
                    }}
                    className={`relative min-h-[44px] rounded-lg border text-sm tabular-nums flex items-center justify-center transition-colors ${cellStyle} ${
                      isCurrent
                        ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--bg-card)]'
                        : ''
                    }`}
                  >
                    {idx + 1}
                    {wrongMarked && (
                      <span
                        className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[var(--status-wrong)]"
                        aria-label="已標記錯題"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* In-App Mock Exam Submit Confirmation Modal */}
      {isSubmitConfirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setIsSubmitConfirmOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-[var(--text-primary)]">確認交卷並結算成績？</h3>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed tabular-nums">
              目前已完成作答{' '}
              <strong className="text-[var(--text-primary)]">{answeredCount}</strong> /{' '}
              {session.questionIds.length} 題
              {answeredCount < session.questionIds.length
                ? `（尚有 ${session.questionIds.length - answeredCount} 題未作答）`
                : '（已全部作答完畢）'}
              。交卷後將計算分數並將答錯題目自動收錄至錯題本。
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsSubmitConfirmOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              >
                繼續作答
              </button>
              <button
                type="button"
                onClick={finalizeExamSubmission}
                className="min-h-[42px] px-4 rounded-xl bg-[var(--accent)] text-white text-sm font-semibold hover:opacity-90"
              >
                確認交卷
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
