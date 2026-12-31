import { Hand, Monitor, Moon, ShieldCheck, Sun, Type, X } from 'lucide-react';
import { AppSettings, FontSizeMode, ThemeMode } from '../types/exam';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSetTheme: (theme: ThemeMode) => void;
  onSetFontSize: (size: FontSizeMode) => void;
  onSetConfirmBeforeSubmit: (enabled: boolean) => void;
  onSetSwipeNavigation: (enabled: boolean) => void;
}

const THEME_OPTIONS: Array<{
  value: ThemeMode;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: 'system', label: '跟隨系統', desc: '自動切換', icon: Monitor },
  { value: 'light', label: '暖紙淺色', desc: 'Warm Paper', icon: Sun },
  { value: 'dark', label: '柔板深色', desc: 'Soft Slate', icon: Moon },
];

const FONT_OPTIONS: Array<{ value: FontSizeMode; label: string }> = [
  { value: 'sm', label: '小' },
  { value: 'md', label: '中' },
  { value: 'lg', label: '大' },
];

export function SettingsModal({
  isOpen,
  settings,
  onClose,
  onSetTheme,
  onSetFontSize,
  onSetConfirmBeforeSubmit,
  onSetSwipeNavigation,
}: SettingsModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="個人化與刷題手感設定"
    >
      <div
        className="w-full sm:max-w-md max-h-[88dvh] rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">刷題設定與離線安裝</h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              所有偏好皆自動儲存於本機裝置
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-lg hover:bg-[var(--bg-muted)] flex items-center justify-center text-[var(--text-secondary)]"
            aria-label="關閉設定視窗"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Settings Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Touch & Gesture Ergonomics */}
          <section className="space-y-3">
            <div className="text-xs font-semibold text-[var(--text-secondary)]">行動端刷題手感</div>

            {/* Anti-misclick confirm mode toggle */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[var(--accent)] shrink-0" />
                  <span>作答確認模式（防誤觸）</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {settings.confirmBeforeSubmit
                    ? '已開啟：點擊選項僅選取高亮，需再點底部「確認送出」才判題，避免單手滑動誤觸。'
                    : '目前關閉（預設高速刷題）：點擊選項立即判題並顯示結果。'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.confirmBeforeSubmit}
                aria-label="切換作答確認模式"
                onClick={() => onSetConfirmBeforeSubmit(!settings.confirmBeforeSubmit)}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors mt-0.5 ${
                  settings.confirmBeforeSubmit
                    ? 'border-[var(--accent)] bg-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-muted)]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                    settings.confirmBeforeSubmit ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Swipe left/right navigation toggle */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Hand className="w-4 h-4 text-[var(--accent)] shrink-0" />
                  <span>左右滑動切換上／下一題</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  單指左右滑動即可切換題目，自動排除橫向捲動區塊、縮放狀態與附圖燈箱手勢。
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.swipeNavigation}
                aria-label="切換左右滑動切題手勢"
                onClick={() => onSetSwipeNavigation(!settings.swipeNavigation)}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors mt-0.5 ${
                  settings.swipeNavigation
                    ? 'border-[var(--accent)] bg-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-muted)]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                    settings.swipeNavigation ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </section>

          {/* Eye-Care Theme Mode */}
          <section className="space-y-2.5">
            <div className="text-xs font-semibold text-[var(--text-secondary)]">護眼雙色主題</div>
            <div className="grid grid-cols-3 gap-2">
              {THEME_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = settings.theme === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onSetTheme(opt.value)}
                    className={`min-h-[58px] px-2 py-2 rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="text-xs whitespace-nowrap">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Font Size */}
          <section className="space-y-2.5">
            <div className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <Type className="w-3.5 h-3.5" />
              <span>題幹與選項字體大小</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {FONT_OPTIONS.map((opt) => {
                const active = settings.fontSize === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onSetFontSize(opt.value)}
                    className={`min-h-[44px] rounded-xl border text-sm transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* PWA Install & Offline Readiness */}
          <section className="space-y-2.5">
            <div className="text-xs font-semibold text-[var(--text-secondary)]">離線支援與安裝</div>
            <PWAInstallButton variant="panel" />
          </section>
        </div>
      </div>
    </div>
  );
}
