import { OptionKey, Question, QuestionSource } from '../types/exam';

const TONGUE_CLINICAL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 480" width="720" height="480">
  <rect width="720" height="480" fill="#FAF8F4"/>
  <rect x="20" y="20" width="680" height="440" rx="14" fill="#FFFFFF" stroke="#DDD8CC" stroke-width="1.5"/>
  <text x="44" y="56" font-family="sans-serif" font-size="18" font-weight="700" fill="#2B2B28">臨床舌診分區與舌象示意圖（例題附圖）</text>
  <text x="44" y="80" font-family="sans-serif" font-size="13" fill="#66655F">舌質偏紅、舌邊尖尤甚，苔薄黃少津，雙側邊緣可見微齒痕</text>

  <g transform="translate(80, 108)">
    <path d="M170,22 C245,22 288,82 286,176 C284,264 238,324 170,324 C102,324 56,264 54,176 C52,82 95,22 170,22 Z" fill="#EFE7E2"/>
    <path d="M170,16 C242,16 282,76 280,170 C278,256 234,316 170,316 C106,316 62,256 60,170 C58,76 98,16 170,16 Z" fill="#E38D8B" stroke="#B55959" stroke-width="2.5"/>
    <path d="M98,258 C118,296 144,314 170,314 C196,314 222,296 242,258 C218,274 195,280 170,280 C145,280 122,274 98,258 Z" fill="#C94E52" opacity="0.72"/>
    <path d="M170,58 C214,58 238,108 236,166 C234,218 208,248 170,248 C132,248 106,218 104,166 C102,108 126,58 170,58 Z" fill="#E6D59B" opacity="0.72"/>
    <line x1="170" y1="36" x2="170" y2="278" stroke="#A64B4B" stroke-width="2" stroke-dasharray="5,4" opacity="0.7"/>
    <line x1="76" y1="104" x2="264" y2="104" stroke="#3B6E8C" stroke-width="1.5" stroke-dasharray="6,4"/>
    <line x1="74" y1="228" x2="266" y2="228" stroke="#3B6E8C" stroke-width="1.5" stroke-dasharray="6,4"/>
    <path d="M62,132 Q68,140 61,148 Q68,156 61,164 Q68,172 62,180" fill="none" stroke="#9B4343" stroke-width="2"/>
    <path d="M278,132 Q272,140 279,148 Q272,156 279,164 Q272,172 278,180" fill="none" stroke="#9B4343" stroke-width="2"/>

    <text x="170" y="72" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#2B2B28">舌根（腎）</text>
    <text x="170" y="168" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#2B2B28">舌中（脾胃）</text>
    <text x="170" y="276" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#FFFFFF">舌尖（心肺）</text>
    <text x="95" y="198" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="600" fill="#592222">舌邊</text>
    <text x="245" y="198" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="600" fill="#592222">舌邊</text>
  </g>

  <g transform="translate(420, 124)">
    <rect x="0" y="0" width="252" height="296" rx="10" fill="#F6F4EE" stroke="#E5E2D9" stroke-width="1.5"/>
    <text x="20" y="34" font-family="sans-serif" font-size="15" font-weight="700" fill="#2B2B28">圖例與判讀重點</text>

    <rect x="20" y="54" width="16" height="16" rx="4" fill="#C94E52"/>
    <text x="46" y="67" font-family="sans-serif" font-size="13" font-weight="600" fill="#2B2B28">舌尖紅絳</text>
    <text x="46" y="86" font-family="sans-serif" font-size="12" fill="#66655F">候心火上炎、肺熱亢盛</text>

    <rect x="20" y="112" width="16" height="16" rx="4" fill="#E6D59B" stroke="#C5B272"/>
    <text x="46" y="125" font-family="sans-serif" font-size="13" font-weight="600" fill="#2B2B28">苔薄黃少津</text>
    <text x="46" y="144" font-family="sans-serif" font-size="12" fill="#66655F">候表邪化熱或陰虛內熱</text>

    <line x1="20" y1="176" x2="36" y2="176" stroke="#3B6E8C" stroke-width="2" stroke-dasharray="4,3"/>
    <text x="46" y="180" font-family="sans-serif" font-size="13" font-weight="600" fill="#2B2B28">舌邊（肝膽區）</text>
    <text x="46" y="199" font-family="sans-serif" font-size="12" fill="#66655F">紅赤主肝膽實熱，淡胖主脾虛</text>

    <line x1="20" y1="224" x2="232" y2="224" stroke="#E5E2D9" stroke-width="1"/>
    <text x="20" y="250" font-family="sans-serif" font-size="12" font-weight="600" fill="#3B6E8C">臨床檢視提示</text>
    <text x="20" y="272" font-family="sans-serif" font-size="12" fill="#66655F">點擊圖片可進入燈箱雙指縮放</text>
  </g>
