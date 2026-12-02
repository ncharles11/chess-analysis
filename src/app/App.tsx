import { AccountMenu } from '@/features/account/AccountMenu';
import { AuthDialog } from '@/features/account/AuthDialog';
import { useSessionBootstrap } from '@/features/account/useSessionBootstrap';
import { AnalysisPage } from '@/features/analysis-page/AnalysisPage';
import { LlmSettingsDialog } from '@/features/explanations/LlmSettingsDialog';
import { useLlmBootstrap } from '@/features/explanations/useLlmBootstrap';
import { HistoryPage } from '@/features/history/HistoryPage';
import { useUiStore } from '@/state';

export function App() {
  useSessionBootstrap();
  useLlmBootstrap();
  const page = useUiStore((s) => s.page);
  return (
    <>
      <header className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 pt-3 lg:px-8">
        <span className="text-sm font-semibold tracking-wide text-ink-200">Chess Analysis</span>
        <AccountMenu />
      </header>
      {page === 'history' ? (
        <main className="p-4 lg:p-8">
          <HistoryPage />
        </main>
      ) : (
        <AnalysisPage />
      )}
      <AuthDialog />
      <LlmSettingsDialog />
    </>
  );
}
