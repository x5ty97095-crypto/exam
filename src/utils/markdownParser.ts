import JSZip from 'jszip';
import { normalizeQuestion } from '../data/fallbackQuestions';
import { buildImageBlobKey } from '../db/examDb';
import { OptionKey, Question, QuestionType } from '../types/exam';

export interface ImportWarning {
  fileName: string;
  lineNumber: number;
  message: string;
  severity: 'warning' | 'error';
}

export interface StagedImageBlob {
  key: string;
  deckId: string;
  filename: string;
  blob: Blob;
}

export interface ImportPreviewResult {
  deckId: string;
  suggestedDeckName: string;
  sourceKind: 'md' | 'md+images' | 'zip' | 'json';
  questions: Question[];
  stagedImages: StagedImageBlob[];
  warnings: ImportWarning[];
  stats: {
    fileCount: number;
    parsedCount: number;
    skippedCount: number;
    duplicateIdCount: number;
    typeCounts: Record<QuestionType, number>;
    totalImageRefs: number;
    matchedLocalImages: number;
    externalOrBase64Images: number;
    unmatchedImages: number;
  };
}

interface ImagePoolEntry {
  normalizedPath: string;
  basename: string;
  blob: Blob;
}

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'avif']);

function isImageFilename(name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return IMAGE_EXTENSIONS.has(ext);
}

function guessMimeType(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    bmp: 'image/bmp',
    avif: 'image/avif',
  };
  return map[ext] ?? 'image/png';
}

/**
 * Deterministic stable hash (two independent 32-bit FNV-1a passes -> 16 hex chars)
 * so omitting [ID] still generates the exact same ID across repeated imports,
 * preserving existing review_records in IndexedDB.
 */
export function stableStemHash(text: string): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `md-${part1}${part2}`;
}

function normalizePath(raw: string): string {
  let decoded = raw.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Keep original if malformed URI encoding
  }
  return decoded
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/');
}

function getBasename(pathStr: string): string {
  const norm = normalizePath(pathStr);
  const idx = norm.lastIndexOf('/');
  return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function normalizeFullWidthAscii(str: string): string {
  return str.replace(/[\uFF01-\uFF5E]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
  );
}

type FieldKey = 'id' | 'category' | 'type' | 'stem' | 'options' | 'answer' | 'explanation';

const FIELD_ALIASES: Record<string, FieldKey> = {
  id: 'id',
  題號: 'id',
  編號: 'id',
  分類: 'category',
  科目: 'category',
  類別: 'category',
  category: 'category',
  題型: 'type',
  類型: 'type',
  type: 'type',
  題目: 'stem',
  題幹: 'stem',
  問題: 'stem',
  stem: 'stem',
  question: 'stem',
  選項: 'options',
  options: 'options',
  答案: 'answer',
  正解: 'answer',
  answer: 'answer',
  解析: 'explanation',
  詳解: 'explanation',
  說明: 'explanation',
  explanation: 'explanation',
};

/**
 * Matches a section tag line like `[題目]`, `【題目】`, `［題目］：內容`, `[ID]: Q001`
 */
function matchFieldHeader(line: string): { field: FieldKey; inlineValue: string } | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(?:\[|【|［)\s*([^\]】］]+?)\s*(?:\]|】|］)\s*[:：]?\s*(.*)$/);
  if (!match) return null;
  const rawTag = normalizeFullWidthAscii(match[1]).trim().toLowerCase();
  const mapped = FIELD_ALIASES[rawTag];
  if (!mapped) return null;
  return { field: mapped, inlineValue: match[2].trim() };
}

function parseQuestionType(raw: string | undefined): QuestionType | null {
  if (!raw) return null;
  const norm = normalizeFullWidthAscii(raw).trim().toLowerCase();
  if (norm === 'single' || norm.includes('單選')) return 'single';
  if (norm === 'multiple' || norm.includes('複選') || norm.includes('多選')) return 'multiple';
  if (norm === 'boolean' || norm.includes('是非') || norm.includes('判斷')) return 'boolean';
  if (norm === 'short' || norm.includes('簡答') || norm.includes('問答')) return 'short';
  return null;
}

