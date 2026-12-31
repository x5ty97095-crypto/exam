import { useState } from 'react';
import { Expand, ImageOff, Pin, PinOff } from 'lucide-react';
import { useResolvedImages } from '../hooks/useResolvedImages';

interface QuestionImagesProps {
  images: string[];
  onOpenLightbox: (images: string[], index: number) => void;
  showMobilePinButton?: boolean;
  isPinnedOnMobile?: boolean;
  onToggleMobilePin?: () => void;
  compact?: boolean;
}

export function QuestionImages({
  images,
  onOpenLightbox,
  showMobilePinButton = false,
  isPinnedOnMobile = false,
  onToggleMobilePin,
  compact = false,
}: QuestionImagesProps) {
  const [failedIndices, setFailedIndices] = useState<Record<number, boolean>>({});
  const resolvedImages = useResolvedImages(images);

  if (!images || images.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
          試題附圖（共 {images.length} 張 · 點擊可放大縮放）
        </span>
        {showMobilePinButton && onToggleMobilePin && (
          <button
            type="button"
            onClick={onToggleMobilePin}
            className={`md:hidden min-h-[36px] px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 ${
              isPinnedOnMobile
                ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                : 'bg-[var(--bg-card)] text-[var(--text-primary)] border-[var(--border-subtle)] hover:bg-[var(--bg-muted)]'
            }`}
          >
            {isPinnedOnMobile ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
            <span>{isPinnedOnMobile ? '取消頂部釘選' : '釘選縮圖於頂部'}</span>
          </button>
        )}
      </div>

      <div className={`grid gap-3 ${images.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
        {resolvedImages.map((src, idx) => {
          const hasFailed = failedIndices[idx];
          return (
            <div
              key={`${idx}-${images[idx]?.slice(0, 32)}`}
              className="group relative rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] overflow-hidden"
            >
              {hasFailed ? (
                <div className="flex flex-col items-center justify-center gap-2 py-8 px-4 text-[var(--text-secondary)] text-xs">
                  <ImageOff className="w-6 h-6 opacity-60" />
                  <span>附圖無法載入（{images[idx]?.slice(0, 40)}）</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenLightbox(images, idx)}
                  className="block w-full text-left focus-visible:outline-none"
                  aria-label={`放大檢視附圖 ${idx + 1}`}
                >
                  <img
                    src={src}
                    alt={`試題附圖 ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    onError={() => setFailedIndices((prev) => ({ ...prev, [idx]: true }))}
                    className={`w-full object-contain bg-[var(--bg-muted)]/40 tcm-exam-image ${
                      compact ? 'max-h-48' : 'max-h-[420px] lg:max-h-[520px]'
                    }`}
                  />
                  <span className="absolute right-2.5 bottom-2.5 min-h-[32px] px-2.5 rounded-lg bg-black/65 text-white text-xs font-medium flex items-center gap-1 opacity-90 group-hover:opacity-100 transition-opacity">
                    <Expand className="w-3.5 h-3.5" />
                    <span>放大</span>
                  </span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface MobilePinnedThumbnailBarProps {
  images: string[];
  onOpenLightbox: (images: string[], index: number) => void;
  onUnpin: () => void;
}

export function MobilePinnedThumbnailBar({
  images,
  onOpenLightbox,
  onUnpin,
}: MobilePinnedThumbnailBarProps) {
  const resolvedImages = useResolvedImages(images);

  if (!images || images.length === 0) return null;

  return (
    <div
      data-no-swipe="true"
      className="md:hidden shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 flex items-center gap-2.5"
    >
      <div className="flex items-center gap-2 overflow-x-auto flex-1 min-w-0">
        {resolvedImages.map((src, idx) => (
          <button
            key={`pinned-${idx}`}
            type="button"
            onClick={() => onOpenLightbox(images, idx)}
            className="relative shrink-0 h-14 w-20 rounded-lg overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-muted)]"
            aria-label={`點擊放大已釘選附圖 ${idx + 1}`}
          >
            <img
              src={src}
              alt={`已釘選附圖 ${idx + 1}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover tcm-exam-image"
            />
          </button>
        ))}
        <span className="text-xs text-[var(--text-secondary)] whitespace-nowrap">
          點縮圖全螢幕放大
        </span>
      </div>
      <button
        type="button"
        onClick={onUnpin}
        className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-muted)] flex items-center gap-1 shrink-0 whitespace-nowrap"
        aria-label="取消釘選縮圖"
      >
        <PinOff className="w-3.5 h-3.5" />
        <span>收合</span>
      </button>
    </div>
  );
}
