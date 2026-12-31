import { useEffect, useState } from 'react';
import { normalizeQuestionImageSrc } from '../data/fallbackQuestions';
import { examDb, isIdbImageUri } from '../db/examDb';

/**
 * Resolves any `idb://{deckId}/{filename}` URIs from IndexedDB `image_blobs`
 * into live Object URLs while normalizing relative `images/...` paths to `/images/...`
 * and passing normal URLs and SVG data URIs straight through.
 * Automatically revokes created Object URLs on unmount or image list change.
 */
export function useResolvedImages(images: string[]): string[] {
  const [resolved, setResolved] = useState<string[]>(() =>
    images.map((src) => (isIdbImageUri(src) ? src : normalizeQuestionImageSrc(src)))
  );
  const keySignature = images.join('|');

  useEffect(() => {
    const hasIdb = images.some((src) => isIdbImageUri(src));
    if (!hasIdb) {
      setResolved(images.map((src) => normalizeQuestionImageSrc(src)));
      return;
    }

    let cancelled = false;
    const createdUrls: string[] = [];

    async function resolveAll() {
      const next = await Promise.all(
        images.map(async (src) => {
          if (!isIdbImageUri(src)) return normalizeQuestionImageSrc(src);
          try {
            const entry = await examDb.getImageBlob(src);
            if (!entry?.blob) return src;
            const objectUrl = URL.createObjectURL(entry.blob);
            createdUrls.push(objectUrl);
            return objectUrl;
          } catch {
            return src;
          }
        })
      );

      if (!cancelled) {
        setResolved(next);
      } else {
        createdUrls.forEach((u) => URL.revokeObjectURL(u));
      }
    }

    resolveAll();

    return () => {
      cancelled = true;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [keySignature]);

  return resolved;
}
