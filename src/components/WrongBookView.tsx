import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileText,
  Image as ImageIcon,
  Play,
  Save,
  Shuffle,
} from 'lucide-react';
import {
  BUILT_IN_SUBJECTS,
  OPTION_KEYS,
  Question,
  ReviewRecord,
  WrongSortMode,
} from '../types/exam';
import { formatNextReviewRelative } from '../utils/sm2';
import { StartQuizConfig } from './HomeView';
import { QuestionImages } from './QuestionImages';

type WrongBookTab = 'wrong' | 'due' | 'noted';

const ITEMS_PER_PAGE = 30;

interface WrongBookViewProps {
  allQuestions: Question[];
  availableExamCodes: string[];
  examSessionLabels: Record<string, string>;
  reviewRecords: Record<string, ReviewRecord>;
  onToggleWrongMark: (questionId: string) => boolean;
  onSaveUserNote: (questionId: string, note: string) => void;
  onStartQuiz: (config: StartQuizConfig) => void;
  onOpenLightbox: (images: string[], index: number) => void;
  onNotify: (message: string) => void;
}

function deterministicShuffle(questions: Question[], seed: number): Question[] {
  const arr = [...questions];
  let s = seed || 1;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function WrongBookView({
  allQuestions,
  availableExamCodes,
  examSessionLabels,
  reviewRecords,
  onToggleWrongMark,
  onSaveUserNote,
  onStartQuiz,
  onOpenLightbox,
  onNotify,
}: WrongBookViewProps) {
  const [activeTab, setActiveTab] = useState<WrongBookTab>('wrong');
  const [sortMode, setSortMode] = useState<WrongSortMode>('wrong_desc');
  const [randomSeed, setRandomSeed] = useState<number>(() => Date.now());
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [examCodeFilter, setExamCodeFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});

  // Reset pagination whenever filters or sort change
  useEffect(() => {
    setCurrentPage(1);
    setExpandedId(null);
  }, [activeTab, sortMode, subjectFilter, examCodeFilter]);

  const counts = useMemo(() => {
    const now = Date.now();
    let wrong = 0;
    let due = 0;
    let noted = 0;
    for (const q of allQuestions) {
      const rec = reviewRecords[q.id];
      if (!rec) continue;
      if (rec.isWrongMarked) wrong += 1;
      if (rec.nextReviewDate !== null && rec.nextReviewDate <= now) due += 1;
      if (rec.userNote.trim().length > 0) noted += 1;
    }
    return { wrong, due, noted };
  }, [allQuestions, reviewRecords]);

  const filteredItems = useMemo(() => {
    const now = Date.now();
    const matched = allQuestions.filter((q) => {
      const rec = reviewRecords[q.id];
      if (!rec) return false;

      if (activeTab === 'wrong' && !rec.isWrongMarked) return false;
      if (activeTab === 'due' && !(rec.nextReviewDate !== null && rec.nextReviewDate <= now)) {
        return false;
      }
      if (activeTab === 'noted' && rec.userNote.trim().length === 0) return false;

      if (subjectFilter !== 'all' && String(q.subject_no) !== subjectFilter) return false;
      if (examCodeFilter !== 'all' && q.exam_code !== examCodeFilter) return false;

      return true;
    });

    if (activeTab === 'due') {
      return [...matched].sort(
        (a, b) =>
          (reviewRecords[a.id]?.nextReviewDate ?? Number.MAX_SAFE_INTEGER) -
          (reviewRecords[b.id]?.nextReviewDate ?? Number.MAX_SAFE_INTEGER)
      );
    }

    if (sortMode === 'wrong_desc') {
      return [...matched].sort((a, b) => {
        const diff = (reviewRecords[b.id]?.wrongCount ?? 0) - (reviewRecords[a.id]?.wrongCount ?? 0);
        if (diff !== 0) return diff;
        return (reviewRecords[b.id]?.lastReviewedAt ?? 0) - (reviewRecords[a.id]?.lastReviewedAt ?? 0);
      });
    }

    if (sortMode === 'recent_wrong') {
      return [...matched].sort(
        (a, b) =>
          (reviewRecords[b.id]?.lastReviewedAt ?? 0) - (reviewRecords[a.id]?.lastReviewedAt ?? 0)
      );
    }

    return deterministicShuffle(matched, randomSeed);
  }, [activeTab, allQuestions, examCodeFilter, randomSeed, reviewRecords, sortMode, subjectFilter]);

  // 30 items per page pagination
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStart = (safePage - 1) * ITEMS_PER_PAGE;
  const pagedItems = filteredItems.slice(pageStart, pageStart + ITEMS_PER_PAGE);

  const handleCommitNote = (questionId: string, showToast: boolean) => {
    const draft = draftNotes[questionId];
    if (draft === undefined) return;
    onSaveUserNote(questionId, draft);
    if (showToast) {
      onNotify('個人筆記已儲存至本機 IndexedDB');
    }
  };

  const tabs: Array<{ id: WrongBookTab; label: string; count: number }> = [
    { id: 'wrong', label: '錯題本', count: counts.wrong },
    { id: 'due', label: '到期複習', count: counts.due },
    { id: 'noted', label: '個人筆記', count: counts.noted },
  ];

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full md:max-w-[680px] lg:max-w-[960px] px-4 md:px-6 py-5 md:py-7 space-y-5">
        {/* Header & One-Tap Drill CTA */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              錯題本與個人筆記
            </h1>
            <p className="text-sm text-[var(--text-secondary)] mt-1 tabular-nums">
              已標記錯題 {counts.wrong} 題 · 今日到期 {counts.due} 題 · 個人筆記 {counts.noted} 題
            </p>
          </div>

          <button
            type="button"
            disabled={filteredItems.length === 0}
            onClick={() =>
              onStartQuiz({
                title:
                  activeTab === 'wrong'
                    ? `錯題專攻（${filteredItems.length} 題）`
                    : activeTab === 'due'
                      ? `記憶曲線到期複習（${filteredItems.length} 題）`
                      : `筆記重點複習（${filteredItems.length} 題）`,
                mode: activeTab === 'wrong' ? 'wrong' : activeTab === 'due' ? 'sm2' : 'practice',
                questionIds: filteredItems.map((q) => q.id),
              })
            }
            className="min-h-[44px] px-5 rounded-xl bg-[var(--accent)] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-35 transition-opacity whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4" />
            <span>
              {activeTab === 'wrong' ? '開始錯題專攻' : activeTab === 'due' ? '開始到期複習' : '複習此清單'}
              （{filteredItems.length} 題）
            </span>
          </button>
        </div>

        {/* Category Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[40px] px-3 rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap tabular-nums ${
                  active
                    ? 'bg-[var(--bg-card)] text-[var(--accent)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-xs opacity-80">({tab.count})</span>
              </button>
            );
          })}
        </div>

        {/* Sort & Filter Toolbar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {activeTab !== 'due' ? (
            <div className="flex gap-1.5">
              <select
                aria-label="排序方式"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as WrongSortMode)}
                className="flex-1 min-h-[42px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value="wrong_desc">錯誤次數最多</option>
                <option value="recent_wrong">最近答錯</option>
                <option value="random">隨機排序</option>
              </select>
              {sortMode === 'random' && (
                <button
                  type="button"
                  onClick={() => setRandomSeed(Date.now())}
                  className="min-h-[42px] min-w-[42px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center"
                  title="重新隨機排序"
                  aria-label="重新隨機排序"
                >
                  <Shuffle className="w-4 h-4" />
                </button>
              )}
            </div>
          ) : (
            <div className="min-h-[42px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs text-[var(--text-secondary)] flex items-center">
              排序：依 SM-2 逾期程度優先
            </div>
          )}

          <select
            aria-label="篩選科目"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="min-h-[42px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm text-[var(--text-primary)]"
          >
            <option value="all">全部科目</option>
            {BUILT_IN_SUBJECTS.map((s) => (
              <option key={s.subject_no} value={String(s.subject_no)}>
                {s.shortName}
              </option>
            ))}
          </select>

          <select
            aria-label="篩選梯次"
            value={examCodeFilter}
            onChange={(e) => setExamCodeFilter(e.target.value)}
            className="min-h-[42px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm text-[var(--text-primary)]"
          >
            <option value="all">全部梯次</option>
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
        </div>

        {/* List Content (30 items per page) */}
        {pagedItems.length === 0 ? (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 text-center space-y-2">
            <p className="text-sm font-medium text-[var(--text-primary)]">目前分類沒有符合的題目</p>
            <p className="text-xs text-[var(--text-secondary)]">
              刷題答錯會自動標記收錄，或於作答時點選「忘記」、按 F 鍵手動加入錯題本。
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] tabular-nums">
              <span>
                顯示第 {pageStart + 1}–{Math.min(pageStart + ITEMS_PER_PAGE, filteredItems.length)}{' '}
                題，共 {filteredItems.length} 題（每頁 {ITEMS_PER_PAGE} 題）
              </span>
              <span>
                第 {safePage} / {totalPages} 頁
              </span>
            </div>

            <div className="space-y-3">
              {pagedItems.map((q) => {
                const rec = reviewRecords[q.id];
                const isExpanded = expandedId === q.id;
                const noteValue = draftNotes[q.id] ?? rec?.userNote ?? '';

                return (
                  <article
                    key={q.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : q.id)}
                      className="w-full text-left p-4 flex items-start justify-between gap-3 hover:bg-[var(--bg-muted)]/40 transition-colors"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)] tabular-nums">
                          <span className="font-semibold text-[var(--accent)]">
                            {q.subject_name}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {q.exam_code} 第 {q.question_number} 題
                          </span>
                          {rec && rec.wrongCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[var(--status-wrong)] font-medium">
                                錯 {rec.wrongCount} 次
                              </span>
                            </>
                          )}
                          {rec && rec.correctStreak > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[var(--status-correct)]">
                                連對 {rec.correctStreak} 次
                              </span>
                            </>
                          )}
                          {rec?.nextReviewDate !== null && rec?.nextReviewDate !== undefined && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{formatNextReviewRelative(rec.nextReviewDate)}</span>
                            </>
                          )}
                          {q.images.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-0.5">
                                <ImageIcon className="w-3 h-3" />
                                附圖
                              </span>
                            </>
                          )}
                          {rec?.userNote?.trim() && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-0.5 text-[var(--accent)]">
                                <FileText className="w-3 h-3" />
                                筆記
                              </span>
                            </>
                          )}
                        </div>

                        <p
                          className={`reading-option text-[var(--text-primary)] ${
                            isExpanded ? '' : 'line-clamp-2'
                          }`}
                        >
                          {q.stem}
                        </p>
                      </div>

                      <span className="mt-1 text-[var(--text-secondary)] shrink-0">
                        {isExpanded ? (
                          <ChevronUp className="w-5 h-5" />
                        ) : (
                          <ChevronDown className="w-5 h-5" />
                        )}
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="px-4 pb-4 pt-2 border-t border-[var(--border-subtle)] space-y-4">
                        {q.images.length > 0 && (
                          <QuestionImages
                            images={q.images}
                            onOpenLightbox={onOpenLightbox}
                            compact={true}
                          />
                        )}

                        {(q.questionType ?? 'single') === 'short' ? (
                          <div className="rounded-lg border border-[var(--status-correct)] bg-[var(--status-correct-soft)] px-3 py-2.5 text-sm">
                            <div className="text-xs font-semibold text-[var(--status-correct)] mb-1">
                              參考答案
                            </div>
                            <div className="reading-option text-[var(--text-primary)] whitespace-pre-wrap">
                              {q.answer}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {OPTION_KEYS.filter((k) => Boolean(q.options[k])).map((key) => {
                              const isAccepted =
                                q.is_all_credit || q.accepted_answers.includes(key);
                              const wasLastWrong = rec?.lastChoice === key && !isAccepted;
                              return (
                                <div
                                  key={key}
                                  className={`rounded-lg border px-3 py-2.5 text-sm flex items-start gap-2.5 ${
                                    isAccepted
                                      ? 'border-[var(--status-correct)] bg-[var(--status-correct-soft)] text-[var(--text-primary)]'
                                      : wasLastWrong
                                        ? 'border-[var(--status-wrong)] bg-[var(--status-wrong-soft)] text-[var(--text-primary)]'
                                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                                  }`}
                                >
                                  <span className="font-bold tabular-nums shrink-0">{key}.</span>
                                  <span className="flex-1 reading-option">{q.options[key]}</span>
                                  {isAccepted && (
                                    <span className="text-xs font-semibold text-[var(--status-correct)] shrink-0">
                                      正解
                                    </span>
                                  )}
                                  {wasLastWrong && (
                                    <span className="text-xs font-semibold text-[var(--status-wrong)] shrink-0">
                                      上次誤選
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {q.explanation && (
                          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs space-y-1">
                            <div className="font-semibold text-[var(--accent)]">題目解析</div>
                            <p className="reading-note text-[var(--text-primary)] whitespace-pre-wrap">
                              {q.explanation}
                            </p>
                          </div>
                        )}

                        {q.is_all_credit && (
                          <div className="rounded-lg border border-[var(--status-correct)]/40 bg-[var(--status-correct-soft)] px-3 py-2 text-xs flex items-center gap-2">
                            <Award className="w-4 h-4 text-[var(--status-correct)] shrink-0" />
                            <span className="font-semibold text-[var(--status-correct)]">
                              官方一律給分
                            </span>
                          </div>
                        )}

                        {q.is_modified && (
                          <div className="rounded-lg border border-[var(--status-warn)]/40 bg-[var(--status-warn-soft)] px-3 py-2.5 text-xs space-y-1">
                            <div className="font-semibold text-[var(--status-warn)] flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                更正答案：{q.accepted_answers.join(' / ')}
                                {q.original_answer ? `（原答案：${q.original_answer}）` : ''}
                              </span>
                            </div>
                            {q.mod_note && (
                              <p className="text-[var(--text-primary)] leading-relaxed">
                                {q.mod_note}
                              </p>
                            )}
                          </div>
                        )}

                        {/* SM-2 Status Summary */}
                        {rec && (
                          <div className="text-xs text-[var(--text-secondary)] tabular-nums flex flex-wrap gap-x-3 gap-y-1">
                            <span>SM-2 重複次數：{rec.repetitions}</span>
                            <span>·</span>
                            <span>目前間隔：{rec.interval} 天</span>
                            <span>·</span>
                            <span>簡易度 EF：{rec.easeFactor.toFixed(2)}</span>
                            <span>·</span>
                            <span>下次複習：{formatNextReviewRelative(rec.nextReviewDate)}</span>
                          </div>
                        )}

                        {/* Personal Note (Memo) with blur auto-save & explicit save button */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-semibold text-[var(--text-secondary)]">
                              個人筆記（Memo · 失焦自動儲存）
                            </label>
                            <button
                              type="button"
                              onClick={() => handleCommitNote(q.id, true)}
                              className="min-h-[30px] px-2.5 rounded-md bg-[var(--bg-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-1 transition-colors"
                            >
                              <Save className="w-3 h-3" />
                              <span>儲存筆記</span>
                            </button>
                          </div>
                          <textarea
                            value={noteValue}
                            onChange={(e) =>
                              setDraftNotes((prev) => ({ ...prev, [q.id]: e.target.value }))
                            }
                            onBlur={() => handleCommitNote(q.id, false)}
                            rows={2}
                            placeholder="記錄個人詳解、方劑配伍或容易混淆的關鍵字..."
                            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 reading-note text-[var(--text-primary)] resize-y"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                          <button
                            type="button"
                            onClick={() => {
                              const nextMarked = onToggleWrongMark(q.id);
                              onNotify(nextMarked ? '已標記加入錯題本' : '已移出錯題本');
                            }}
                            className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                              rec?.isWrongMarked
                                ? 'border-[var(--status-wrong)]/40 bg-[var(--status-wrong-soft)] text-[var(--status-wrong)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)]'
                            }`}
                          >
                            {rec?.isWrongMarked ? (
                              <>
                                <BookmarkCheck className="w-3.5 h-3.5" />
                                <span>移出錯題本</span>
                              </>
                            ) : (
                              <>
                                <BookmarkPlus className="w-3.5 h-3.5" />
                                <span>加入錯題本</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onStartQuiz({
                                title: `錯題專攻：${q.exam_code} 第${q.question_number}題`,
                                mode: 'wrong',
                                questionIds: [q.id],
                              })
                            }
                            className="min-h-[38px] px-3.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                          >
                            進入刷題畫面
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            {/* 30-per-page Pagination Controls */}
            {totalPages > 1 && (
              <div className="pt-2 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="min-h-[42px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)] disabled:opacity-35 flex items-center gap-1"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>上一頁</span>
                </button>

                <span className="text-sm font-medium text-[var(--text-secondary)] tabular-nums">
                  第 {safePage} / {totalPages} 頁
                </span>

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="min-h-[42px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)] disabled:opacity-35 flex items-center gap-1"
                >
                  <span>下一頁</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
