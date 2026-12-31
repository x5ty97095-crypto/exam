import { useCallback, useEffect, useRef, useState } from 'react';
import { BankManagerView } from './components/BankManagerView';
import { HomeView, StartQuizConfig } from './components/HomeView';
import { ImageLightbox } from './components/ImageLightbox';
import { NavigationShell } from './components/NavigationShell';
import { OfflineIndicator } from './components/OfflineIndicator';
import { QuizView } from './components/QuizView';
import { SettingsModal } from './components/SettingsModal';
import { WrongBookView } from './components/WrongBookView';
import { useAppStore } from './store/useAppStore';
import { QuizSession, TabId } from './types/exam';

export default function App() {
  const store = useAppStore();
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [quizSession, setQuizSession] = useState<QuizSession | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [lightboxState, setLightboxState] = useState<{
    images: string[];
    index: number;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleStartQuiz = useCallback((config: StartQuizConfig) => {
    if (config.questionIds.length === 0) return;
    const timeLimit = config.timeLimitSec ?? config.questionIds.length * 60;
    setQuizSession({
      id: `session-${Date.now()}`,
      title: config.title,
      mode: config.mode,
      questionIds: config.questionIds,
      currentIndex: 0,
      sessionAnswers: {},
      pendingAnswers: {},
      sessionMultiAnswers: {},
      revealedIds: {},
      sessionRatings: {},
      streakPromptHandled: {},
      startedAt: Date.now(),
      timeLimitSec: timeLimit,
      remainingSec: timeLimit,
      isSubmitted: false,
      reviewFilter: 'all',
    });
    setActiveTab('quiz');
  }, []);

  const handleOpenLightbox = useCallback((images: string[], index: number) => {
    setLightboxState({ images, index });
  }, []);

  return (
    <>
      <NavigationShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        wrongCount={store.dashboardStats.wrongMarked}
        theme={store.settings.theme}
        resolvedDark={store.resolvedDark}
        onCycleTheme={store.cycleTheme}
        onSetTheme={store.setTheme}
        fontSize={store.settings.fontSize}
        onSetFontSize={store.setFontSize}
        onOpenSettings={() => setIsSettingsOpen(true)}
      >
        {activeTab === 'home' && (
          <HomeView
            allQuestions={store.allQuestions}
            customDecks={store.customDecks}
            availableExamCodes={store.availableExamCodes}
            examSessionLabels={store.examSessionLabels}
            dashboardStats={store.dashboardStats}
            dueQuestions={store.dueQuestions}
            reviewRecords={store.reviewRecords}
            examHistory={store.examHistory}
            isUsingFallback={store.isUsingFallback}
            isLoadingStore={store.isLoadingStore}
            hasActiveSession={Boolean(quizSession && quizSession.questionIds.length > 0)}
            activeSessionTitle={quizSession?.title}
            onResumeSession={() => setActiveTab('quiz')}
            onStartQuiz={handleStartQuiz}
            onOpenWrongBook={() => setActiveTab('wrong')}
            onOpenBankManager={() => setActiveTab('banks')}
          />
        )}

        {activeTab === 'quiz' && (
          <QuizView
            session={quizSession}
            questionMap={store.questionMap}
            allQuestions={store.allQuestions}
            dueQuestions={store.dueQuestions}
            reviewRecords={store.reviewRecords}
            isLightboxOpen={Boolean(lightboxState) || isSettingsOpen}
            confirmBeforeSubmit={store.settings.confirmBeforeSubmit}
            swipeNavigation={store.settings.swipeNavigation}
            onUpdateSession={setQuizSession}
            onStartQuiz={handleStartQuiz}
            onRecordAnswer={store.recordAnswer}
            onRecordMultiAnswer={store.recordMultiAnswer}
            onRecordShortReveal={store.recordShortReveal}
            onRateSM2={store.rateSM2}
            onRecordBatchAnswers={store.recordBatchAnswers}
            onAddExamHistory={store.addExamHistory}
            onToggleWrongMark={store.toggleWrongMark}
            onSetWrongMark={store.setWrongMark}
            onSaveUserNote={store.saveUserNote}
            onOpenLightbox={handleOpenLightbox}
            onNotify={notify}
          />
        )}

        {activeTab === 'wrong' && (
          <WrongBookView
            allQuestions={store.allQuestions}
            availableExamCodes={store.availableExamCodes}
            examSessionLabels={store.examSessionLabels}
            reviewRecords={store.reviewRecords}
            onToggleWrongMark={store.toggleWrongMark}
            onSaveUserNote={store.saveUserNote}
            onStartQuiz={handleStartQuiz}
            onOpenLightbox={handleOpenLightbox}
            onNotify={notify}
          />
        )}

        {activeTab === 'banks' && (
          <BankManagerView
            decks={store.decks}
            customDecks={store.customDecks}
            builtInQuestions={store.builtInQuestions}
            allQuestions={store.allQuestions}
            availableExamCodes={store.availableExamCodes}
            examSessionLabels={store.examSessionLabels}
            reviewRecords={store.reviewRecords}
            imageBlobsMeta={store.imageBlobsMeta}
            isUsingFallback={store.isUsingFallback}
            idbReady={store.idbReady}
            onStartQuiz={handleStartQuiz}
            onResetProgressForIds={store.resetProgressForIds}
            onCommitImportedDeck={store.commitImportedDeck}
            onDeleteCustomDeck={store.deleteCustomDeck}
            onUploadImageBlobs={store.uploadImageBlobs}
            onDeleteImageBlob={store.deleteImageBlob}
            onCreateBackupPayload={store.createBackupPayload}
            onRestoreBackupPayload={store.restoreBackupPayload}
            onSaveUserNote={store.saveUserNote}
            onOpenLightbox={handleOpenLightbox}
            onNotify={notify}
          />
        )}
      </NavigationShell>

      <SettingsModal
        isOpen={isSettingsOpen}
        settings={store.settings}
        onClose={() => setIsSettingsOpen(false)}
        onSetTheme={store.setTheme}
        onSetFontSize={store.setFontSize}
        onSetConfirmBeforeSubmit={(enabled) => {
          store.setConfirmBeforeSubmit(enabled);
          notify(enabled ? '已開啟作答確認模式（防誤觸）' : '已切換為高速刷題模式（點選立即判題）');
        }}
        onSetSwipeNavigation={(enabled) => {
          store.setSwipeNavigation(enabled);
          notify(enabled ? '已開啟左右滑動切換題目' : '已關閉左右滑動切換題目');
        }}
      />

      <OfflineIndicator />

      {lightboxState && (
        <ImageLightbox
          images={lightboxState.images}
          initialIndex={lightboxState.index}
          isDark={store.resolvedDark}
          onClose={() => setLightboxState(null)}
        />
      )}

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 -translate-x-1/2 bottom-20 md:bottom-8 z-50 px-4 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] text-xs sm:text-sm font-medium shadow-md max-w-[90vw] truncate pointer-events-none"
        >
          {toastMessage}
        </div>
      )}
    </>
  );
}
