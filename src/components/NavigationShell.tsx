import React from 'react';
import {
  BookOpenCheck,
  Database,
  FileWarning,
  Home,
  Monitor,
  Moon,
  SlidersHorizontal,
  Sun,
  Type,
} from 'lucide-react';
import { FontSizeMode, TabId, ThemeMode } from '../types/exam';

interface NavigationShellProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  wrongCount: number;
  theme: ThemeMode;
  resolvedDark: boolean;
  onCycleTheme: () => void;
  onSetTheme: (theme: ThemeMode) => void;
  fontSize: FontSizeMode;
  onSetFontSize: (size: FontSizeMode) => void;
  onOpenSettings: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: '首頁總覽', shortLabel: '首頁', icon: Home },
  { id: 'quiz', label: '刷題練習', shortLabel: '刷題', icon: BookOpenCheck },
  { id: 'wrong', label: '錯題本', shortLabel: '錯題本', icon: FileWarning },
  { id: 'banks', label: '題庫管理', shortLabel: '題庫管理', icon: Database },
];

const FONT_LABELS: Record<FontSizeMode, string> = {
  sm: '小',
  md: '中',
  lg: '大',
};

const THEME_LABELS: Record<ThemeMode, string> = {
  system: '跟隨系統',
  light: '暖紙淺色',
  dark: '柔板深色',
};

