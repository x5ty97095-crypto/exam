import { useState } from 'react';
import { CheckCircle2, Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  /** Compact button for top bar / dashboard vs detailed card row inside Settings modal */
  variant?: 'compact' | 'panel';
}

export function PWAInstallButton({ variant = 'compact' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // When running as standalone installed PWA: hide compact header button, show status in panel
  if (isInstalled) {
    if (variant === 'panel') {
      return (
        <div className="rounded-xl border border-[var(--status-correct)]/35 bg-[var(--status-correct-soft)] px-3.5 py-3 flex items-center gap-2.5 text-xs text-[var(--status-correct)] font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>已安裝為獨立 App（Standalone 離線模式運行中）</span>
        </div>
      );
    }
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowIOSGuide(true);
    }
  };

  // In compact mode (header / dashboard), only show if natively installable OR on iOS/iPadOS
  if (variant === 'compact' && !isInstallable && !isIOS) {
    return null;
  }

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={handleInstallClick}
          className="min-h-[38px] px-3 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
          title="安裝到主畫面以支援離線刷題"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{isIOS && !isInstallable ? '加入主畫面' : '安裝離線 App'}</span>
        </button>
      ) : (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-[var(--accent)]" />
                <span>安裝到主畫面（離線刷題）</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {isInstallable
                  ? '可一鍵安裝至裝置桌面，無需網址列並完整支援離線題庫與進度儲存。'
                  : '支援 iPad / iPhone Safari「加入主畫面」，開啟全螢幕護眼離線刷題體驗。'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleInstallClick}
            className="w-full min-h-[42px] px-4 rounded-xl bg-[var(--accent)] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-92 transition-opacity"
          >
            <Download className="w-4 h-4" />
            <span>{isInstallable ? '立即安裝 App' : '查看 iPad / iPhone 加入主畫面步驟'}</span>
          </button>
        </div>
      )}

      {/* Guided iOS / iPadOS / Browser Installation Instructions Modal */}
      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowIOSGuide(false)}
          role="dialog"
          aria-modal="true"
          aria-label="加入主畫面離線使用步驟"
        >
          <div
            className="w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 space-y-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                在 iPad / iPhone 加入主畫面
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-[var(--bg-muted)] flex items-center justify-center text-[var(--text-secondary)]"
                aria-label="關閉視窗"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ol className="space-y-3 text-sm text-[var(--text-secondary)] leading-relaxed">
              <li className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  1
                </span>
                <span>
                  在 Safari 工具列點擊{' '}
                  <strong className="text-[var(--text-primary)] inline-flex items-center gap-1 align-middle">
                    <Share className="w-3.5 h-3.5 text-[var(--accent)]" />
                    分享
                  </strong>{' '}
                  按鈕（iPad 位於右上角，iPhone 位於底部中央）。
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  2
                </span>
                <span>
                  向下捲動選單，點選{' '}
                  <strong className="text-[var(--text-primary)] inline-flex items-center gap-1 align-middle">
                    <PlusSquare className="w-3.5 h-3.5 text-[var(--accent)]" />
                    加入主畫面
                  </strong>
                  ，並確認名稱後按「新增」。
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  3
                </span>
                <span>
                  日後從桌面圖示開啟即以無網址列 Standalone 模式運行，所有題庫與 IndexedDB 進度皆可離線使用。
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-[var(--accent)] text-white text-sm font-semibold hover:opacity-92 transition-opacity"
            >
              我知道了
            </button>
          </div>
        </div>
      )}
    </>
  );
}
