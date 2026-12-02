import { useState, type SyntheticEvent } from 'react';
import { BackendError } from '@/application';
import { useContainer } from '@/di';
import { useSessionStore, useUiStore, type AuthDialogMode } from '@/state';
import { Modal } from '@/shared/ui/Modal';

/** Matches the server's rule (server/src/http/schemas.ts). */
const PASSWORD_MIN_LENGTH = 10;

const MESSAGES: Partial<Record<BackendError['code'], string>> = {
  'invalid-credentials': 'Wrong e-mail or password.',
  'email-taken': 'An account with this e-mail already exists. Sign in instead?',
  'rate-limited': 'Too many attempts. Wait a minute and try again.',
  validation: 'Check the e-mail address and the password length.',
  unavailable: 'Accounts are not available on this deployment.',
  network: 'Could not reach the server. Check your connection.',
};

const messageOf = (error: unknown): string =>
  error instanceof BackendError
    ? (MESSAGES[error.code] ?? error.message)
    : 'Something went wrong. Please try again.';

/** Sign-in / sign-up dialog (Liquid Glass modal). */
export function AuthDialog() {
  const mode = useUiStore((s) => s.authDialog);
  const { closeAuthDialog, openAuthDialog } = useUiStore((s) => s.actions);
  return (
    <Modal
      open={mode !== null}
      onClose={closeAuthDialog}
      title={mode === 'signup' ? 'Create an account' : 'Sign in'}
    >
      {mode && (
        <AuthForm key={mode} mode={mode} onSwitch={openAuthDialog} onDone={closeAuthDialog} />
      )}
    </Modal>
  );
}

function AuthForm({
  mode,
  onSwitch,
  onDone,
}: {
  mode: AuthDialogMode;
  onSwitch: (mode: AuthDialogMode) => void;
  onDone: () => void;
}) {
  const { account } = useContainer();
  const { signedIn } = useSessionStore((s) => s.actions);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signup = mode === 'signup';

  const submit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const name = displayName.trim();
      const user = signup
        ? await account.signUp({ email, password, ...(name ? { displayName: name } : {}) })
        : await account.logIn({ email, password });
      signedIn(user);
      onDone();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setPending(false);
    }
  };

  const field = 'rounded-md border border-white/10 bg-black/30 px-3 py-2 text-ink-100';
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => void submit(e)}>
      <label className="flex flex-col gap-1 text-sm text-ink-300">
        E-mail
        <input
          type="email"
          required
          autoComplete="email"
          maxLength={254}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
          }}
          className={field}
        />
      </label>
      {signup && (
        <label className="flex flex-col gap-1 text-sm text-ink-300">
          Display name <span className="text-xs text-ink-400">(optional)</span>
          <input
            type="text"
            autoComplete="nickname"
            maxLength={50}
            value={displayName}
            onChange={(e) => {
              setDisplayName(e.target.value);
            }}
            className={field}
          />
        </label>
      )}
      <label className="flex flex-col gap-1 text-sm text-ink-300">
        Password
        <input
          type="password"
          required
          autoComplete={signup ? 'new-password' : 'current-password'}
          minLength={signup ? PASSWORD_MIN_LENGTH : 1}
          maxLength={128}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
          }}
          className={field}
        />
        {signup && (
          <span className="text-xs text-ink-400">At least {PASSWORD_MIN_LENGTH} characters.</span>
        )}
      </label>
      {error && (
        <p role="alert" className="text-sm text-classification-blunder">
          {error}
        </p>
      )}
      <button type="submit" className="btn-primary" disabled={pending}>
        {pending ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}
      </button>
      <p className="text-center text-sm text-ink-400">
        {signup ? 'Already have an account?' : 'No account yet?'}{' '}
        <button
          type="button"
          className="text-ink-200 underline underline-offset-2"
          onClick={() => {
            onSwitch(signup ? 'login' : 'signup');
          }}
        >
          {signup ? 'Sign in' : 'Create one'}
        </button>
      </p>
      <p className="text-xs text-ink-400">
        Accounts only store your saved analyses. Analysis itself always runs in your browser and
        works without an account.
      </p>
    </form>
  );
}