function parseOptionsBlock(rawText: string): {
  options: Record<OptionKey, string>;
  hasAnyOption: boolean;
} {
  const options: Record<OptionKey, string> = { A: '', B: '', C: '', D: '' };
  let activeKey: OptionKey | null = null;
  let hasAnyOption = false;

  const lines = rawText.split('\n');
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Support `- A. text`, `* A. text`, `A. text`, `(A) text`, `（A）text`, `Ａ．text`, `A、text`
    const optMatch = trimmed.match(
      /^(?:[-*•]\s*)?(?:[(（]?\s*([A-Da-dＡ-Ｄａ-ｄ])\s*[)）]?)\s*[.．、:：)]\s*(.*)$/
    );
    const parenOnlyMatch = !optMatch
      ? trimmed.match(/^(?:[-*•]\s*)?[(（]\s*([A-Da-dＡ-Ｄａ-ｄ])\s*[)）]\s*(.*)$/)
      : null;

    const m = optMatch || parenOnlyMatch;
    if (m) {
      const letter = normalizeFullWidthAscii(m[1]).toUpperCase() as OptionKey;
      const value = m[2].trim();
      options[letter] = value;
      activeKey = letter;
      hasAnyOption = true;
    } else if (activeKey) {
      options[activeKey] = options[activeKey]
        ? `${options[activeKey]}\n${trimmed}`
        : trimmed;
    }
  }

  return { options, hasAnyOption };
}

function extractAnswersForChoice(rawAnswer: string, qType: QuestionType): OptionKey[] {
  const norm = normalizeFullWidthAscii(rawAnswer).trim().toUpperCase();
  if (qType === 'boolean') {
    if (
      norm === 'A' ||
      norm === 'O' ||
      norm === 'T' ||
      norm === 'TRUE' ||
      norm === 'YES' ||
      norm.includes('對') ||
      norm.includes('是') ||
      norm.includes('正確')
    ) {
      return ['A'];
    }
    if (
      norm === 'B' ||
      norm === 'X' ||
      norm === 'F' ||
      norm === 'FALSE' ||
      norm === 'NO' ||
      norm.includes('錯') ||
      norm.includes('否') ||
      norm.includes('錯誤')
    ) {
      return ['B'];
    }
  }

  // Extract all A-D letters preserving uniqueness
  const found = new Set<OptionKey>();
  const matches = norm.match(/[A-D]/g);
  if (matches) {
    for (const ch of matches) {
      found.add(ch as OptionKey);
    }
  }
  return Array.from(found).sort() as OptionKey[];
}

interface ImageMatchContext {
  deckId: string;
  fileName: string;
  poolByPath: Map<string, ImagePoolEntry>;
  poolByLowerPath: Map<string, ImagePoolEntry>;
  poolByBasename: Map<string, ImagePoolEntry>;
  stagedMap: Map<string, StagedImageBlob>;
  warnings: ImportWarning[];
  counters: {
    totalImageRefs: number;
    matchedLocalImages: number;
    externalOrBase64Images: number;
    unmatchedImages: number;
  };
}

function extractAndResolveImages(
  text: string,
  baseLineNumber: number,
  ctx: ImageMatchContext
): { cleanedText: string; images: string[] } {
  const images: string[] = [];
  const seen = new Set<string>();

  const resolveSingleSrc = (rawSrc: string, lineOffset: number): string | null => {
    const src = rawSrc.trim().replace(/^<|>$/g, '');
    if (!src) return null;
    ctx.counters.totalImageRefs += 1;

    // 1. Network URL or Base64 Data URI
    if (/^https?:\/\//i.test(src) || /^data:image\//i.test(src)) {
      ctx.counters.externalOrBase64Images += 1;
      if (!seen.has(src)) {
        seen.add(src);
        images.push(src);
      }
      return src;
    }

    // 2. Existing idb:// reference
    if (src.startsWith('idb://')) {
      ctx.counters.matchedLocalImages += 1;
      if (!seen.has(src)) {
        seen.add(src);
        images.push(src);
      }
      return src;
    }

    // 3. Local relative path -> match against uploaded images or zip entries
    const normPath = normalizePath(src);
    const lowerPath = normPath.toLowerCase();
    const baseLower = getBasename(normPath).toLowerCase();

    const matched =
      ctx.poolByPath.get(normPath) ??
      ctx.poolByLowerPath.get(lowerPath) ??
      ctx.poolByBasename.get(baseLower);

    if (matched) {
      const idbKey = buildImageBlobKey(ctx.deckId, matched.basename);
      if (!ctx.stagedMap.has(idbKey)) {
        ctx.stagedMap.set(idbKey, {
          key: idbKey,
          deckId: ctx.deckId,
          filename: matched.basename,
          blob: matched.blob,
        });
      }
      ctx.counters.matchedLocalImages += 1;
      if (!seen.has(idbKey)) {
        seen.add(idbKey);
        images.push(idbKey);
      }
      return idbKey;
    }

    ctx.counters.unmatchedImages += 1;
    ctx.warnings.push({
      fileName: ctx.fileName,
      lineNumber: baseLineNumber + lineOffset,
      message: `找不到對應附圖檔案「${src}」（請確認已同步選取圖片或打包於 .zip 內）`,
      severity: 'warning',
    });
    return null;
  };

  // Process line-by-line so line numbers in warnings stay exact
  const lines = text.split('\n');
  const cleanedLines = lines.map((line, idx) => {
    let nextLine = line;

    // Markdown image syntax: ![alt](url "optional title")
    nextLine = nextLine.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_m, _alt, src) => {
      resolveSingleSrc(src, idx);
      return '';
    });

    // HTML <img src="..."> syntax
    nextLine = nextLine.replace(/<img\s+[^>]*src=["']([^"']+)["'][^>]*>/gi, (_m, src) => {
      resolveSingleSrc(src, idx);
      return '';
    });

    return nextLine.trimEnd();
  });

  const cleanedText = cleanedLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { cleanedText, images };
}

