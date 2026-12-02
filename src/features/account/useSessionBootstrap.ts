import { useEffect } from 'react';
import { BackendError } from '@/application';
import { useContainer } from '@/di';
import { useSessionStore } from '@/state';

/**
 * Asks the backend who is signed in, once at startup. Without a backend (static hosting,
 * API down) account features are hidden and the app stays fully usable anonymously.
 */
export function useSessionBootstrap(): void {
  const { account } = useContainer();
  const { signedIn, signedOut, backendUnavailable } = useSessionStore((s) => s.actions);

  useEffect(() => {
    const controller = new AbortController();
    account
      .currentUser({ signal: controller.signal })
      .then((user) => {
        if (user) signedIn(user);
        else signedOut();
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof BackendError && error.code === 'rate-limited') signedOut();
        else backendUnavailable();
      });
    return () => {
      controller.abort();
    };
  }, [account, signedIn, signedOut, backendUnavailable]);
}
