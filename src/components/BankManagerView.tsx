import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileArchive,
  FileCode2,
  FileText,
  Image as ImageIcon,
  Images,
  Loader2,
  Play,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ImageBlobMeta } from '../store/useAppStore';
import {
  BUILT_IN_SUBJECTS,
  Deck,
  OPTION_KEYS,
  Question,
  QuestionType,
  ReviewRecord,
  StudyBackupPayload,
} from '../types/exam';
import {
  ImportPreviewResult,
  SAMPLE_MARKDOWN_TEMPLATE,
  StagedImageBlob,
  parseImportFiles,
} from '../utils/markdownParser';
import { StartQuizConfig } from './HomeView';
import { QuestionImages } from './QuestionImages';

interface BankManagerViewProps {
  decks: Deck[];
  customDecks: Deck[];
  builtInQuestions: Question[];
  allQuestions: Question[];
  availableExamCodes: string[];
  examSessionLabels: Record<string, string>;
  reviewRecords: Record<string, ReviewRecord>;
  imageBlobsMeta: ImageBlobMeta[];
  isUsingFallback: boolean;
  idbReady: boolean;
  onStartQuiz: (config: StartQuizConfig) => void;
  onResetProgressForIds: (ids?: string[]) => void;
  onCommitImportedDeck: (
    deckName: string,
    deckId: string,
    questions: Question[],
    stagedImages: StagedImageBlob[]
  ) => Promise<{ ok: boolean; count: number; imageCount: number }>;
  onDeleteCustomDeck: (deckId: string) => Promise<void>;
  onUploadImageBlobs: (deckId: string, files: File[]) => Promise<ImageBlobMeta[]>;
  onDeleteImageBlob: (key: string) => Promise<void>;
  onCreateBackupPayload: () => StudyBackupPayload;
  onRestoreBackupPayload: (
    raw: unknown
  ) => Promise<{ ok: boolean; recordCount?: number; error?: string }>;
  onSaveUserNote: (questionId: string, note: string) => void;
  onOpenLightbox: (images: string[], index: number) => void;
  onNotify: (message: string) => void;
}

const PAGE_SIZE = 30;