function parseSingleMarkdownContent(
  rawContent: string,
  fileName: string,
  deckId: string,
  deckLabel: string,
  ctx: ImageMatchContext,
  startQuestionNum: number
): { questions: Question[]; skippedCount: number } {
  const normalizedContent = rawContent.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const allLines = normalizedContent.split('\n');

  // Split into blocks by `===` on its own line, preserving exact 1-based start line number
  const blocks: Array<{ lines: string[]; startLine: number }> = [];
  let currentLines: string[] = [];
  let currentStart = 1;

  for (let i = 0; i < allLines.length; i++) {
    const line = allLines[i];
    if (/^\s*={3,}\s*$/.test(line)) {
      if (currentLines.some((l) => l.trim().length > 0)) {
        blocks.push({ lines: currentLines, startLine: currentStart });
      }
      currentLines = [];
      currentStart = i + 2;
    } else {
      if (currentLines.length === 0 && line.trim().length === 0) {
        currentStart = i + 2;
        continue;
      }
      currentLines.push(line);
    }
  }
  if (currentLines.some((l) => l.trim().length > 0)) {
    blocks.push({ lines: currentLines, startLine: currentStart });
  }

  const questions: Question[] = [];
  let skippedCount = 0;
  let qCounter = startQuestionNum;

  for (const block of blocks) {
    const fields: Partial<Record<FieldKey, { text: string; startLine: number }>> = {};
    let activeField: FieldKey | null = null;

    for (let i = 0; i < block.lines.length; i++) {
      const line = block.lines[i];
      const lineNum = block.startLine + i;
      const header = matchFieldHeader(line);

      if (header) {
        activeField = header.field;
        fields[activeField] = {
          text: header.inlineValue,
          startLine: lineNum,
        };
      } else if (activeField) {
        const prev = fields[activeField]!;
        prev.text = prev.text ? `${prev.text}\n${line}` : line;
      }
    }

    const rawStemEntry = fields.stem;
    const rawAnswerEntry = fields.answer;

    if (!rawStemEntry || !rawStemEntry.text.trim()) {
      skippedCount += 1;
      ctx.warnings.push({
        fileName,
        lineNumber: block.startLine,
        message: '此題區塊缺少 [題目] 欄位或題幹為空，已略過。',
        severity: 'error',
      });
      continue;
    }

    if (!rawAnswerEntry || !rawAnswerEntry.text.trim()) {
      skippedCount += 1;
      ctx.warnings.push({
        fileName,
        lineNumber: block.startLine,
        message: '此題區塊缺少 [答案] 欄位，已略過。',
        severity: 'error',
      });
      continue;
    }

    const stemExtraction = extractAndResolveImages(
      rawStemEntry.text,
      rawStemEntry.startLine,
      ctx
    );

    const explanationRaw = fields.explanation?.text.trim() ?? '';
    const explanationExtraction = explanationRaw
      ? extractAndResolveImages(explanationRaw, fields.explanation!.startLine, ctx)
      : { cleanedText: '', images: [] };

    const mergedImages = Array.from(
      new Set([...stemExtraction.images, ...explanationExtraction.images])
    );

    const rawOptionsText = fields.options?.text ?? '';
    const { options, hasAnyOption } = parseOptionsBlock(rawOptionsText);
    const rawAnswer = rawAnswerEntry.text.trim();

    // Determine question type with high tolerance
    let qType = parseQuestionType(fields.type?.text);
    if (!qType) {
      if (!hasAnyOption) {
        // Check if boolean shorthand (O/X/T/F/是/否/對/錯)
        const boolAns = extractAnswersForChoice(rawAnswer, 'boolean');
        const isBoolToken = /^(O|X|T|F|TRUE|FALSE|YES|NO|對|錯|是|否|正確|錯誤)$/i.test(
          normalizeFullWidthAscii(rawAnswer).trim()
        );
        qType = isBoolToken && boolAns.length === 1 ? 'boolean' : 'short';
      } else {
        const extracted = extractAnswersForChoice(rawAnswer, 'single');
        qType = extracted.length > 1 ? 'multiple' : 'single';
      }
    }

    // Auto-fill standard boolean options when omitted
    if (qType === 'boolean' && !hasAnyOption) {
      options.A = '正確（O）';
      options.B = '錯誤（X）';
    }

    let acceptedAnswers: string[] = [];
    if (qType === 'short') {
      acceptedAnswers = [rawAnswer];
    } else {
      const parsedChoices = extractAnswersForChoice(rawAnswer, qType);
      if (parsedChoices.length === 0) {
        skippedCount += 1;
        ctx.warnings.push({
          fileName,
          lineNumber: rawAnswerEntry.startLine,
          message: `[答案]「${rawAnswer}」無法解析為有效選項（A–D / O / X），已略過。`,
          severity: 'error',
        });
        continue;
      }
      acceptedAnswers = parsedChoices;
    }

    if ((qType === 'single' || qType === 'multiple') && !hasAnyOption) {
      ctx.warnings.push({
        fileName,
        lineNumber: block.startLine,
        message: '選擇題未偵測到 [選項] 內容，請檢查選項格式（如 - A. ... 或 A. ...）。',
        severity: 'warning',
      });
    }

    const explicitId = fields.id?.text.trim();
    const id = explicitId && explicitId.length > 0 ? explicitId : stableStemHash(stemExtraction.cleanedText || rawStemEntry.text);
    const category = fields.category?.text.trim() || deckLabel;
    const examCode = 'EXT';

    questions.push({
      id,
      deckId,
      examCode,
      exam_code: examCode,
      roc_year: new Date().getFullYear() - 1911,
      session_no: 1,
      session_label: deckLabel,
      exam_name: '外部匯入題庫',
      subject_no: 99,
      subject_code: 'EXT',
      subject_name: category,
      category,
      questionType: qType,
      question_number: qCounter,
      stem: stemExtraction.cleanedText || rawStemEntry.text.trim(),
      options,
      answer: qType === 'short' ? rawAnswer : acceptedAnswers.join(''),
      accepted_answers: acceptedAnswers,
      explanation: explanationExtraction.cleanedText || null,
      is_all_credit: false,
      is_modified: false,
      original_answer: null,
      mod_note: null,
      images: mergedImages,
    });

    qCounter += 1;
  }

  return { questions, skippedCount };
}

