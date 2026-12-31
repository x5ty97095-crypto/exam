import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Brain,
  Clock,
  FileWarning,
  Info,
  Play,
  Shuffle,
} from 'lucide-react';
import {
  BUILT_IN_SUBJECTS,
  DashboardStats,
  Deck,
  ExamHistoryEntry,
  Question,
  QuizMode,
  ReviewRecord,
  WrongSortMode,
} from '../types/exam';
import { formatNextReviewRelative } from '../utils/sm2';
import { PWAInstallButton } from './PWAInstallButton';

export interface StartQuizConfig {
  title: string;
  mode: QuizMode;
  questionIds: string[];
  timeLimitSec?: number;
}

interface HomeViewProps {
  allQuestions: Question[];
  customDecks: Deck[];
  availableExamCodes: string[];
  examSessionLabels: Record<string, string>;
  dashboardStats: DashboardStats;
  dueQuestions: Question[];
  reviewRecords: Record<string, ReviewRecord>;
  examHistory: ExamHistoryEntry[];
  isUsingFallback: boolean;
  isLoadingStore: boolean;
  hasActiveSession: boolean;
  activeSessionTitle?: string;
  onResumeSession: () => void;
  onStartQuiz: (config: StartQuizConfig) => void;
  onOpenWrongBook: () => void;
  onOpenBankManager: () => void;
}