</svg>`;

export const FALLBACK_SVG_DATA_URI = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  TONGUE_CLINICAL_SVG
)}`;

export function getBuiltInDeckId(subjectNo: number): string {
  const clamped = subjectNo >= 1 && subjectNo <= 4 ? subjectNo : 1;
  return `builtin-s${clamped}`;
}

/**
 * Normalizes built-in and relative image paths so entries like
 * `"images/1151_醫三_Q44.png"` resolve reliably from `public/images/`
 * as `"/images/1151_%E9%86%AB%E4%B8%89_Q44.png"` across iOS Safari and Service Worker caches.
 */
export function normalizeQuestionImageSrc(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^(data:|blob:|https?:\/\/|idb:\/\/)/i.test(trimmed)) {
    return trimmed;
  }
  const cleanRel = trimmed.replace(/\\/g, '/').replace(/^\.\//, '');
  const withLeadingSlash = cleanRel.startsWith('/') ? cleanRel : `/${cleanRel}`;
  try {
    return encodeURI(decodeURI(withLeadingSlash));
  } catch {
    return encodeURI(withLeadingSlash);
  }
}

/**
 * Parses either standard JSON (array or `{ questions: [...] }`)
 * or JSONL (one JSON object per line) cleanly.
 */
export function parseQuestionsText(text: string): unknown[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) return parsed;
    if (
      parsed &&
      typeof parsed === 'object' &&
      Array.isArray((parsed as { questions?: unknown[] }).questions)
    ) {
      return (parsed as { questions: unknown[] }).questions;
    }
    if (parsed && typeof parsed === 'object') {
      return [parsed];
    }
  } catch {
    // Fallback to JSONL (newline-delimited JSON objects)
    const lines = trimmed.split(/\r?\n/);
    const records: unknown[] = [];
    for (const line of lines) {
      const cleanLine = line.trim();
      if (!cleanLine) continue;
      try {
        records.push(JSON.parse(cleanLine));
      } catch {
        // Skip malformed lines without aborting the entire bank
      }
    }
    return records;
  }

  return [];
}

