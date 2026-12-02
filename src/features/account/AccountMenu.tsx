import { useContainer } from '@/di';
import { useSessionStore, useUiStore } from '@/state';

/** Header controls: sign in / history / sign out. Hidden when there is no backend. */
export function AccountMenu() {
  const { account } = useContainer();
  const status = useSessionStore((s) => s.status);
  const user = useSessionStore((s) => s.user);
  const { signedOut } = useSessionStore((s) => s.actions);
  const page = useUiStore((s) => s.page);
  const { openAuthDialog, showPage } = useUiStore((s) => s.actions);

  if (status === 'checking' || status === 'unavailable') return null;
  if (status === 'anonymous' || !user) {
    return (
      <button
        type="button"
        className="btn-ghost"
        onClick={() => {
          openAuthDialog('login');
        }}
      >
        Sign in
      </button>
    );
  }
  const logOut = async () => {
    try {
      await account.logOut();
    } finally {
      // Even if the request failed, forget the user locally; the cookie expires on its own.
      signedOut();
      showPage('analysis');
    }
  };
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        className="btn-ghost"
        aria-pressed={page === 'history'}
        onClick={() => {
          showPage(page === 'history' ? 'analysis' : 'history');
        }}
      >
        {page === 'history' ? 'Back to analysis' : 'History'}
      </button>
      <span
        className="hidden max-w-[12rem] truncate text-xs text-ink-400 sm:inline"
        title={user.email}
      >
        {user.displayName ?? user.email}
      </span>
      <button type="button" className="btn-ghost" onClick={() => void logOut()}>
        Sign out
      </button>
    </div>
  );
}