/**
 * Unified import parser supporting:
 *  1. Single or multiple `.md` files (with HTTP URLs or Base64 images)
 *  2. `.md` + local image files multi-selected together
 *  3. `.zip` question pack containing `.md` + `images/` folder (iPad / iOS Safari friendly)
 *  4. Standard `.json` question bank files
 */
export async function parseImportFiles(
  files: File[],
  existingQuestionIds: Set<string>,
  customDeckName?: string
): Promise<ImportPreviewResult> {
  const deckId = `custom-${Date.now()}`;
  const warnings: ImportWarning[] = [];
  const poolByPath = new Map<string, ImagePoolEntry>();
  const poolByLowerPath = new Map<string, ImagePoolEntry>();
  const poolByBasename = new Map<string, ImagePoolEntry>();
  const stagedMap = new Map<string, StagedImageBlob>();
  const counters = {
    totalImageRefs: 0,
    matchedLocalImages: 0,
    externalOrBase64Images: 0,
    unmatchedImages: 0,
  };

  const mdInputs: Array<{ name: string; content: string }> = [];
  const jsonInputs: Array<{ name: string; content: string }> = [];
  let hasZip = false;
  let hasSeparateImages = false;
  let firstPrimaryFilename = '';

  const registerImagePool = (pathName: string, blob: Blob) => {
    const normPath = normalizePath(pathName);
    const basename = getBasename(normPath);
    const entry: ImagePoolEntry = { normalizedPath: normPath, basename, blob };
    poolByPath.set(normPath, entry);
    poolByLowerPath.set(normPath.toLowerCase(), entry);
    poolByBasename.set(basename.toLowerCase(), entry);
  };

  for (const file of files) {
    const lowerName = file.name.toLowerCase();

    if (lowerName.endsWith('.zip')) {
      hasZip = true;
      if (!firstPrimaryFilename) firstPrimaryFilename = file.name.replace(/\.zip$/i, '');

      try {
        const zip = await JSZip.loadAsync(file);
        const entries = Object.values(zip.files);

        for (const zipEntry of entries) {
          if (zipEntry.dir) continue;
          const entryPath = zipEntry.name;
          // Ignore macOS metadata artifacts
          if (
            entryPath.includes('__MACOSX/') ||
            getBasename(entryPath).startsWith('._') ||
            getBasename(entryPath) === '.DS_Store'
          ) {
            continue;
          }

          const lowerEntry = entryPath.toLowerCase();
          if (lowerEntry.endsWith('.md') || lowerEntry.endsWith('.markdown')) {
            const text = await zipEntry.async('string');
            mdInputs.push({ name: entryPath, content: text });
          } else if (lowerEntry.endsWith('.json')) {
            const text = await zipEntry.async('string');
            jsonInputs.push({ name: entryPath, content: text });
          } else if (isImageFilename(entryPath)) {
            const rawBlob = await zipEntry.async('blob');
            const typedBlob = rawBlob.type
              ? rawBlob
              : new Blob([rawBlob], { type: guessMimeType(entryPath) });
            registerImagePool(entryPath, typedBlob);
          }
        }
      } catch {
        warnings.push({
          fileName: file.name,
          lineNumber: 1,
          message: 'ZIP 壓縮檔解壓失敗，請確認檔案未損毀。',
          severity: 'error',
        });
      }
    } else if (lowerName.endsWith('.md') || lowerName.endsWith('.markdown')) {
      if (!firstPrimaryFilename) {
        firstPrimaryFilename = file.name.replace(/\.(md|markdown)$/i, '');
      }
      const text = await file.text();
      mdInputs.push({ name: file.name, content: text });
    } else if (lowerName.endsWith('.json')) {
      if (!firstPrimaryFilename) firstPrimaryFilename = file.name.replace(/\.json$/i, '');
      const text = await file.text();
      jsonInputs.push({ name: file.name, content: text });
    } else if (file.type.startsWith('image/') || isImageFilename(file.name)) {
      hasSeparateImages = true;
      registerImagePool(file.name, file);
    } else {
      warnings.push({
        fileName: file.name,
        lineNumber: 1,
        message: '不支援的檔案類型（請上傳 .md、.zip、.json 或圖片檔），已略過。',
        severity: 'warning',
      });
    }
  }

  const suggestedDeckName =
    customDeckName?.trim() ||
    firstPrimaryFilename ||
    `匯入題庫 (${new Date().toLocaleDateString('zh-TW')})`;

  const allParsedQuestions: Question[] = [];
  let skippedCount = 0;

  // Parse all Markdown sources
  for (const md of mdInputs) {
    const ctx: ImageMatchContext = {
      deckId,
      fileName: md.name,
      poolByPath,
      poolByLowerPath,
      poolByBasename,
      stagedMap,
      warnings,
      counters,
    };
    const res = parseSingleMarkdownContent(
      md.content,
      md.name,
      deckId,
      suggestedDeckName,
      ctx,
      allParsedQuestions.length + 1
    );
    allParsedQuestions.push(...res.questions);
    skippedCount += res.skippedCount;
  }

  // Parse JSON sources if provided
  for (const js of jsonInputs) {
    try {
      const parsed = JSON.parse(js.content) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { questions?: unknown[] }).questions)
          ? (parsed as { questions: unknown[] }).questions
          : null;

      if (!list) {
        warnings.push({
          fileName: js.name,
          lineNumber: 1,
          message: 'JSON 根節點不是題目陣列，已略過。',
          severity: 'error',
        });
        continue;
      }

      list.forEach((item, idx) => {
        const q = normalizeQuestion(item, idx, deckId);
        if (q) {
          // Also match relative images inside JSON against zip/multi-selected images
          const resolvedImgs: string[] = [];
          for (const rawImg of q.images) {
            if (/^https?:\/\//i.test(rawImg) || /^data:image\//i.test(rawImg) || rawImg.startsWith('idb://')) {
              counters.totalImageRefs += 1;
              counters.externalOrBase64Images += 1;
              resolvedImgs.push(rawImg);
            } else {
              counters.totalImageRefs += 1;
              const norm = normalizePath(rawImg);
              const matched =
                poolByPath.get(norm) ??
                poolByLowerPath.get(norm.toLowerCase()) ??
                poolByBasename.get(getBasename(norm).toLowerCase());
              if (matched) {
                const idbKey = buildImageBlobKey(deckId, matched.basename);
                if (!stagedMap.has(idbKey)) {
                  stagedMap.set(idbKey, {
                    key: idbKey,
                    deckId,
                    filename: matched.basename,
                    blob: matched.blob,
                  });
                }
                counters.matchedLocalImages += 1;
                resolvedImgs.push(idbKey);
              } else {
                counters.unmatchedImages += 1;
                warnings.push({
                  fileName: js.name,
                  lineNumber: idx + 1,
                  message: `第 ${idx + 1} 筆 JSON 試題找不到圖片「${rawImg}」。`,
                  severity: 'warning',
                });
              }
            }
          }
          allParsedQuestions.push({ ...q, images: resolvedImgs });
        } else {
          skippedCount += 1;
        }
      });
    } catch {
      warnings.push({
        fileName: js.name,
        lineNumber: 1,
        message: 'JSON 語法解析失敗。',
        severity: 'error',
      });
    }
  }

  const typeCounts: Record<QuestionType, number> = {
    single: 0,
    multiple: 0,
    boolean: 0,
    short: 0,
  };
  let duplicateIdCount = 0;

  for (const q of allParsedQuestions) {
    const t: QuestionType = q.questionType ?? 'single';
    typeCounts[t] += 1;
    if (existingQuestionIds.has(q.id)) {
      duplicateIdCount += 1;
    }
  }

  const sourceKind: ImportPreviewResult['sourceKind'] = hasZip
    ? 'zip'
    : jsonInputs.length > 0 && mdInputs.length === 0
      ? 'json'
      : hasSeparateImages
        ? 'md+images'
        : 'md';

  return {
    deckId,
    suggestedDeckName,
    sourceKind,
    questions: allParsedQuestions,
    stagedImages: Array.from(stagedMap.values()),
    warnings,
    stats: {
      fileCount: files.length,
      parsedCount: allParsedQuestions.length,
      skippedCount,
      duplicateIdCount,
      typeCounts,
      ...counters,
    },
  };
}

