# 中醫臨床醫學（一）～（四）精華考點資料集（`high_yield`）

本目錄收錄由 **113-1 ～ 115-2**（全 4 科、13 子科目、1,920 題）專技高考中醫師（二）歷屆詳解數據統整而成之「考前速讀精華考點」結構化 JSON，設計目標為供前端（如 React / Vite 刷題系統）直接渲染主題式考點卡片，並串聯歷屆題庫進行專項練習。

---

## 一、檔案一覽

| 檔案 | 大小（約） | 用途 |
| :--- | :---: | :--- |
| `high_yield_index.json` | 4 KB | 輕量總覽目錄（各科／子科目統計與分科檔案路徑），適合首頁與側邊欄初始載入 |
| `high_yield_S1.json` | 333 KB | 中醫臨床醫學（一）：5 子科、25 單元、104 張考點卡（串聯 480 題） |
| `high_yield_S2.json` | 290 KB | 中醫臨床醫學（二）：3 子科、17 單元、74 張考點卡（內科細拆 7 單元 33 卡；串聯 480 題） |
| `high_yield_S3.json` | 280 KB | 中醫臨床醫學（三）：3 子科、17 單元、74 張考點卡（傷科細拆 7 單元 33 卡；串聯 480 題） |
| `high_yield_S4.json` | 250 KB | 中醫臨床醫學（四）：2 子科、12 單元、53 張考點卡（基礎針灸細拆 7 單元 32 卡；串聯 480 題） |
| `high_yield_all.json` | 1.2 MB | 全四科單一合併檔（含 `manifest` 與 `subjects` 陣列，共 71 單元、305 張考點卡、1,920 題 100% 串聯） |

---

## 二、階層架構與 TypeScript Schema

資料採嚴格四層樹狀架構：**`Subject（考科）→ SubSubject（子科目）→ Module（主題單元）→ Card（精華考點卡片）`**。所有 `sub_subject_id`、`module_id`、`card_id` 皆保證**全域唯一**，可直接作為 React `key` 或前端路由參數。

```ts
export type Priority = "S" | "A" | "B";
// "S": 超高頻必考 | "A": 高頻常考 | "B": 易錯陷阱與細節重點

export interface ComparisonTable {
  headers: string[];
  rows: string[][]; // 每列長度皆已校驗等於 headers.length
}

export interface HighYieldCard {
  card_id: string;              // 例："S1-1-M1-C1"（全域唯一）
  title: string;                // 考點標題
  priority: Priority;           // "S" | "A" | "B"
  question_count: number;       // 對應歷屆真實出題數（= related_question_ids.length）
  exam_codes: string[];         // 出現年度梯次，例：["1131", "1142", "1151"]
  has_mod_question: boolean;    // 關聯題目中是否包含更正答案（MOD）題
  core_points: string[];        // 3–5 條精練核心重點
  comparison_table: ComparisonTable | null; // 鑑別對照表（無則為 null）
  memory_tip: string;           // 考前秒殺記憶口訣
  pitfalls: string[];           // 國考常見命題陷阱
  related_question_ids: string[]; // 對應題庫 ID，例：["1131-S1-Q02", "1142-S1-Q05"]
}

export interface HighYieldModule {
  module_id: string;            // 例："S1-1-M1"
  module_title: string;         // 主題單元名稱
  summary: string;              // 單元導讀摘要
  cards: HighYieldCard[];
}

export interface SubSubjectHighYield {
  subject_no: 1 | 2 | 3 | 4;
  subject_name: string;         // 例："中醫臨床醫學（一）"
  sub_subject_id: string;       // 例："S1-1"
  sub_subject: string;          // 例："傷寒論（學）"
  question_count: number;       // 該子科目歷屆總題數
  overview: string;             // 命題趨勢總覽
  stats: {
    module_count: number;
    card_count: number;
    linked_unique_questions: number;
  };
  modules: HighYieldModule[];
}

export interface SubjectHighYield {
  subject_no: 1 | 2 | 3 | 4;
  subject_name: string;
  total_questions: number;
  total_modules: number;
  total_cards: number;
  total_linked_questions: number;
  sub_subjects: SubSubjectHighYield[];
}
```

---

## 三、前後端串接範例

### 1. 前端（React / TypeScript）按考科載入並串聯刷題
```ts
// 1. 先載入輕量目錄
const indexRes = await fetch("/data/high_yield/high_yield_index.json");
const manifest = await indexRes.json();

// 2. 使用者切換至「中醫臨床醫學（一）」時按需載入 S1 精華考點
const s1Res = await fetch("/data/high_yield/high_yield_S1.json");
const s1Guide: SubjectHighYield = await s1Res.json();

// 3. 篩選 S 級超高頻必考卡片
const sTierCards = s1Guide.sub_subjects.flatMap((sub) =>
  sub.modules.flatMap((mod) =>
    mod.cards.filter((card) => card.priority === "S")
  )
);

// 4. 點擊「練習此考點歷屆試題」：直接以 related_question_ids 對應 /data/questions_S1_explained.json
function getQuestionsForCard(card: HighYieldCard, questionMap: Map<string, Question>) {
  return card.related_question_ids
    .map((id) => questionMap.get(id))
    .filter(Boolean);
}
```

### 2. 後端／資料分析（Python）
```python
import json

with open("public/data/high_yield/high_yield_all.json", encoding="utf-8") as f:
    data = json.load(f)

print(data["manifest"]["totals"])
# {'subjects': 4, 'sub_subjects': 13, 'modules': 71, 'cards': 305, 'linked_unique_questions': 1920}
```

---

## 四、資料品質保證

- **零幻覺頻率統計**：每張卡片的 `question_count`、`exam_codes` 與 `has_mod_question` 皆由程式針對 1,920 題正式題庫反查重算，所有 `related_question_ids` 均保證存在於對應 `questions_S{1..4}_explained.json` 中。
- **表格維度校驗**：所有 `comparison_table` 均已驗證每列欄位數與 `headers` 一致，可直接安全渲染為 HTML `<table>`。
