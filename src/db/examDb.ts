import { Deck, ImageBlobEntry, Question, ReviewRecord } from '../types/exam';

const DB_NAME = 'tcm_exam_db_v1';
const DB_VERSION = 1;

export const STORE_NAMES = {
  DECKS: 'decks',
  QUESTIONS: 'questions',
  REVIEW_RECORDS: 'review_records',
  IMAGE_BLOBS: 'image_blobs',
} as const;

let dbPromise: Promise<IDBDatabase> | null = null;

function openExamDB(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is not supported in this browser'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORE_NAMES.DECKS)) {
        db.createObjectStore(STORE_NAMES.DECKS, { keyPath: 'id' });
      }

      if (!db.objectStoreNames.contains(STORE_NAMES.QUESTIONS)) {
        const qStore = db.createObjectStore(STORE_NAMES.QUESTIONS, { keyPath: 'id' });
        qStore.createIndex('by_deckId', 'deckId', { unique: false });
        qStore.createIndex('by_examCode', 'examCode', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_NAMES.REVIEW_RECORDS)) {
        db.createObjectStore(STORE_NAMES.REVIEW_RECORDS, { keyPath: 'questionId' });
      }

      if (!db.objectStoreNames.contains(STORE_NAMES.IMAGE_BLOBS)) {
        const imgStore = db.createObjectStore(STORE_NAMES.IMAGE_BLOBS, { keyPath: 'key' });
        imgStore.createIndex('by_deckId', 'deckId', { unique: false });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    };
  });

  return dbPromise;
}

function reqToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export function buildImageBlobKey(deckId: string, filename: string): string {
  const safeFile = filename.trim().replace(/^\/+/, '');
  return `idb://${deckId}/${safeFile}`;
}

export function isIdbImageUri(src: string): boolean {
  return src.startsWith('idb://');
}