function shuffleIds(ids: string[]): string[] {
  const arr = [...ids];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}分${s.toString().padStart(2, '0')}秒` : `${s}秒`;
}

export function HomeView({
  allQuestions,
  customDecks,
  availableExamCodes,
  examSessionLabels,
  dashboardStats,
  dueQuestions,
  reviewRecords,
  examHistory,
  isUsingFallback,
  isLoadingStore,
  hasActiveSession,
  activeSessionTitle,
  onResumeSession,
  onStartQuiz,
  onOpenWrongBook,
  onOpenBankManager,
}: HomeViewProps) {
  // Primary mode switcher: SM-2 Memory Curve | Wrong Drill | General Practice | Timed Mock Exam
  const [selectedMode, setSelectedMode] = useState<QuizMode>('sm2');

  // General practice & exam filters
  const [selectedSource, setSelectedSource] = useState<string>('all');
  const [selectedExamCode, setSelectedExamCode] = useState<string>('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'unanswered' | 'images' | 'special'>('all');
  const [shouldShuffle, setShouldShuffle] = useState<boolean>(false);

  // Wrong drill sort
  const [wrongSort, setWrongSort] = useState<WrongSortMode>('wrong_desc');
  const [wrongSubjectFilter, setWrongSubjectFilter] = useState<string>('all');

  // Mock exam config
  const [examCount, setExamCount] = useState<number>(40);
  const [examMinutes, setExamMinutes] = useState<number>(40);

  // Pre-aggregated single-pass stats from store (O(1) read, zero redundant scans over 1,920 questions)
  const stats = dashboardStats;
  const subjectStats = dashboardStats.subjectStats;

  // Wrong-marked candidate pool
  const wrongPool = useMemo(() => {
    const items = allQuestions.filter((q) => {
      const rec = reviewRecords[q.id];
      if (!rec?.isWrongMarked) return false;
      if (wrongSubjectFilter !== 'all' && q.deckId !== wrongSubjectFilter) return false;
      return true;
    });

    if (wrongSort === 'wrong_desc') {
      return [...items].sort((a, b) => {
        const diff = (reviewRecords[b.id]?.wrongCount ?? 0) - (reviewRecords[a.id]?.wrongCount ?? 0);
        if (diff !== 0) return diff;
        return (reviewRecords[b.id]?.lastReviewedAt ?? 0) - (reviewRecords[a.id]?.lastReviewedAt ?? 0);
      });
    }
    if (wrongSort === 'recent_wrong') {
      return [...items].sort(
        (a, b) =>
          (reviewRecords[b.id]?.lastReviewedAt ?? 0) - (reviewRecords[a.id]?.lastReviewedAt ?? 0)
      );
    }
    return items;
  }, [allQuestions, reviewRecords, wrongSort, wrongSubjectFilter]);

  // General practice & exam pool
  const filteredPool = useMemo(() => {
    return allQuestions.filter((q) => {
      if (selectedSource !== 'all' && q.deckId !== selectedSource) {
        return false;
      }
      if (selectedExamCode !== 'all' && q.exam_code !== selectedExamCode) {
        return false;
      }
      if (scopeFilter === 'unanswered') {
        const rec = reviewRecords[q.id];
        if (rec && (rec.attempts ?? 0) > 0) return false;
      } else if (scopeFilter === 'images') {
        if (!q.images || q.images.length === 0) return false;
      } else if (scopeFilter === 'special') {
        if (!q.is_modified && !q.is_all_credit) return false;
      }
      return true;
    });
  }, [allQuestions, reviewRecords, scopeFilter, selectedExamCode, selectedSource]);

  const handleLaunchSM2 = () => {
    if (dueQuestions.length === 0) return;
    onStartQuiz({
      title: `記憶曲線到期複習（${dueQuestions.length} 題）`,
      mode: 'sm2',
      questionIds: dueQuestions.map((q) => q.id),
    });
  };

  const handleLaunchWrongDrill = () => {
    if (wrongPool.length === 0) return;
    let ids = wrongPool.map((q) => q.id);
    if (wrongSort === 'random') {
      ids = shuffleIds(ids);
    }
    const sortLabel =
      wrongSort === 'wrong_desc' ? '錯次最多' : wrongSort === 'recent_wrong' ? '最近答錯' : '隨機';
    onStartQuiz({
      title: `錯題專攻（${sortLabel} · ${ids.length} 題）`,
      mode: 'wrong',
      questionIds: ids,
    });
  };

  const handleLaunchGeneralOrExam = () => {
    if (filteredPool.length === 0) return;
    let ids = filteredPool.map((q) => q.id);
    if (shouldShuffle || selectedMode === 'exam') {
      ids = shuffleIds(ids);
    }
    if (selectedMode === 'exam' && examCount > 0 && ids.length > examCount) {
      ids = ids.slice(0, examCount);
    }

    const sourceLabel =
      selectedSource === 'all'
        ? '全科綜合'
        : BUILT_IN_SUBJECTS.find((s) => s.deckId === selectedSource)?.shortName ??
          customDecks.find((d) => d.id === selectedSource)?.name ??
          '題庫';

    const examLabel = selectedExamCode === 'all' ? '' : ` · ${selectedExamCode}梯次`;
    const modeLabel = selectedMode === 'exam' ? '模擬考' : '一般練習';

    onStartQuiz({
      title: `${sourceLabel}${examLabel}（${modeLabel}）`,
      mode: selectedMode,
      questionIds: ids,
      timeLimitSec: selectedMode === 'exam' ? examMinutes * 60 : undefined,
    });
  };

  const modeTabs: Array<{
    id: QuizMode;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'sm2', label: '記憶曲線複習', icon: Brain, badge: stats.dueCount },
    { id: 'wrong', label: '錯題專攻', icon: FileWarning, badge: stats.wrongMarked },
    { id: 'practice', label: '一般練習', icon: BookOpen },
    { id: 'exam', label: '模擬考計時', icon: Clock },
  ];

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full md:max-w-[680px] lg:max-w-[1040px] px-4 md:px-6 py-5 md:py-7 space-y-6">
        {/* Page Heading */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              中醫國考刷題儀表板
            </h1>
            <p className="text-sm text-[var(--text-secondary)] mt-1 tabular-nums">
              {isLoadingStore
                ? '正在從本機 IndexedDB 載入題庫與複習排程…'
                : `共 ${stats.total} 題 · 今日到期 ${stats.dueCount} 題 · 錯題標記 ${stats.wrongMarked} 題`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <PWAInstallButton variant="compact" />
            {hasActiveSession && (
              <button
                type="button"
                onClick={onResumeSession}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4" />
                <span className="truncate max-w-[220px]">繼續：{activeSessionTitle || '上次刷題'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Quiet Fallback Notice */}
        {isUsingFallback && !isLoadingStore && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm text-[var(--text-secondary)]">
              <Info className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                目前為內建 5 題範例題庫。您的錯題標記、SM-2 排程與筆記已獨立存於 IndexedDB{' '}
                <code className="text-xs px-1 py-0.5 rounded bg-[var(--bg-muted)] text-[var(--text-primary)]">
                  review_records
                </code>
                ，日後放入正式 <code className="text-xs px-1 py-0.5 rounded bg-[var(--bg-muted)] text-[var(--text-primary)]">/data/questions.json</code> 時不會洗掉任何進度。
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenBankManager}
              className="min-h-[38px] px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)] transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              題庫管理
            </button>
          </div>
        )}

        {/* KPI Overview Strip */}
        <section aria-label="學習總覽指標" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setSelectedMode('sm2')}
            className="text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 hover:border-[var(--accent)] transition-colors"
          >
            <div className="text-xs text-[var(--text-secondary)] flex items-center justify-between">
              <span>今日到期複習</span>
              <Brain className="w-3.5 h-3.5 text-[var(--accent)]" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-2xl font-bold text-[var(--accent)]">{stats.dueCount}</span>
              <span className="text-xs text-[var(--text-secondary)]">
                已排程 {stats.scheduledCount} 題
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenWrongBook}
            className="text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 hover:border-[var(--accent)] transition-colors"
          >
            <div className="text-xs text-[var(--text-secondary)] flex items-center justify-between">
              <span>錯題本收錄</span>
              <ArrowRight className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-2xl font-bold text-[var(--status-wrong)]">
                {stats.wrongMarked}
              </span>
              <span className="text-xs text-[var(--text-secondary)]">待攻克錯題</span>
            </div>
          </button>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
            <div className="text-xs text-[var(--text-secondary)]">整體正確率</div>
            <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-2xl font-bold text-[var(--status-correct)]">
                {stats.accuracy}%
              </span>
              <span className="text-xs text-[var(--text-secondary)]">
                答對 {stats.correct} 題
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
            <div className="text-xs text-[var(--text-secondary)]">累積作答進度</div>
            <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-2xl font-bold text-[var(--text-primary)]">{stats.answered}</span>
              <span className="text-xs text-[var(--text-secondary)]">/ {stats.total} 題</span>
            </div>
          </div>
        </section>

        {/* Study Mode Switcher Panel (SM-2 / Wrong Drill / General Practice / Timed Mock Exam) */}
        <section
          aria-label="刷題模式切換與啟動"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 md:p-5 space-y-4"
        >
          <div
            className="grid grid-cols-2 md:grid-cols-4 gap-1.5 p-1 rounded-xl bg-[var(--bg-muted)] border border-[var(--border-subtle)]"
            role="tablist"
            aria-label="刷題模式"
          >
            {modeTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = selectedMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setSelectedMode(tab.id)}
                  className={`min-h-[42px] px-2.5 rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap tabular-nums ${
                    isActive
                      ? 'bg-[var(--bg-card)] text-[var(--accent)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                  {typeof tab.badge === 'number' && tab.badge > 0 && (
                    <span className="text-xs font-bold opacity-85">({tab.badge})</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Mode 1: SM-2 Memory Curve Review */}
          {selectedMode === 'sm2' && (
            <div className="space-y-4 pt-1">
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  SM-2 記憶曲線排程複習
                </h2>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  自動抽取所有已到期試題（nextReviewDate ≤ 現在），並依逾期天數由長到短優先排程。每題作答後點選「忘記 / 困難 / 良好 / 簡單」動態更新下次複習間隔。
                </p>
              </div>

              {dueQuestions.length > 0 ? (
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
                    優先逾期試題預覽（共 {dueQuestions.length} 題到期）
                  </div>
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {dueQuestions.slice(0, 3).map((q) => {
                      const rec = reviewRecords[q.id];
                      return (
                        <div
                          key={q.id}
                          className="py-2 flex items-center justify-between gap-3 text-xs"
                        >
                          <span className="text-[var(--text-primary)] truncate">
                            {q.subject_name} · {q.exam_code} 第 {q.question_number} 題 — {q.stem}
                          </span>
                          <span className="text-[var(--status-warn)] font-semibold whitespace-nowrap shrink-0 tabular-nums">
                            {formatNextReviewRelative(rec?.nextReviewDate ?? null)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-sm text-[var(--text-secondary)]">
                  {stats.earliestUpcoming !== null ? (
                    <span>
                      目前沒有已到期的複習題目。下一批排程將於{' '}
                      <strong className="text-[var(--text-primary)] tabular-nums">
                        {formatNextReviewRelative(stats.earliestUpcoming)}
                      </strong>
                      ，您可先切換至「一般練習」刷練新題以加入記憶曲線排程。
                    </span>
                  ) : (
                    <span>
                      尚未建立記憶曲線排程。請先在「一般練習」或任一科目作答並評分熟練度（忘記／困難／良好／簡單），系統即會自動排入 SM-2 複習佇列。
                    </span>
                  )}
                </div>
              )}

              <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-sm text-[var(--text-secondary)] tabular-nums">
                  待複習到期題數：<strong className="text-[var(--text-primary)]">{dueQuestions.length}</strong> 題
                </span>
                <div className="flex items-center gap-2">
                  {dueQuestions.length === 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedMode('practice')}
                      className="min-h-[46px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)] whitespace-nowrap"
                    >
                      前往一般練習刷新題
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={dueQuestions.length === 0}
                    onClick={handleLaunchSM2}
                    className="min-h-[46px] px-6 rounded-xl bg-[var(--accent)] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-92 disabled:opacity-40 transition-opacity whitespace-nowrap"
                  >
                    <Brain className="w-4 h-4" />
                    <span>開始記憶曲線複習</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Mode 2: Wrong-Question Drill Mode */}
          {selectedMode === 'wrong' && (
            <div className="space-y-4 pt-1">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  錯題專攻模式
                </h2>
                <p className="text-sm text-[var(--text-secondary)]">
                  集中攻克已標記錯題（isWrongMarked = true）。在錯題專攻中同一題連續答對 2 次時，將溫和詢問是否移出錯題本。
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">排序方式</span>
                  <select
                    value={wrongSort}
                    onChange={(e) => setWrongSort(e.target.value as WrongSortMode)}
                    className="w-full min-h-[44px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                  >
                    <option value="wrong_desc">錯誤次數最多優先</option>
                    <option value="recent_wrong">最近答錯優先</option>
                    <option value="random">隨機順序打亂</option>
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">篩選題庫</span>
                  <select
                    value={wrongSubjectFilter}
                    onChange={(e) => setWrongSubjectFilter(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                  >
                    <option value="all">全部題庫錯題</option>
                    {BUILT_IN_SUBJECTS.map((s) => (
                      <option key={s.deckId} value={s.deckId}>
                        {s.name}
                      </option>
                    ))}
                    {customDecks.map((d) => (
                      <option key={d.id} value={d.id}>
                        [自訂] {d.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-sm text-[var(--text-secondary)] tabular-nums">
                  符合條件錯題：<strong className="text-[var(--status-wrong)]">{wrongPool.length}</strong> 題
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenWrongBook}
                    className="min-h-[46px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)] whitespace-nowrap"
                  >
                    瀏覽錯題列表
                  </button>
                  <button
                    type="button"
                    disabled={wrongPool.length === 0}
                    onClick={handleLaunchWrongDrill}
                    className="min-h-[46px] px-6 rounded-xl bg-[var(--accent)] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-92 disabled:opacity-40 transition-opacity whitespace-nowrap"
                  >
                    <Play className="w-4 h-4" />
                    <span>開始錯題專攻</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Mode 3 & Mode 4: General Practice / Timed Mock Exam */}
          {(selectedMode === 'practice' || selectedMode === 'exam') && (
            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">考科與題庫</span>
                  <select
                    value={selectedSource}
                    onChange={(e) => setSelectedSource(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                  >
                    <option value="all">全部題庫（共 {allQuestions.length} 題）</option>
                    {BUILT_IN_SUBJECTS.map((s) => (
                      <option key={s.deckId} value={s.deckId}>
                        {s.name}
                      </option>
                    ))}
                    {customDecks.map((d) => (
                      <option key={d.id} value={d.id}>
                        [自訂] {d.name}（{d.questionCount} 題）
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    歷屆梯次（exam_code）
                  </span>
                  <select
                    value={selectedExamCode}
                    onChange={(e) => setSelectedExamCode(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                  >
                    <option value="all">全部梯次（1131–1152）</option>
                    {availableExamCodes.map((code) => {
                      const label = examSessionLabels[code];
                      const display =
                        code === 'EXT'
                          ? '外部匯入（EXT）'
                          : label && label !== `${code} 梯次`
                            ? `${code} · ${label}`
                            : `${code} 梯次`;
                      return (
                        <option key={code} value={code}>
                          {display}
                        </option>
                      );
                    })}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">範圍篩選</span>
                  <select
                    value={scopeFilter}
                    onChange={(e) => setScopeFilter(e.target.value as typeof scopeFilter)}
                    className="w-full min-h-[44px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                  >
                    <option value="all">全部符合題目</option>
                    <option value="unanswered">僅尚未作答題目</option>
                    <option value="images">僅含附圖試題</option>
                    <option value="special">僅更正答案／一律給分題</option>
                  </select>
                </label>
              </div>

              {selectedMode === 'exam' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      測驗題數（隨機抽題）
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {[5, 20, 40, 80, 0].map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setExamCount(cnt)}
                          className={`min-h-[38px] px-3 rounded-lg text-xs font-medium border transition-colors tabular-nums ${
                            examCount === cnt
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {cnt === 0 ? '全部' : `${cnt} 題`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">作答時限</span>
                    <div className="flex flex-wrap gap-1.5">
                      {[5, 20, 40, 60, 80].map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => setExamMinutes(mins)}
                          className={`min-h-[38px] px-3 rounded-lg text-xs font-medium border transition-colors tabular-nums ${
                            examMinutes === mins
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {mins} 分
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setShouldShuffle((v) => !v)}
                    className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors ${
                      shouldShuffle
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span>{shouldShuffle ? '隨機順序出題' : '依題號順序出題'}</span>
                  </button>
                </div>
              )}

              <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-sm text-[var(--text-secondary)] tabular-nums">
                  符合條件共 <strong className="text-[var(--text-primary)]">{filteredPool.length}</strong> 題
                  {selectedMode === 'exam' && filteredPool.length > 0 && (
                    <span>
                      {' '}
                      · 抽題{' '}
                      <strong className="text-[var(--text-primary)]">
                        {examCount === 0
                          ? filteredPool.length
                          : Math.min(examCount, filteredPool.length)}
                      </strong>{' '}
                      題，限時 {examMinutes} 分鐘
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={filteredPool.length === 0}
                  onClick={handleLaunchGeneralOrExam}
                  className="min-h-[46px] px-6 rounded-xl bg-[var(--accent)] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-92 disabled:opacity-40 transition-opacity whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4" />
                  <span>{selectedMode === 'exam' ? '開始計時模擬考' : '開始一般練習'}</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Four Built-in TCM Clinical Subjects */}
        <section aria-label="內建四大科目題庫" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">內建四大科目題庫</h2>
            <span className="text-xs text-[var(--text-secondary)]">IndexedDB 獨立儲存</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {subjectStats.map((subj) => {
              const pct = subj.total > 0 ? Math.round((subj.answered / subj.total) * 100) : 0;
              return (
                <div
                  key={subj.deckId}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                        {subj.name}
                      </h3>
                      <span className="text-xs text-[var(--text-secondary)] tabular-nums shrink-0">
                        {subj.total} 題{subj.due > 0 ? ` · 到期 ${subj.due}` : ''}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] mt-1">{subj.description}</p>
                  </div>

                  <div className="space-y-2">
                    <div className="h-1.5 w-full rounded-full bg-[var(--bg-muted)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                        已作答 {subj.answered}/{subj.total} · 正確率 {subj.accuracy}%
                      </div>
                      <button
                        type="button"
                        disabled={subj.total === 0}
                        onClick={() =>
                          onStartQuiz({
                            title: `${subj.shortName}（一般練習）`,
                            mode: 'practice',
                            questionIds: subj.questionIds,
                          })
                        }
                        className="min-h-[36px] px-3 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity whitespace-nowrap shrink-0"
                      >
                        進入練習
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Recent Mock Exam History */}
        {examHistory.length > 0 && (
          <section aria-label="近期模擬考紀錄" className="space-y-3">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">近期模擬考紀錄</h2>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] divide-y divide-[var(--border-subtle)]">
              {examHistory.slice(0, 5).map((entry) => (
                <div
                  key={entry.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                      {entry.title}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)] mt-0.5 tabular-nums">
                      {new Date(entry.completedAt).toLocaleString('zh-TW', {
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · 答對 {entry.correctCount}/{entry.totalQuestions} 題 · 用時{' '}
                      {formatDuration(entry.durationSec)}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-lg font-bold tabular-nums ${
                        entry.score >= 60
                          ? 'text-[var(--status-correct)]'
                          : 'text-[var(--status-wrong)]'
                      }`}
                    >
                      {entry.score} 分
                    </span>
                    {entry.wrongQuestionIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onStartQuiz({
                            title: `錯題專攻：${entry.title}`,
                            mode: 'wrong',
                            questionIds: entry.wrongQuestionIds,
                          })
                        }
                        className="min-h-[36px] px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)] transition-colors flex items-center gap-1 whitespace-nowrap"
                      >
                        <FileWarning className="w-3.5 h-3.5 text-[var(--status-wrong)]" />
                        <span>專攻錯題 ({entry.wrongQuestionIds.length})</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
