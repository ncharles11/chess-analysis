import { create } from 'zustand';

/** The signed-in user as shown in the UI (no token: the session lives in an httpOnly cookie). */
export interface SessionUser {
  readonly id: string;
  readonly email: string;
  readonly displayName: string | null;
}

/**
 *  - checking:    the startup /me request is in flight;
 *  - anonymous:   backend reachable, nobody signed in;
 *  - signed-in:   a session cookie resolved to `user`;
 *  - unavailable: no backend (static deployment): account features are hidden.
 */
export type SessionStatus = 'checking' | 'anonymous' | 'signed-in' | 'unavailable';

export interface SessionState {
  readonly status: SessionStatus;
  readonly user: SessionUser | null;
  readonly actions: {
    signedIn: (user: SessionUser) => void;
    signedOut: () => void;
    backendUnavailable: () => void;
  };
}

export const useSessionStore = create<SessionState>()((set) => ({
  status: 'checking',
  user: null,
  actions: {
    signedIn: (user) => set({ status: 'signed-in', user }),
    signedOut: () => set({ status: 'anonymous', user: null }),
    backendUnavailable: () => set({ status: 'unavailable', user: null }),
  },
}));