export const FALLBACK_QUESTIONS: Question[] = [
  {
    id: '1131-S1-Q01',
    deckId: 'builtin-s1',
    examCode: '1131',
    exam_code: '1131',
    roc_year: 113,
    session_no: 1,
    session_label: '113年第一次',
    exam_name:
      '113年第一次專門職業及技術人員高等考試醫師牙醫師中醫師藥師考試分階段考試、醫事檢驗師、醫事放射師、物理治療師考試',
    subject_no: 1,
    subject_code: '1318',
    subject_name: '中醫臨床醫學（一）',
    subject_scope: '包括傷寒論（學）、溫病學、金匱要略、中醫證治學、中醫診斷學',
    question_number: 1,
    stem: '依《傷寒論》所述，太陽病發汗後，飲水多必喘，若「發汗後，不可更行桂枝湯，汗出而喘，無大熱者」，下列何者為最合適之主治方劑？',
    options: {
      A: '麻黃杏仁甘草石膏湯',
      B: '小青龍湯',
      C: '桂枝加厚朴杏子湯',
      D: '大青龍湯',
    },
    answer: 'A',
    accepted_answers: ['A'],
    is_all_credit: false,
    is_modified: false,
    original_answer: 'A',
    mod_note: null,
    images: [],
    source: {
      archive: '1131-考畢題答.zip',
      question_pdf: '113020_11_中醫臨床醫學（一）.pdf',
      ans_pdf: '113020_ANS11_中醫臨床醫學（一）.pdf',
      mod_pdf: null,
    },
  },
  {
    id: '1132-S2-Q18',
    deckId: 'builtin-s2',
    examCode: '1132',
    exam_code: '1132',
    roc_year: 113,
    session_no: 2,
    session_label: '113年第二次',
    exam_name:
      '113年第二次專門職業及技術人員高等考試醫師牙醫師中醫師藥師考試分階段考試、醫事檢驗師、醫事放射師、物理治療師考試',
    subject_no: 2,
    subject_code: '2318',
    subject_name: '中醫臨床醫學（二）',
    subject_scope: '包括中醫內科學、中醫婦科學、中醫兒科學',
    question_number: 18,
    stem: '42 歲女性主訴近兩個月心煩失眠、口乾咽燥、午後潮熱盜汗，偶伴耳鳴腰痠，脈細數。其舌診示意圖如附圖所示（舌質偏紅、舌尖尤甚、苔薄黃少津）。依中醫內科學辨證論治，其最可能之證型與代表方劑為何？',
    options: {
      A: '心脾兩虛證——歸脾湯',
      B: '心腎不交（陰虛火旺）證——天王補心丹合交泰丸加減',
      C: '痰火擾心證——黃連溫膽湯',
      D: '肝鬱化火證——丹梔逍遙散',
    },
    answer: 'B',
    accepted_answers: ['B'],
    is_all_credit: false,
    is_modified: false,
    original_answer: 'B',
    mod_note: null,
    images: [FALLBACK_SVG_DATA_URI],
    source: {
      archive: '1132-考畢題答.zip',
      question_pdf: '113100_12_中醫臨床醫學（二）.pdf',
      ans_pdf: '113100_ANS12_中醫臨床醫學（二）.pdf',
      mod_pdf: null,
    },
  },
  {
    id: '1141-S3-Q34',
    deckId: 'builtin-s3',
    examCode: '1141',
    exam_code: '1141',
    roc_year: 114,
    session_no: 1,
    session_label: '114年第一次',
    exam_name:
      '114年第一次專門職業及技術人員高等考試醫師牙醫師中醫師藥師考試分階段考試、醫事檢驗師、醫事放射師、物理治療師考試',
    subject_no: 3,
    subject_code: '3318',
    subject_name: '中醫臨床醫學（三）',
    subject_scope: '包括中醫外科學、中醫傷科學、中醫五官科學',
    question_number: 34,
    stem: '關於中醫外科「瘡瘍」辨陰證與陽證之敘述，若患者患部皮色焮紅、焮熱疼痛、根盤收束高突，成膿較快且潰後膿質稠厚，初期消托法最常選用下列何方？',
    options: {
      A: '陽和湯',
      B: '仙方活命飲',
      C: '五味消毒飲',
      D: '托裏消毒散',
    },
    answer: 'B 或 C',
    accepted_answers: ['B', 'C'],
    is_all_credit: false,
    is_modified: true,
    original_answer: 'B',
    mod_note:
      '經試題疑義會議審查：陽證瘡瘍初期消法以仙方活命飲為代表（瘡瘍之聖藥），惟熱毒熾盛之疔瘡癤腫亦常首選五味消毒飲清熱解毒，故更正答案為 B 或 C 均給分。',
    images: [],
    source: {
      archive: '1141-考畢題答.zip',
      question_pdf: '114020_13_中醫臨床醫學（三）.pdf',
      ans_pdf: '114020_ANS13_中醫臨床醫學（三）.pdf',
      mod_pdf: '114020_MOD13_中醫臨床醫學（三）.pdf',
    },
  },
  {
    id: '1142-S4-Q52',
    deckId: 'builtin-s4',
    examCode: '1142',
    exam_code: '1142',
    roc_year: 114,
    session_no: 2,
    session_label: '114年第二次',
    exam_name:
      '114年第二次專門職業及技術人員高等考試醫師牙醫師中醫師藥師考試分階段考試、醫事檢驗師、醫事放射師、物理治療師考試',
    subject_no: 4,
    subject_code: '4318',
    subject_name: '中醫臨床醫學（四）',
    subject_scope: '包括針灸科學',
    question_number: 52,
    stem: '有關足陽明胃經與足太陰脾經之五輸穴與原絡配穴敘述，下列何者錯誤？',
    options: {
      A: '足三里為足陽明胃經之合穴，亦屬下合穴',
      B: '衝陽為足陽明胃經之原穴，豐隆為其絡穴',
      C: '太白為足太陰脾經之輸穴與原穴，公孫為其絡穴',
      D: '商丘為足太陰脾經之經穴，屬五行中之火穴',
    },
    answer: '一律給分',
    accepted_answers: ['A', 'B', 'C', 'D'],
    is_all_credit: true,
    is_modified: true,
    original_answer: 'D',
    mod_note:
      '因原題幹中「敘述錯誤」與參考教科書版本對商丘穴五行屬性之標示印刷歧異，經考選部決議本題一律給分。',
    images: [],
    source: {
      archive: '1142-考畢題答.zip',
      question_pdf: '114100_14_中醫臨床醫學（四）.pdf',
      ans_pdf: '114100_ANS14_中醫臨床醫學（四）.pdf',
      mod_pdf: '114100_MOD14_中醫臨床醫學（四）.pdf',
    },
  },
  {
    id: '1151-S4-Q11',
    deckId: 'builtin-s4',
    examCode: '1151',
    exam_code: '1151',
    roc_year: 115,
    session_no: 1,
    session_label: '115年第一次',
    exam_name:
      '115年第一次專門職業及技術人員高等考試醫師牙醫師中醫師藥師考試分階段考試、醫事檢驗師、醫事放射師、物理治療師考試',
    subject_no: 4,
    subject_code: '4318',
    subject_name: '中醫臨床醫學（四）',
    subject_scope: '包括針灸科學',
    question_number: 11,
    stem: '依據《針灸大成》八脈交會穴之臨床配穴原則，主治「心、胸、胃」部病證，最常配伍使用下列哪一組腧穴？',
    options: {
      A: '後谿配申脈',
      B: '外關配足臨泣',
      C: '公孫配內關',
      D: '列缺配照海',
    },
    answer: 'C',
    accepted_answers: ['C'],
    is_all_credit: false,
    is_modified: false,
    original_answer: 'C',
    mod_note: null,
    images: [],
    source: {
      archive: '1151-考畢題答.zip',
      question_pdf: '115020_14_中醫臨床醫學（四）.pdf',
      ans_pdf: '115020_ANS14_中醫臨床醫學（四）.pdf',
      mod_pdf: null,
    },
  },
];

