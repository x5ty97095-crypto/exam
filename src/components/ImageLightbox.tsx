import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Sun,
  SunDim,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useResolvedImages } from '../hooks/useResolvedImages';

interface ImageLightboxProps {
  images: string[];
  initialIndex: number;
  isDark: boolean;
  onClose: () => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;

export function ImageLightbox({ images, initialIndex, isDark, onClose }: ImageLightboxProps) {
  const resolvedImages = useResolvedImages(images);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [rawBrightness, setRawBrightness] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const dragStartRef = useRef<{ x: number; y: number; originX: number; originY: number } | null>(null);
  const pinchStartRef = useRef<{ distance: number; initialScale: number } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const resetTransform = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const clampScale = (val: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, val));

  const zoomBy = useCallback((delta: number) => {
    setScale((prev) => {
      const next = clampScale(Number((prev + delta).toFixed(2)));
      if (next <= 1.01) {
        setOffset({ x: 0, y: 0 });
        return 1;
      }
      return next;
    });
  }, []);

  const goToIndex = useCallback(
    (nextIndex: number) => {
      if (nextIndex < 0 || nextIndex >= images.length) return;
      setCurrentIndex(nextIndex);
      resetTransform();
    },
    [images.length, resetTransform]
  );

  // Keyboard controls while lightbox is open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomBy(0.5);
      } else if (e.key === '-') {
        e.preventDefault();
        zoomBy(-0.5);
      } else if (e.key === '0') {
        e.preventDefault();
        resetTransform();
      } else if (e.key === 'ArrowLeft' && images.length > 1) {
        e.preventDefault();
        goToIndex((currentIndex - 1 + images.length) % images.length);
      } else if (e.key === 'ArrowRight' && images.length > 1) {
        e.preventDefault();
        goToIndex((currentIndex + 1) % images.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentIndex, goToIndex, images.length, onClose, resetTransform, zoomBy]);

  // Wheel zoom
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    zoomBy(delta);
  };

  // Pointer drag pan (mouse / single finger)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return; // Handled by touch events for pinch support
    if (scale <= 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset({
      x: dragStartRef.current.originX + dx,
      y: dragStartRef.current.originY + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    dragStartRef.current = null;
    setIsDragging(false);
  };

  // Touch pinch-to-zoom & single-finger pan
  const getTouchDistance = (touches: React.TouchList) => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      pinchStartRef.current = {
        distance: getTouchDistance(e.touches),
        initialScale: scale,
      };
      dragStartRef.current = null;
    } else if (e.touches.length === 1 && scale > 1) {
      setIsDragging(true);
      dragStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        originX: offset.x,
        originY: offset.y,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartRef.current) {
      const currentDist = getTouchDistance(e.touches);
      const ratio = currentDist / Math.max(1, pinchStartRef.current.distance);
      const nextScale = clampScale(pinchStartRef.current.initialScale * ratio);
      setScale(nextScale);
      if (nextScale <= 1.02) {
        setOffset({ x: 0, y: 0 });
      }
    } else if (e.touches.length === 1 && dragStartRef.current && scale > 1) {
      const dx = e.touches[0].clientX - dragStartRef.current.x;
      const dy = e.touches[0].clientY - dragStartRef.current.y;
      setOffset({
        x: dragStartRef.current.originX + dx,
        y: dragStartRef.current.originY + dy,
      });
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchStartRef.current = null;
    }
    if (e.touches.length === 0) {
      dragStartRef.current = null;
      setIsDragging(false);
    }
  };

  const handleDoubleClick = () => {
    if (scale > 1.1) {
      resetTransform();
    } else {
      setScale(2);
    }
  };

  const activeSrc = resolvedImages[currentIndex] ?? images[currentIndex];
  const zoomPercent = Math.round(scale * 100);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/92 text-[#ECEEF2] select-none"
      role="dialog"
      aria-modal="true"
      aria-label="試題附圖燈箱檢視"
    >
      {/* Top Toolbar */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-3 text-sm tabular-nums text-white/80 min-w-0">
          <span className="font-medium whitespace-nowrap">
            附圖檢視 {images.length > 1 ? `${currentIndex + 1} / ${images.length}` : ''}
          </span>
          <span aria-hidden="true" className="text-white/30">
            ·
          </span>
          <span className="whitespace-nowrap">{zoomPercent}%</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isDark && (
            <button
              type="button"
              onClick={() => setRawBrightness((v) => !v)}
              className={`min-h-[40px] px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 border ${
                rawBrightness
                  ? 'bg-white text-[#191B1F] border-white'
                  : 'bg-white/10 text-white border-white/15 hover:bg-white/15'
              }`}
              title="切換深色護眼濾鏡或原始亮度"
            >
              {rawBrightness ? <Sun className="w-4 h-4" /> : <SunDim className="w-4 h-4" />}
              <span>原始亮度</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
            aria-label="關閉燈箱"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Interactive Viewport */}
      <div
        ref={containerRef}
        className={`relative flex-1 overflow-hidden flex items-center justify-center touch-none ${
          scale > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
        }`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onDoubleClick={handleDoubleClick}
      >
        <img
          src={activeSrc}
          alt={`試題附圖 ${currentIndex + 1}`}
          draggable={false}
          referrerPolicy="no-referrer"
          className={`max-w-[94vw] max-h-[76dvh] object-contain rounded-lg transition-transform duration-100 ease-out tcm-exam-image ${
            rawBrightness ? 'tcm-exam-image-raw' : ''
          }`}
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
            transitionProperty: isDragging ? 'none' : 'transform',
          }}
        />

        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => goToIndex((currentIndex - 1 + images.length) % images.length)}
              className="absolute left-3 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-full bg-black/55 hover:bg-black/75 border border-white/15 flex items-center justify-center transition-colors"
              aria-label="上一張圖片"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => goToIndex((currentIndex + 1) % images.length)}
              className="absolute right-3 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-full bg-black/55 hover:bg-black/75 border border-white/15 flex items-center justify-center transition-colors"
              aria-label="下一張圖片"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}
      </div>

      {/* Bottom Zoom Controls */}
      <div className="flex items-center justify-center gap-2 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => zoomBy(-0.5)}
          disabled={scale <= MIN_SCALE}
          className="min-h-[44px] min-w-[44px] px-3 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-35 flex items-center justify-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap"
          aria-label="縮小"
        >
          <ZoomOut className="w-4 h-4" />
          <span className="hidden sm:inline">縮小</span>
        </button>

        <button
          type="button"
          onClick={resetTransform}
          className="min-h-[44px] px-4 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap tabular-nums"
          aria-label="重設縮放"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>重設 ({zoomPercent}%)</span>
        </button>

        <button
          type="button"
          onClick={() => zoomBy(0.5)}
          disabled={scale >= MAX_SCALE}
          className="min-h-[44px] min-w-[44px] px-3 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-35 flex items-center justify-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap"
          aria-label="放大"
        >
          <ZoomIn className="w-4 h-4" />
          <span className="hidden sm:inline">放大</span>
        </button>
      </div>
    </div>
  );
}