export const SAMPLE_MARKDOWN_TEMPLATE = `[ID] TCM-CUSTOM-001
[分類] 傷寒論重點
[題型] single
[題目] 太陽病，頭痛發熱，身疼腰痛，骨節疼痛，惡風，無汗而喘者，何方主之？
[選項]
- A. 桂枝湯
- B. 麻黃湯
- C. 葛根湯
- D. 大青龍湯
[答案] B
[解析] 太陽傷寒表實證，無汗而喘、骨節疼痛，以麻黃湯發汗解表、宣肺平喘。
===
[分類] 針灸經絡複選
[題型] multiple
[題目] 下列哪些腧穴屬於「四總穴」？（複選）
[選項]
A. 足三里
B. 委中
C. 列缺
D. 內關
[答案] A, B, C
[解析] 四總穴歌：「肚腹三里留，腰背委中求，頭項尋列缺，面口合谷收。」不含內關。
===
[分類] 中醫診斷是非
[題型] boolean
[題目] 舌質淡胖大、邊有齒痕，多主脾虛濕盛或陽虛水濕內停。
[答案] O
[解析] 淡白胖嫩伴齒痕為脾腎陽虛、水濕內停之典型舌象。
===
[分類] 方劑組成簡答
[題型] short
[題目] 請簡述「小柴胡湯」之七味藥物組成與和解少陽配伍核心。
[答案] 柴胡、黃芩、人參、半夏、炙甘草、生薑、大棗。
[解析] 柴胡疏邪透表、黃芩清泄裡熱為和解少陽核心；半夏生薑和胃降逆；參草棗益氣扶正。
`;