const VALID_OPTIONS = new Set<string>(['A', 'B', 'C', 'D']);

export function normalizeQuestion(
  raw: unknown,
  index: number,
  targetDeckId?: string
): Question | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const stem = typeof obj.stem === 'string' ? obj.stem.trim() : '';
  const rawOptions = obj.options as Record<string, unknown> | undefined;
  if (!stem || !rawOptions || typeof rawOptions !== 'object') return null;

  const options: Record<OptionKey, string> = {
    A: String(rawOptions.A ?? rawOptions.a ?? '').trim(),
    B: String(rawOptions.B ?? rawOptions.b ?? '').trim(),
    C: String(rawOptions.C ?? rawOptions.c ?? '').trim(),
    D: String(rawOptions.D ?? rawOptions.d ?? '').trim(),
  };

  if (!options.A && !options.B && !options.C && !options.D) return null;

  const subjectNoNum = Number(obj.subject_no);
  const subject_no = Number.isFinite(subjectNoNum) && subjectNoNum >= 1 ? subjectNoNum : 1;

  const exam_code = String(obj.exam_code ?? obj.examCode ?? '0000').trim() || '0000';
  const question_number = Number.isFinite(Number(obj.question_number))
    ? Number(obj.question_number)
    : index + 1;

  const rawAnswer = String(obj.answer ?? 'A').trim().toUpperCase();
  const is_all_credit = Boolean(obj.is_all_credit);
  const is_modified = Boolean(obj.is_modified);

  let accepted_answers: string[] = [];
  if (Array.isArray(obj.accepted_answers)) {
    accepted_answers = obj.accepted_answers
      .map((a) => String(a).trim().toUpperCase())
      .filter((a) => VALID_OPTIONS.has(a));
  }
  if (is_all_credit) {
    accepted_answers = ['A', 'B', 'C', 'D'];
  } else if (accepted_answers.length === 0) {
    accepted_answers = VALID_OPTIONS.has(rawAnswer) ? [rawAnswer] : ['A'];
  }

  const images: string[] = Array.isArray(obj.images)
    ? obj.images
        .filter((img): img is string => typeof img === 'string' && img.trim().length > 0)
        .map((img) => normalizeQuestionImageSrc(img))
        .filter((img) => img.length > 0)
    : [];

  let source: QuestionSource | null = null;
  if (obj.source && typeof obj.source === 'object') {
    const rawSrc = obj.source as Record<string, unknown>;
    const parsedSource: QuestionSource = {
      archive: typeof rawSrc.archive === 'string' && rawSrc.archive.trim() ? rawSrc.archive.trim() : null,
      question_pdf:
        typeof rawSrc.question_pdf === 'string' && rawSrc.question_pdf.trim()
          ? rawSrc.question_pdf.trim()
          : null,
      ans_pdf: typeof rawSrc.ans_pdf === 'string' && rawSrc.ans_pdf.trim() ? rawSrc.ans_pdf.trim() : null,
      mod_pdf: typeof rawSrc.mod_pdf === 'string' && rawSrc.mod_pdf.trim() ? rawSrc.mod_pdf.trim() : null,
    };
    if (
      parsedSource.archive ||
      parsedSource.question_pdf ||
      parsedSource.ans_pdf ||
      parsedSource.mod_pdf
    ) {
      source = parsedSource;
    }
  }

  const subject_scope =
    typeof obj.subject_scope === 'string' && obj.subject_scope.trim()
      ? obj.subject_scope.trim()
      : null;

  const defaultSubjectNames: Record<number, string> = {
    1: '中醫臨床醫學（一）',
    2: '中醫臨床醫學（二）',
    3: '中醫臨床醫學（三）',
    4: '中醫臨床醫學（四）',
  };

  const resolvedDeckId =
    targetDeckId ||
    (typeof obj.deckId === 'string' && obj.deckId.trim() ? obj.deckId.trim() : getBuiltInDeckId(subject_no));

  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.trim()
      : `${resolvedDeckId}-${exam_code}-S${subject_no}-Q${String(question_number).padStart(2, '0')}-${index}`;

  return {
    id,
    deckId: resolvedDeckId,
    examCode: exam_code,
    exam_code,
    roc_year: Number.isFinite(Number(obj.roc_year)) ? Number(obj.roc_year) : 113,
    session_no: Number.isFinite(Number(obj.session_no)) ? Number(obj.session_no) : 1,
    session_label:
      typeof obj.session_label === 'string' && obj.session_label.trim()
        ? obj.session_label.trim()
        : `${exam_code} 梯次`,
    exam_name:
      typeof obj.exam_name === 'string' && obj.exam_name.trim()
        ? obj.exam_name.trim()
        : '中醫師國考',
    subject_no,
    subject_code:
      typeof obj.subject_code === 'string' && obj.subject_code.trim()
        ? obj.subject_code.trim()
        : `${subject_no}318`,
    subject_name:
      typeof obj.subject_name === 'string' && obj.subject_name.trim()
        ? obj.subject_name.trim()
        : defaultSubjectNames[subject_no] ?? `自訂科目（${subject_no}）`,
    subject_scope,
    question_number,
    stem,
    options,
    answer: rawAnswer || accepted_answers[0] || 'A',
    accepted_answers,
    is_all_credit,
    is_modified,
    original_answer:
      typeof obj.original_answer === 'string' && obj.original_answer.trim()
        ? obj.original_answer.trim().toUpperCase()
        : null,
    mod_note:
      typeof obj.mod_note === 'string' && obj.mod_note.trim() ? obj.mod_note.trim() : null,
    images,
    source,
  };
}

export function isChoiceCorrect(question: Question, choice: OptionKey): boolean {
  if (question.is_all_credit) return true;
  return question.accepted_answers.includes(choice);
}

export function isMultipleChoiceCorrect(question: Question, choices: OptionKey[]): boolean {
  if (question.is_all_credit) return true;
  if (choices.length === 0) return false;
  const expected = [...new Set(question.accepted_answers)].sort();
  const actual = [...new Set(choices)].sort();
  if (expected.length !== actual.length) return false;
  return expected.every((val, i) => val === actual[i]);
}
