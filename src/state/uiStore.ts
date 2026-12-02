import { create } from 'zustand';

/** Top-level screens. No router: the app has two screens and no deep links to keep. */
export type Page = 'analysis' | 'history';
export type AuthDialogMode = 'login' | 'signup';

export interface UiState {
  readonly page: Page;
  /** Open sign-in / sign-up dialog, null when closed. */
  readonly authDialog: AuthDialogMode | null;
  readonly llmSettingsOpen: boolean;
  readonly actions: {
    showPage: (page: Page) => void;
    openAuthDialog: (mode: AuthDialogMode) => void;
    closeAuthDialog: () => void;
    setLlmSettingsOpen: (open: boolean) => void;
  };
}

export const useUiStore = create<UiState>()((set) => ({
  page: 'analysis',
  authDialog: null,
  llmSettingsOpen: false,
  actions: {
    showPage: (page) => set({ page }),
    openAuthDialog: (authDialog) => set({ authDialog }),
    closeAuthDialog: () => set({ authDialog: null }),
    setLlmSettingsOpen: (llmSettingsOpen) => set({ llmSettingsOpen }),
  },
}));