export function NavigationShell({
  activeTab,
  onSelectTab,
  wrongCount,
  theme,
  resolvedDark,
  onCycleTheme,
  fontSize,
  onSetFontSize,
  onOpenSettings,
  children,
}: NavigationShellProps) {
  const cycleFontSize = () => {
    const next: FontSizeMode = fontSize === 'sm' ? 'md' : fontSize === 'md' ? 'lg' : 'sm';
    onSetFontSize(next);
  };

  const ThemeIcon = theme === 'system' ? Monitor : resolvedDark ? Moon : Sun;
  const activeItem = NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="h-[100dvh] w-full flex flex-col lg:flex-row overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop & Tablet Landscape (>= 1024px): Fixed 72px Left Icon Rail */}
      <aside
        aria-label="主導覽列"
        className="hidden lg:flex lg:flex-col lg:w-[72px] shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-card)] py-3 items-center justify-between select-none"
      >
        <div className="flex flex-col items-center gap-3 w-full">
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="w-11 h-11 rounded-xl bg-[var(--accent)] text-white font-bold text-base flex items-center justify-center tracking-tight transition-opacity hover:opacity-90"
            title="中醫國考刷題複習"
          >
            中醫
          </button>

          <nav className="flex flex-col items-center gap-1.5 w-full px-1.5 mt-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative w-full min-h-[54px] rounded-xl flex flex-col items-center justify-center gap-1 transition-colors ${
                    isActive
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]'
                  }`}
                  aria-current={isActive ? 'page' : undefined}
                  title={item.label}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[11px] leading-none whitespace-nowrap">{item.shortLabel}</span>
                  {item.id === 'wrong' && wrongCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--status-wrong)] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                      {wrongCount > 99 ? '99+' : wrongCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Appearance Controls on Left Rail */}
        <div className="flex flex-col items-center gap-1.5 w-full px-1.5">
          <button
            type="button"
            onClick={cycleFontSize}
            className="w-full min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-1 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] transition-colors"
            title={`字體大小：${FONT_LABELS[fontSize]}（點擊切換）`}
            aria-label={`字體大小：${FONT_LABELS[fontSize]}`}
          >
            <Type className="w-4 h-4" />
            <span className="text-[11px] leading-none whitespace-nowrap">字 {FONT_LABELS[fontSize]}</span>
          </button>

          <button
            type="button"
            onClick={onCycleTheme}
            className="w-full min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-1 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] transition-colors"
            title={`主題模式：${THEME_LABELS[theme]}（點擊切換）`}
            aria-label={`切換主題模式，目前為${THEME_LABELS[theme]}`}
          >
            <ThemeIcon className="w-4 h-4" />
            <span className="text-[11px] leading-none whitespace-nowrap">
              {theme === 'system' ? '系統' : theme === 'light' ? '淺色' : '深色'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-1 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] transition-colors"
            title="刷題設定與離線安裝"
            aria-label="開啟刷題設定與離線安裝"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span className="text-[11px] leading-none whitespace-nowrap">設定</span>
          </button>
        </div>
      </aside>

      {/* Tablet Portrait (768px - 1023px): Compact Top Bar */}
      <header className="hidden md:flex lg:hidden h-14 shrink-0 items-center justify-between gap-4 px-5 border-b border-[var(--border-subtle)] bg-[var(--bg-card)]">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="text-base font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0"
        >
          中醫國考刷題
        </button>

        <nav aria-label="平板導覽列" className="flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`min-h-[40px] px-3.5 rounded-lg text-sm transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-muted)]'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                <span>{item.shortLabel}</span>
                {item.id === 'wrong' && wrongCount > 0 && (
                  <span className="text-xs font-semibold text-[var(--status-wrong)] tabular-nums">
                    {wrongCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <div
            className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
            role="group"
            aria-label="字體大小"
          >
            {(['sm', 'md', 'lg'] as FontSizeMode[]).map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => onSetFontSize(size)}
                className={`min-h-[32px] min-w-[32px] px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  fontSize === size
                    ? 'bg-[var(--bg-card)] text-[var(--accent)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {FONT_LABELS[size]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onCycleTheme}
            className="min-h-[38px] px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] text-xs font-medium flex items-center gap-1.5 hover:bg-[var(--bg-muted)] transition-colors whitespace-nowrap shrink-0"
            title={`主題模式：${THEME_LABELS[theme]}`}
          >
            <ThemeIcon className="w-4 h-4 text-[var(--accent)]" />
            <span>{theme === 'system' ? '系統' : theme === 'light' ? '淺色' : '深色'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[38px] min-w-[38px] px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-[var(--bg-muted)] transition-colors whitespace-nowrap shrink-0"
            title="刷題設定與離線安裝"
            aria-label="開啟刷題設定"
          >
            <SlidersHorizontal className="w-4 h-4 text-[var(--text-secondary)]" />
            <span>設定</span>
          </button>
        </div>
      </header>

      {/* Mobile Portrait (< 768px): Minimal Compact Top Bar */}
      <header className="flex md:hidden h-12 shrink-0 items-center justify-between gap-2 px-4 border-b border-[var(--border-subtle)] bg-[var(--bg-card)]">
        <span className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)] truncate">
          {activeTab === 'home' ? '中醫國考刷題' : activeItem.label}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={cycleFontSize}
            className="min-h-[36px] px-2.5 rounded-lg bg-[var(--bg-muted)] text-[var(--text-primary)] text-xs font-medium flex items-center gap-1 whitespace-nowrap"
            aria-label={`字體大小：${FONT_LABELS[fontSize]}，點擊切換`}
          >
            <Type className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
            <span>{FONT_LABELS[fontSize]}</span>
          </button>

          <button
            type="button"
            onClick={onCycleTheme}
            className="min-h-[36px] min-w-[36px] px-2 rounded-lg bg-[var(--bg-muted)] text-[var(--text-primary)] text-xs font-medium flex items-center justify-center gap-1 whitespace-nowrap"
            aria-label={`主題模式：${THEME_LABELS[theme]}，點擊切換`}
            title={THEME_LABELS[theme]}
          >
            <ThemeIcon className="w-4 h-4 text-[var(--accent)]" />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[36px] min-w-[36px] px-2 rounded-lg bg-[var(--bg-muted)] text-[var(--text-primary)] flex items-center justify-center whitespace-nowrap"
            aria-label="開啟刷題設定與離線安裝"
            title="刷題設定"
          >
            <SlidersHorizontal className="w-4 h-4 text-[var(--text-secondary)]" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">
        {children}
      </main>

      {/* Mobile Portrait (< 768px): Fixed Bottom Tab Bar with Safe Area Inset */}
      <nav
        aria-label="行動端主導覽列"
        className="md:hidden shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-4 h-[54px]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  isActive
                    ? 'text-[var(--accent)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                <Icon className="w-[20px] h-[20px]" />
                <span className="text-[11px] leading-tight whitespace-nowrap">{item.shortLabel}</span>
                {item.id === 'wrong' && wrongCount > 0 && (
                  <span className="absolute top-1 right-1/2 translate-x-4 min-w-[16px] h-4 px-1 rounded-full bg-[var(--status-wrong)] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {wrongCount > 99 ? '99+' : wrongCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