export const examDb = {
  async getAllDecks(): Promise<Deck[]> {
    const db = await openExamDB();
    const tx = db.transaction(STORE_NAMES.DECKS, 'readonly');
    return reqToPromise(tx.objectStore(STORE_NAMES.DECKS).getAll());
  },

  async putDecks(decks: Deck[]): Promise<void> {
    if (decks.length === 0) return;
    const db = await openExamDB();
    const tx = db.transaction(STORE_NAMES.DECKS, 'readwrite');
    const store = tx.objectStore(STORE_NAMES.DECKS);
    for (const deck of decks) {
      store.put(deck);
    }
    await txDone(tx);
  },

  async deleteDeckAndAssets(deckId: string): Promise<void> {
    const db = await openExamDB();
    const tx = db.transaction(
      [STORE_NAMES.DECKS, STORE_NAMES.QUESTIONS, STORE_NAMES.IMAGE_BLOBS],
      'readwrite'
    );

    tx.objectStore(STORE_NAMES.DECKS).delete(deckId);

    // Delete all questions belonging to this deckId (without touching review_records)
    const qIndex = tx.objectStore(STORE_NAMES.QUESTIONS).index('by_deckId');
    const qKeys = await reqToPromise(qIndex.getAllKeys(IDBKeyRange.only(deckId)));
    const qStore = tx.objectStore(STORE_NAMES.QUESTIONS);
    for (const key of qKeys) {
      qStore.delete(key);
    }

    // Delete all image_blobs belonging to this deckId
    const imgIndex = tx.objectStore(STORE_NAMES.IMAGE_BLOBS).index('by_deckId');
    const imgKeys = await reqToPromise(imgIndex.getAllKeys(IDBKeyRange.only(deckId)));
    const imgStore = tx.objectStore(STORE_NAMES.IMAGE_BLOBS);
    for (const key of imgKeys) {
      imgStore.delete(key);
    }

    await txDone(tx);
  },

  async getAllQuestions(): Promise<Question[]> {
    const db = await openExamDB();
    const tx = db.transaction(STORE_NAMES.QUESTIONS, 'readonly');
    return reqToPromise(tx.objectStore(STORE_NAMES.QUESTIONS).getAll());
  },

  async getQuestionsByDeckId(deckId: string): Promise<Question[]> {
    const db = await openExamDB();
    const tx = db.transaction(STORE_NAMES.QUESTIONS, 'readonly');
    const index = tx.objectStore(STORE_NAMES.QUESTIONS).index('by_deckId');
    return reqToPromise(index.getAll(IDBKeyRange.only(deckId)));
  },

  async getQuestionsByExamCode(examCode: string): Promise<Question[]> {
    const db = await openExamDB();
    const tx = db.transaction(STORE_NAMES.QUESTIONS, 'readonly');
    const index = tx.objectStore(STORE_NAMES.QUESTIONS).index('by_examCode');
    return reqToPromise(index.getAll(IDBKeyRange.only(examCode)));
  },

  /**
   * Synchronizes built-in decks & built-in questions ONLY.
   * Deliberately leaves `review_records` and custom decks untouched so future
   * updates to /data/questions.json never erase user wrong marks, notes, or SM-2 progress.
   */
  async syncBuiltInCatalog(builtInDecks: Deck[], builtInQuestions: Question[]): Promise<void> {
    const db = await openExamDB();
    const builtInDeckIds = builtInDecks.map((d) => d.id);

    // Phase 1: Collect stale built-in question keys in a single readonly transaction
    const readTx = db.transaction(STORE_NAMES.QUESTIONS, 'readonly');
    const readIndex = readTx.objectStore(STORE_NAMES.QUESTIONS).index('by_deckId');
    const keyBatches = await Promise.all(
      builtInDeckIds.map((dId) => reqToPromise(readIndex.getAllKeys(IDBKeyRange.only(dId))))
    );

    // Phase 2: Perform all deletes + puts synchronously inside one readwrite transaction
    // (prevents WebKit/iOS Safari from auto-committing transactions between awaits)
    const writeTx = db.transaction([STORE_NAMES.DECKS, STORE_NAMES.QUESTIONS], 'readwrite');
    const deckStore = writeTx.objectStore(STORE_NAMES.DECKS);
    const qStore = writeTx.objectStore(STORE_NAMES.QUESTIONS);

    for (const batch of keyBatches) {
      for (const k of batch) {
        qStore.delete(k);
      }
    }

    for (const deck of builtInDecks) {
      deckStore.put(deck);
    }

    for (const q of builtInQuestions) {
      qStore.put(q);
    }

    await txDone(writeTx);
  },

  async putQuestions(questions: Question[]): Promise<void> {
    if (questions.length === 0) return;
    const db = await openExamDB();
    const tx = db.transaction(STORE_NAMES.QUESTIONS, 'readwrite');
    const store = tx.objectStore(STORE_NAMES.QUESTIONS);
    for (const q of questions) {
      store.put(q);
    }
    await txDone(tx);
  },

  async getAllReviewRecords(): Promise<ReviewRecord[]> {
    const db = await openExamDB();
    const tx = db.transaction(STORE_NAMES.REVIEW_RECORDS, 'readonly');
    return reqToPromise(tx.objectStore(STORE_NAMES.REVIEW_RECORDS).getAll());
  },

  async putReviewRecord(record: ReviewRecord): Promise<void> {
    const db = await openExamDB();
    const tx = db.transaction(STORE_NAMES.REVIEW_RECORDS, 'readwrite');
    tx.objectStore(STORE_NAMES.REVIEW_RECORDS).put(record);
    await txDone(tx);
  },

  async putReviewRecords(records: ReviewRecord[]): Promise<void> {
    if (records.length === 0) return;
    const db = await openExamDB();
    const tx = db.transaction(STORE_NAMES.REVIEW_RECORDS, 'readwrite');
    const store = tx.objectStore(STORE_NAMES.REVIEW_RECORDS);
    for (const rec of records) {
      store.put(rec);
    }
    await txDone(tx);
  },

  async deleteReviewRecords(questionIds?: string[]): Promise<void> {
    const db = await openExamDB();
    const tx = db.transaction(STORE_NAMES.REVIEW_RECORDS, 'readwrite');
    const store = tx.objectStore(STORE_NAMES.REVIEW_RECORDS);
    if (!questionIds) {
      store.clear();
    } else {
      for (const id of questionIds) {
        store.delete(id);
      }
    }
    await txDone(tx);
  },

  async putImageBlob(deckId: string, filename: string, blob: Blob): Promise<ImageBlobEntry> {
    const key = buildImageBlobKey(deckId, filename);
    const entry: ImageBlobEntry = {
      key,
      deckId,
      filename,
      blob,
      mimeType: blob.type || 'image/png',
      createdAt: Date.now(),
    };
    const db = await openExamDB();
    const tx = db.transaction(STORE_NAMES.IMAGE_BLOBS, 'readwrite');
    tx.objectStore(STORE_NAMES.IMAGE_BLOBS).put(entry);
    await txDone(tx);
    return entry;
  },

  async getImageBlob(key: string): Promise<ImageBlobEntry | undefined> {
    const db = await openExamDB();
    const tx = db.transaction(STORE_NAMES.IMAGE_BLOBS, 'readonly');
    return reqToPromise(tx.objectStore(STORE_NAMES.IMAGE_BLOBS).get(key));
  },

  async getAllImageBlobMeta(): Promise<Array<Omit<ImageBlobEntry, 'blob'> & { size: number }>> {
    const db = await openExamDB();
    const tx = db.transaction(STORE_NAMES.IMAGE_BLOBS, 'readonly');
    const all = await reqToPromise<ImageBlobEntry[]>(
      tx.objectStore(STORE_NAMES.IMAGE_BLOBS).getAll()
    );
    return all.map(({ blob, ...rest }) => ({
      ...rest,
      size: blob?.size ?? 0,
    }));
  },

  async deleteImageBlob(key: string): Promise<void> {
    const db = await openExamDB();
    const tx = db.transaction(STORE_NAMES.IMAGE_BLOBS, 'readwrite');
    tx.objectStore(STORE_NAMES.IMAGE_BLOBS).delete(key);
    await txDone(tx);
  },
};