const TYPE_LABELS: Record<QuestionType, string> = {
  single: '單選',
  multiple: '複選',
  boolean: '是非',
  short: '簡答',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function BankManagerView({
  decks,
  customDecks,
  builtInQuestions,
  allQuestions,
  availableExamCodes,
  examSessionLabels,
  reviewRecords,
  imageBlobsMeta,
  isUsingFallback,
  idbReady,
  onStartQuiz,
  onResetProgressForIds,
  onCommitImportedDeck,
  onDeleteCustomDeck,
  onUploadImageBlobs,
  onDeleteImageBlob,
  onCreateBackupPayload,
  onRestoreBackupPayload,
  onSaveUserNote,
  onOpenLightbox,
  onNotify,
}: BankManagerViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<'manage' | 'browse'>('manage');

  // File picker refs for the 3 import workflows + backup + local image blobs
  const mdOnlyInputRef = useRef<HTMLInputElement | null>(null);
  const mdWithImagesInputRef = useRef<HTMLInputElement | null>(null);
  const zipPackInputRef = useRef<HTMLInputElement | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const imageBlobInputRef = useRef<HTMLInputElement | null>(null);

  const [customBankName, setCustomBankName] = useState('');
  const [targetBlobDeckId, setTargetBlobDeckId] = useState<string>('builtin-s1');
  const [isDragOver, setIsDragOver] = useState(false);
  const [isParsingImport, setIsParsingImport] = useState(false);
  const [isCommittingImport, setIsCommittingImport] = useState(false);

  // Pre-import parse preview state (requires explicit user confirmation before writing to IndexedDB)
  const [importPreview, setImportPreview] = useState<ImportPreviewResult | null>(null);
  const [previewDeckName, setPreviewDeckName] = useState('');

  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);

  // Search & Browser states
  const [keyword, setKeyword] = useState('');
  const [browseDeckId, setBrowseDeckId] = useState<string>('all');
  const [browseExamCode, setBrowseExamCode] = useState<string>('all');
  const [onlyImages, setOnlyImages] = useState(false);
  const [onlyModified, setOnlyModified] = useState(false);
  const [onlyAllCredit, setOnlyAllCredit] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [expandedQuestionId, setExpandedQuestionId] = useState<string | null>(null);
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});

  const existingQuestionIds = useMemo(
    () => new Set(allQuestions.map((q) => q.id)),
    [allQuestions]
  );

  const subjectSummaries = useMemo(() => {
    return BUILT_IN_SUBJECTS.map((subj) => {
      const qs = builtInQuestions.filter((q) => q.subject_no === subj.subject_no);
      let answered = 0;
      let correct = 0;
      for (const q of qs) {
        const rec = reviewRecords[q.id];
        if (rec && (rec.attempts ?? 0) > 0) {
          answered += 1;
          if (rec.isCorrect) correct += 1;
        }
      }
      return {
        ...subj,
        ids: qs.map((q) => q.id),
        total: qs.length,
        answered,
        accuracy: answered > 0 ? Math.round((correct / answered) * 100) : 0,
      };
    });
  }, [builtInQuestions, reviewRecords]);

  const searchResults = useMemo(() => {
    const qLower = keyword.trim().toLowerCase();
    return allQuestions.filter((q) => {
      if (browseDeckId !== 'all' && q.deckId !== browseDeckId) return false;
      if (browseExamCode !== 'all' && q.exam_code !== browseExamCode) return false;
      if (onlyImages && q.images.length === 0) return false;
      if (onlyModified && !q.is_modified) return false;
      if (onlyAllCredit && !q.is_all_credit) return false;

      if (qLower) {
        const recNote = reviewRecords[q.id]?.userNote ?? '';
        const haystack = [
          q.stem,
          q.options.A,
          q.options.B,
          q.options.C,
          q.options.D,
          q.subject_name,
          q.exam_code,
          String(q.question_number),
          q.mod_note ?? '',
          q.explanation ?? '',
          recNote,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(qLower)) return false;
      }

      return true;
    });
  }, [
    allQuestions,
    browseDeckId,
    browseExamCode,
    keyword,
    onlyAllCredit,
    onlyImages,
    onlyModified,
    reviewRecords,
  ]);

  const handleFilesSelectedForImport = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setIsParsingImport(true);
    try {
      const preview = await parseImportFiles(files, existingQuestionIds, customBankName);
      setImportPreview(preview);
      setPreviewDeckName(preview.suggestedDeckName);
    } catch {
      onNotify('檔案解析過程發生異常，請檢查檔案內容');
    } finally {
      setIsParsingImport(false);
    }
  };

  const handleConfirmCommitImport = async () => {
    if (!importPreview || importPreview.questions.length === 0) return;
    setIsCommittingImport(true);
    try {
      const finalName = previewDeckName.trim() || importPreview.suggestedDeckName;
      const result = await onCommitImportedDeck(
        finalName,
        importPreview.deckId,
        importPreview.questions,
        importPreview.stagedImages
      );
      if (result.ok) {
        setImportPreview(null);
        setCustomBankName('');
        setTargetBlobDeckId(importPreview.deckId);
        onNotify(
          `已寫入「${finalName}」：共 ${result.count} 題` +
            (result.imageCount > 0 ? `、${result.imageCount} 張附圖` : '')
        );
      }
    } catch {
      onNotify('寫入 IndexedDB 時發生錯誤');
    } finally {
      setIsCommittingImport(false);
    }
  };

  const handleDownloadSampleMarkdown = () => {
    const blob = new Blob([SAMPLE_MARKDOWN_TEMPLATE], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '中醫題庫匯入範本.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('已下載 Markdown 題庫格式範本');
  };

  const handleUploadImageFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const uploaded = await onUploadImageBlobs(targetBlobDeckId, Array.from(files));
      onNotify(`已儲存 ${uploaded.length} 張本機圖片至 IndexedDB`);
    } catch {
      onNotify('圖片寫入 IndexedDB 失敗');
    }
  };

  const handleExportBackup = () => {
    const payload = onCreateBackupPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    a.href = url;
    a.download = `中醫國考學習紀錄_${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify(`已匯出輕量學習紀錄（${payload.reviewRecords.length} 筆進度與設定）`);
  };

  const handleRestoreBackupFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const result = await onRestoreBackupPayload(parsed);
      if (result.ok) {
        onNotify(`已成功還原 ${result.recordCount ?? 0} 筆學習紀錄與系統設定`);
      } else {
        onNotify(result.error ?? '還原失敗');
      }
    } catch {
      onNotify('備份檔解析失敗，請確認為有效 JSON 檔');
    }
  };

  const handleCopyKey = async (key: string) => {
    try {
      await navigator.clipboard.writeText(key);
      onNotify(`已複製路徑：${key}`);
    } catch {
      onNotify(key);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full md:max-w-[680px] lg:max-w-[980px] px-4 md:px-6 py-5 md:py-7 space-y-5">
        {/* Header + Sub-tab Switch */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              題庫管理與外部匯入
            </h1>
            <p className="text-sm text-[var(--text-secondary)] mt-1 tabular-nums">
              {idbReady ? 'IndexedDB 雙層分離儲存' : '本機模式'} · 內建 {builtInQuestions.length}{' '}
              題{isUsingFallback ? '（範例）' : ''} · 外部題庫 {customDecks.length} 組 · 本機圖片{' '}
              {imageBlobsMeta.length} 張
            </p>
          </div>

          <div className="grid grid-cols-2 p-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)] shrink-0">
            <button
              type="button"
              onClick={() => setActiveSubTab('manage')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                activeSubTab === 'manage'
                  ? 'bg-[var(--bg-card)] text-[var(--accent)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              匯入、題庫與備份
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('browse')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                activeSubTab === 'browse'
                  ? 'bg-[var(--bg-card)] text-[var(--accent)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              全題庫搜尋瀏覽
            </button>
          </div>
        </div>

        {activeSubTab === 'manage' ? (
          <div className="space-y-6">
            {/* External .md / .md+images / .zip / .json Importer */}
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 md:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    擴充題庫匯入（支援 .md / 圖文多選 / .zip 壓縮包）
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                    相容 iPad 與手機檔案選取：可使用 <code className="px-1 py-0.5 rounded bg-[var(--bg-muted)] text-[var(--text-primary)]">.zip</code> 一鍵打包匯入 Markdown 與 <code className="px-1 py-0.5 rounded bg-[var(--bg-muted)] text-[var(--text-primary)]">images/</code> 資料夾，匯入前將顯示解析預覽與異常行號檢查。
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadSampleMarkdown}
                  className="min-h-[36px] px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--accent)] hover:bg-[var(--bg-muted)] flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start"
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  <span>下載 .md 格式範本</span>
                </button>
              </div>

              {/* Optional Custom Name Input */}
              <input
                type="text"
                value={customBankName}
                onChange={(e) => setCustomBankName(e.target.value)}
                placeholder="題庫名稱（選填，留空將自動以檔名命名）"
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70"
              />

              {/* Hidden Native File Inputs */}
              <input
                ref={mdOnlyInputRef}
                type="file"
                accept=".md,.markdown,.json,text/markdown,text/plain,application/json"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleFilesSelectedForImport(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={mdWithImagesInputRef}
                type="file"
                accept=".md,.markdown,image/*,text/markdown,text/plain"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleFilesSelectedForImport(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={zipPackInputRef}
                type="file"
                accept=".zip,application/zip,application/x-zip-compressed"
                className="hidden"
                onChange={(e) => {
                  handleFilesSelectedForImport(e.target.files);
                  e.target.value = '';
                }}
              />

              {/* 3 Dedicated Mobile/iPad-Friendly Import Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  disabled={isParsingImport}
                  onClick={() => zipPackInputRef.current?.click()}
                  className="min-h-[68px] p-3.5 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] text-left flex items-start gap-3 hover:opacity-92 transition-opacity"
                >
                  <FileArchive className="w-5 h-5 text-[var(--accent)] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--accent)]">
                      .zip 題庫包匯入
                    </div>
                    <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                      iPad / iOS 推薦 · 自動解壓 .md 與 images/
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={isParsingImport}
                  onClick={() => mdWithImagesInputRef.current?.click()}
                  className="min-h-[68px] p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-left flex items-start gap-3 hover:border-[var(--accent)] transition-colors"
                >
                  <Images className="w-5 h-5 text-[var(--accent)] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--text-primary)]">
                      .md + 圖片多選
                    </div>
                    <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                      同步選取多檔並自動配對相對路徑檔名
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={isParsingImport}
                  onClick={() => mdOnlyInputRef.current?.click()}
                  className="min-h-[68px] p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-left flex items-start gap-3 hover:border-[var(--accent)] transition-colors"
                >
                  <FileText className="w-5 h-5 text-[var(--accent)] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--text-primary)]">
                      單一／多檔 .md
                    </div>
                    <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                      支援純文字、網路圖 URL、Base64 或 .json
                    </div>
                  </div>
                </button>
              </div>

              {/* Unified Drag & Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOver(false);
                  handleFilesSelectedForImport(e.dataTransfer.files);
                }}
                className={`rounded-xl border border-dashed p-5 text-center text-xs transition-colors flex flex-col items-center justify-center gap-1.5 ${
                  isDragOver
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                }`}
              >
                {isParsingImport ? (
                  <span className="inline-flex items-center gap-2 text-sm font-medium text-[var(--accent)]">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    正在解壓與解析題庫內容…
                  </span>
                ) : (
                  <>
                    <span className="font-medium text-[var(--text-primary)]">
                      或直接將 .zip、多個 .md 檔、圖片檔或 .json 拖曳至此處
                    </span>
                    <span>
                      支援 === 分隔題目 · [ID] [分類] [題型] [題目] [選項] [答案] [解析]
                    </span>
                  </>
                )}
              </div>

              {/* Imported External Custom Decks List (Deletable) */}
              {customDecks.length > 0 && (
                <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                  <div className="text-xs font-semibold text-[var(--text-secondary)]">
                    已匯入外部題庫（可單獨刪除）
                  </div>
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {customDecks.map((deck) => {
                      const deckQs = allQuestions.filter((q) => q.deckId === deck.id);
                      const deckImgs = imageBlobsMeta.filter((m) => m.deckId === deck.id).length;
                      return (
                        <div
                          key={deck.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                              {deck.name}
                            </div>
                            <div className="text-xs text-[var(--text-secondary)] tabular-nums mt-0.5">
                              {deckQs.length} 題
                              {deckImgs > 0 ? ` · ${deckImgs} 張本機附圖` : ''} · 匯入於{' '}
                              {new Date(deck.createdAt).toLocaleDateString('zh-TW')}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                onStartQuiz({
                                  title: `${deck.name}（練習）`,
                                  mode: 'practice',
                                  questionIds: deckQs.map((q) => q.id),
                                })
                              }
                              className="min-h-[36px] px-3 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                            >
                              開始刷題
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmModal({
                                  title: `刪除外部題庫「${deck.name}」？`,
                                  description: `將從 IndexedDB 移除此外部題庫（共 ${deckQs.length} 題）及其關聯的 ${deckImgs} 張本機附圖。內建題庫不受影響。`,
                                  confirmLabel: '確認刪除題庫',
                                  onConfirm: async () => {
                                    await onDeleteCustomDeck(deck.id);
                                    setConfirmModal(null);
                                    onNotify(`已刪除外部題庫「${deck.name}」`);
                                  },
                                })
                              }
                              className="min-h-[36px] px-2.5 rounded-lg border border-[var(--border-subtle)] text-xs text-[var(--status-wrong)] hover:bg-[var(--status-wrong-soft)] flex items-center gap-1 whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>刪除</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* Lightweight Study Progress Backup & Restore (review_records + settings ONLY) */}
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 md:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  學習進度輕量備份與還原（JSON）
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                  僅匯出 <code className="px-1 py-0.5 rounded bg-[var(--bg-muted)] text-[var(--text-primary)]">review_records</code>（錯題標註、SM-2 記憶曲線排程、個人筆記）與系統主題／字體設定，檔案極小，方便手機與平板間手動同步或防止清除瀏覽器快取遺失進度。
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="min-h-[42px] px-4 rounded-lg bg-[var(--accent)] text-white text-xs sm:text-sm font-semibold hover:opacity-90 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>匯出學習紀錄（JSON）</span>
                </button>

                <input
                  ref={backupFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleRestoreBackupFile(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => backupFileInputRef.current?.click()}
                  className="min-h-[42px] px-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Upload className="w-4 h-4 text-[var(--accent)]" />
                  <span>匯入還原紀錄</span>
                </button>
              </div>
            </section>

            {/* Built-in 4 Subjects Progress (Reset Progress ONLY — cannot delete built-in decks) */}
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] overflow-hidden">
              <div className="px-4 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    內建四大科目題庫（僅可重置進度，不可刪除）
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    題目與學習狀態分離儲存，日後更新 /data/questions.json 不影響既有的錯題與排程
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmModal({
                      title: '重置全部學習進度與排程？',
                      description:
                        '將清除所有科目的作答紀錄、錯題標記、SM-2 排程與個人筆記（保留內建與外部題庫）。建議先匯出學習紀錄備份。',
                      confirmLabel: '確認全部重置',
                      onConfirm: () => {
                        onResetProgressForIds(undefined);
                        setConfirmModal(null);
                        onNotify('已重置全部學習進度');
                      },
                    })
                  }
                  className="min-h-[36px] px-3 rounded-lg border border-[var(--status-wrong)]/40 text-xs font-medium text-[var(--status-wrong)] hover:bg-[var(--status-wrong-soft)] transition-colors whitespace-nowrap shrink-0"
                >
                  全部重置
                </button>
              </div>

              <div className="divide-y divide-[var(--border-subtle)]">
                {subjectSummaries.map((subj) => (
                  <div
                    key={subj.deckId}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="text-sm font-semibold text-[var(--text-primary)]">
                        {subj.name}
                      </div>
                      <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                        總題數 {subj.total} · 已作答 {subj.answered} · 正確率 {subj.accuracy}%
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={subj.total === 0}
                        onClick={() =>
                          onStartQuiz({
                            title: `${subj.shortName}（一般練習）`,
                            mode: 'practice',
                            questionIds: subj.ids,
                          })
                        }
                        className="min-h-[36px] px-3 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
                      >
                        練習本科
                      </button>
                      <button
                        type="button"
                        disabled={subj.answered === 0}
                        onClick={() =>
                          setConfirmModal({
                            title: `重置「${subj.shortName}」作答進度？`,
                            description: `將清除本科 ${subj.answered} 題的作答紀錄、錯題標記、SM-2 排程與個人筆記。`,
                            confirmLabel: '確認重置進度',
                            onConfirm: () => {
                              onResetProgressForIds(subj.ids);
                              setConfirmModal(null);
                              onNotify(`已重置 ${subj.shortName} 作答進度`);
                            },
                          })
                        }
                        className="min-h-[36px] px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35 flex items-center gap-1 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>重置進度</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Local Image Blobs Inspector (image_blobs store) */}
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 md:p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  本機圖片資源庫（IndexedDB image_blobs · 共 {imageBlobsMeta.length} 張）
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  透過 .zip 或圖文多選匯入的附圖會自動存入此處，亦可手動補充單張圖片並複製{' '}
                  <code className="px-1 py-0.5 rounded bg-[var(--bg-muted)] text-[var(--text-primary)]">
                    idb://
                  </code>{' '}
                  鍵值。
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <select
                  aria-label="圖片歸屬題庫"
                  value={targetBlobDeckId}
                  onChange={(e) => setTargetBlobDeckId(e.target.value)}
                  className="flex-1 min-h-[42px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                >
                  {decks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.id})
                    </option>
                  ))}
                </select>
                <input
                  ref={imageBlobInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handleUploadImageFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => imageBlobInputRef.current?.click()}
                  className="min-h-[42px] px-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)] flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <ImageIcon className="w-4 h-4 text-[var(--accent)]" />
                  <span>手動補充圖片</span>
                </button>
              </div>

              {imageBlobsMeta.length > 0 && (
                <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] pt-1 max-h-64 overflow-y-auto">
                  {imageBlobsMeta.map((item) => (
                    <div
                      key={item.key}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[var(--text-primary)] truncate">
                          {item.key}
                        </div>
                        <div className="text-[var(--text-secondary)] tabular-nums mt-0.5">
                          {item.mimeType} · {formatBytes(item.size)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenLightbox([item.key], 0)}
                          className="min-h-[32px] px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                        >
                          預覽
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyKey(item.key)}
                          className="min-h-[32px] px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)] flex items-center gap-1"
                        >
                          <Copy className="w-3 h-3" />
                          <span>複製鍵值</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteImageBlob(item.key);
                            onNotify(`已刪除圖片 ${item.filename}`);
                          }}
                          className="min-h-[32px] px-2 rounded-lg text-[var(--status-wrong)] hover:bg-[var(--status-wrong-soft)]"
                          aria-label={`刪除 ${item.filename}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : (
          /* Full-Text Keyword Search & Question Browser */
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={keyword}
                  onChange={(e) => {
                    setKeyword(e.target.value);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  placeholder="搜尋題幹、選項、方劑穴位、解析、更正說明或個人筆記..."
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/75"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  aria-label="篩選題庫"
                  value={browseDeckId}
                  onChange={(e) => {
                    setBrowseDeckId(e.target.value);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className="min-h-[40px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                >
                  <option value="all">全部題庫與科目</option>
                  {decks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.isBuiltIn ? d.name : `[外部] ${d.name}`}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="篩選梯次"
                  value={browseExamCode}
                  onChange={(e) => {
                    setBrowseExamCode(e.target.value);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className="min-h-[40px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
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

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOnlyImages((v) => !v)}
                    className={`min-h-[34px] px-3 rounded-lg border text-xs font-medium transition-colors ${
                      onlyImages
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                    }`}
                  >
                    僅含附圖
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlyModified((v) => !v)}
                    className={`min-h-[34px] px-3 rounded-lg border text-xs font-medium transition-colors ${
                      onlyModified
                        ? 'border-[var(--status-warn)] bg-[var(--status-warn-soft)] text-[var(--status-warn)] font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                    }`}
                  >
                    更正答案
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlyAllCredit((v) => !v)}
                    className={`min-h-[34px] px-3 rounded-lg border text-xs font-medium transition-colors ${
                      onlyAllCredit
                        ? 'border-[var(--status-correct)] bg-[var(--status-correct-soft)] text-[var(--status-correct)] font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                    }`}
                  >
                    一律給分
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                    找到 {searchResults.length} 題
                  </span>
                  {searchResults.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onStartQuiz({
                          title: keyword.trim()
                            ? `檢索練習：「${keyword.trim()}」`
                            : `篩選練習（${searchResults.length} 題）`,
                          mode: 'practice',
                          questionIds: searchResults.map((q) => q.id),
                        })
                      }
                      className="min-h-[34px] px-3 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold flex items-center gap-1 hover:opacity-90 whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>練習檢索結果</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {searchResults.length === 0 ? (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 text-center text-sm text-[var(--text-secondary)]">
                沒有符合條件的試題，請嘗試調整關鍵字或篩選條件。
              </div>
            ) : (
              <div className="space-y-2.5">
                {searchResults.slice(0, visibleCount).map((q) => {
                  const isExpanded = expandedQuestionId === q.id;
                  const rec = reviewRecords[q.id];
                  const noteVal = draftNotes[q.id] ?? rec?.userNote ?? '';
                  const qType: QuestionType = q.questionType ?? 'single';

                  return (
                    <article
                      key={q.id}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedQuestionId(isExpanded ? null : q.id)}
                        className="w-full text-left p-4 flex items-start justify-between gap-3 hover:bg-[var(--bg-muted)]/40 transition-colors"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)] tabular-nums">
                            <span className="font-semibold text-[var(--accent)]">
                              {q.subject_name}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {q.exam_code} 第 {q.question_number} 題
                            </span>
                            {qType !== 'single' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{TYPE_LABELS[qType]}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>
                              正解{' '}
                              {qType === 'short'
                                ? q.answer.slice(0, 18) + (q.answer.length > 18 ? '…' : '')
                                : q.accepted_answers.join('/')}
                            </span>
                            {q.images.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-0.5">
                                  <ImageIcon className="w-3 h-3" />
                                  附圖
                                </span>
                              </>
                            )}
                            {q.is_modified && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[var(--status-warn)] font-medium">
                                  更正答案
                                </span>
                              </>
                            )}
                            {q.is_all_credit && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[var(--status-correct)] font-medium">
                                  一律給分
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
                        <div className="px-4 pb-4 pt-2 border-t border-[var(--border-subtle)] space-y-3.5">
                          {q.images.length > 0 && (
                            <QuestionImages
                              images={q.images}
                              onOpenLightbox={onOpenLightbox}
                              compact={true}
                            />
                          )}

                          {qType === 'short' ? (
                            <div className="rounded-lg border border-[var(--status-correct)] bg-[var(--status-correct-soft)] px-3 py-2.5 text-sm">
                              <div className="text-xs font-semibold text-[var(--status-correct)] mb-1">
                                參考答案
                              </div>
                              <div className="reading-option text-[var(--text-primary)] whitespace-pre-wrap">
                                {q.answer}
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              {OPTION_KEYS.filter((k) => Boolean(q.options[k])).map((key) => {
                                const isAccepted =
                                  q.is_all_credit || q.accepted_answers.includes(key);
                                return (
                                  <div
                                    key={key}
                                    className={`rounded-lg border px-3 py-2 text-sm flex items-start gap-2 ${
                                      isAccepted
                                        ? 'border-[var(--status-correct)] bg-[var(--status-correct-soft)] text-[var(--text-primary)]'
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
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {q.explanation && (
                            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs space-y-1">
                              <div className="font-semibold text-[var(--accent)]">題庫解析</div>
                              <p className="reading-note text-[var(--text-primary)] whitespace-pre-wrap">
                                {q.explanation}
                              </p>
                            </div>
                          )}

                          {q.is_all_credit && (
                            <div className="rounded-lg border border-[var(--status-correct)]/40 bg-[var(--status-correct-soft)] px-3 py-2 text-xs flex items-center gap-1.5">
                              <Award className="w-4 h-4 text-[var(--status-correct)] shrink-0" />
                              <span className="font-semibold text-[var(--status-correct)]">
                                官方一律給分
                              </span>
                            </div>
                          )}

                          {q.is_modified && (
                            <div className="rounded-lg border border-[var(--status-warn)]/40 bg-[var(--status-warn-soft)] px-3 py-2 text-xs space-y-1">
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

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <label className="text-xs font-semibold text-[var(--text-secondary)]">
                                個人筆記（失焦自動儲存）
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  onSaveUserNote(q.id, noteVal);
                                  onNotify('個人筆記已儲存至 IndexedDB');
                                }}
                                className="min-h-[30px] px-2.5 rounded-md bg-[var(--bg-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-1"
                              >
                                <Save className="w-3 h-3" />
                                <span>儲存</span>
                              </button>
                            </div>
                            <textarea
                              value={noteVal}
                              onChange={(e) =>
                                setDraftNotes((prev) => ({ ...prev, [q.id]: e.target.value }))
                              }
                              onBlur={() => {
                                if (draftNotes[q.id] !== undefined) {
                                  onSaveUserNote(q.id, draftNotes[q.id]);
                                }
                              }}
                              rows={2}
                              placeholder="補充個人筆記..."
                              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 reading-note text-[var(--text-primary)] resize-y"
                            />
                          </div>

                          {q.source && (q.source.question_pdf || q.source.mod_pdf) && (
                            <div className="text-[11px] text-[var(--text-secondary)] space-y-0.5 break-all">
                              {q.source.question_pdf && <div>試題出處：{q.source.question_pdf}</div>}
                              {q.source.mod_pdf && <div>更正公告：{q.source.mod_pdf}</div>}
                            </div>
                          )}

                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                onStartQuiz({
                                  title: `單題檢視：${q.exam_code} 第${q.question_number}題`,
                                  mode: 'practice',
                                  questionIds: [q.id],
                                })
                              }
                              className="min-h-[38px] px-4 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold hover:opacity-90"
                            >
                              於刷題區開啟此題
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}

                {visibleCount < searchResults.length && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-sm font-medium text-[var(--accent)] hover:bg-[var(--bg-muted)] transition-colors tabular-nums"
                  >
                    顯示更多試題（尚餘 {searchResults.length - visibleCount} 題）
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Pre-Import Parse Preview Summary Modal */}
      {importPreview && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-end md:items-center justify-center p-0 md:p-6"
          onClick={() => !isCommittingImport && setImportPreview(null)}
        >
          <div
            className="w-full md:max-w-2xl max-h-[88dvh] rounded-t-2xl md:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[var(--text-primary)]">題庫解析預覽摘要</h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5 tabular-nums">
                  來源模式：
                  {importPreview.sourceKind === 'zip'
                    ? '.zip 壓縮題庫包'
                    : importPreview.sourceKind === 'md+images'
                      ? '.md + 本機圖片配對'
                      : importPreview.sourceKind === 'json'
                        ? 'JSON 題庫檔'
                        : 'Markdown 題庫檔'}{' '}
                  · 共選取 {importPreview.stats.fileCount} 個檔案
                </p>
              </div>
              <button
                type="button"
                disabled={isCommittingImport}
                onClick={() => setImportPreview(null)}
                className="min-h-[40px] min-w-[40px] rounded-lg hover:bg-[var(--bg-muted)] flex items-center justify-center text-[var(--text-secondary)]"
                aria-label="關閉預覽"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="p-5 overflow-y-auto space-y-4">
              {/* Editable Deck Name */}
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  寫入題庫名稱
                </span>
                <input
                  type="text"
                  value={previewDeckName}
                  onChange={(e) => setPreviewDeckName(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                />
              </label>

              {/* Parse Stats Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <div className="text-[11px] text-[var(--text-secondary)]">成功解析題數</div>
                  <div className="text-xl font-bold text-[var(--status-correct)] mt-0.5">
                    {importPreview.stats.parsedCount}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <div className="text-[11px] text-[var(--text-secondary)]">配對成功圖片</div>
                  <div className="text-xl font-bold text-[var(--accent)] mt-0.5">
                    {importPreview.stats.matchedLocalImages +
                      importPreview.stats.externalOrBase64Images}
                    <span className="text-xs font-normal text-[var(--text-secondary)] ml-1">
                      / {importPreview.stats.totalImageRefs}
                    </span>
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <div className="text-[11px] text-[var(--text-secondary)]">略過異常題數</div>
                  <div className="text-xl font-bold text-[var(--status-wrong)] mt-0.5">
                    {importPreview.stats.skippedCount}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <div className="text-[11px] text-[var(--text-secondary)]">同 ID 更新</div>
                  <div className="text-xl font-bold text-[var(--text-primary)] mt-0.5">
                    {importPreview.stats.duplicateIdCount}
                  </div>
                </div>
              </div>

              {/* Question Type Breakdown */}
              <div className="text-xs text-[var(--text-secondary)] tabular-nums flex flex-wrap gap-x-3 gap-y-1">
                <span>單選：{importPreview.stats.typeCounts.single} 題</span>
                <span>·</span>
                <span>複選：{importPreview.stats.typeCounts.multiple} 題</span>
                <span>·</span>
                <span>是非：{importPreview.stats.typeCounts.boolean} 題</span>
                <span>·</span>
                <span>簡答：{importPreview.stats.typeCounts.short} 題</span>
                {importPreview.stagedImages.length > 0 && (
                  <>
                    <span>·</span>
                    <span className="text-[var(--accent)] font-medium">
                      將寫入 {importPreview.stagedImages.length} 張本機圖片 Blob
                    </span>
                  </>
                )}
              </div>

              {/* Duplicate ID Protection Notice */}
              {importPreview.stats.duplicateIdCount > 0 && (
                <div className="rounded-lg border border-[var(--status-correct)]/40 bg-[var(--status-correct-soft)] px-3.5 py-2.5 text-xs flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[var(--status-correct)] shrink-0 mt-0.5" />
                  <span className="text-[var(--text-primary)] leading-relaxed">
                    偵測到 {importPreview.stats.duplicateIdCount} 題與既有題目 ID 相同。確認匯入後將更新題目內容，並<strong>完整保留</strong>您原有的錯題標記、SM-2 排程與個人筆記。
                  </span>
                </div>
              )}

              {/* Line-Numbered Format Warnings */}
              {importPreview.warnings.length > 0 && (
                <div className="rounded-lg border border-[var(--status-warn)]/45 bg-[var(--status-warn-soft)] p-3.5 space-y-2">
                  <div className="text-xs font-bold text-[var(--status-warn)] flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>格式與圖片警告（共 {importPreview.warnings.length} 項）</span>
                  </div>
                  <ul className="space-y-1 max-h-36 overflow-y-auto text-xs text-[var(--text-primary)]">
                    {importPreview.warnings.map((w, i) => (
                      <li key={i} className="leading-relaxed tabular-nums">
                        <span className="font-semibold">
                          {w.fileName} 第 {w.lineNumber} 行：
                        </span>
                        <span>{w.message}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Sample Parsed Questions Preview */}
              {importPreview.questions.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[var(--text-secondary)]">
                    前 {Math.min(3, importPreview.questions.length)} 題解析結果預覽
                  </div>
                  <div className="space-y-2">
                    {importPreview.questions.slice(0, 3).map((q) => (
                      <div
                        key={q.id}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs space-y-1"
                      >
                        <div className="text-[var(--text-secondary)] tabular-nums flex flex-wrap gap-x-2">
                          <span className="font-mono text-[var(--accent)]">{q.id}</span>
                          <span>·</span>
                          <span>{TYPE_LABELS[q.questionType ?? 'single']}</span>
                          <span>·</span>
                          <span>{q.subject_name}</span>
                          <span>·</span>
                          <span>答案：{q.answer}</span>
                          {q.images.length > 0 && (
                            <>
                              <span>·</span>
                              <span className="text-[var(--accent)]">附圖 {q.images.length} 張</span>
                            </>
                          )}
                        </div>
                        <div className="text-[var(--text-primary)] line-clamp-2 leading-relaxed">
                          {q.stem}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer Actions */}
            <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2.5 bg-[var(--bg-card)]">
              <button
                type="button"
                disabled={isCommittingImport}
                onClick={() => setImportPreview(null)}
                className="min-h-[42px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              >
                取消
              </button>
              <button
                type="button"
                disabled={importPreview.questions.length === 0 || isCommittingImport}
                onClick={handleConfirmCommitImport}
                className="min-h-[42px] px-5 rounded-xl bg-[var(--accent)] text-white text-sm font-semibold hover:opacity-90 disabled:opacity-40 flex items-center gap-1.5"
              >
                {isCommittingImport && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>確認寫入 IndexedDB（{importPreview.stats.parsedCount} 題）</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Confirmation Modal */}
      {confirmModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setConfirmModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-[var(--text-primary)]">{confirmModal.title}</h3>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {confirmModal.description}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="min-h-[40px] px-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm font-medium text-[var(--text-primary)]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className="min-h-[40px] px-4 rounded-lg bg-[var(--status-wrong)] text-white text-sm font-semibold hover:opacity-90"
              >
                {confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
