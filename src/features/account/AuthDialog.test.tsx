import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BackendError, type AccountApi } from '@/application';
import { ContainerProvider, type AppContainer } from '@/di';
import { useSessionStore, useUiStore } from '@/state';
import { AuthDialog } from './AuthDialog';

const ADA = { id: 'u1', email: 'ada@example.com', displayName: 'Ada' };

function renderDialog(account: Partial<AccountApi>, mode: 'login' | 'signup') {
  const container = { account } as unknown as AppContainer;
  useUiStore.getState().actions.openAuthDialog(mode);
  render(
    <ContainerProvider container={container}>
      <AuthDialog />
    </ContainerProvider>,
  );
}

const fill = (label: RegExp, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};

describe('<AuthDialog>', () => {
  afterEach(() => {
    cleanup();
    useUiStore.getState().actions.closeAuthDialog();
    useSessionStore.getState().actions.signedOut();
  });

  it('signs up, stores the user in the session and closes', async () => {
    const signUp = vi.fn(() => Promise.resolve(ADA));
    renderDialog({ signUp }, 'signup');
    fill(/E-mail/, 'ada@example.com');
    fill(/Display name/, '  Ada ');
    fill(/Password/, 'a long enough passphrase');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => {
      expect(useSessionStore.getState().status).toBe('signed-in');
    });
    expect(signUp).toHaveBeenCalledWith({
      email: 'ada@example.com',
      password: 'a long enough passphrase',
      displayName: 'Ada',
    });
    expect(useUiStore.getState().authDialog).toBeNull();
  });

  it('explains a failed sign-in without leaking which part was wrong', async () => {
    const logIn = vi.fn(() =>
      Promise.reject(new BackendError('invalid-credentials', 'Invalid e-mail or password', 401)),
    );
    renderDialog({ logIn }, 'login');
    fill(/E-mail/, 'ada@example.com');
    fill(/Password/, 'wrong');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Wrong e-mail or password.',
    );
    expect(useSessionStore.getState().status).toBe('anonymous');
  });

  it('switches between sign-in and sign-up', () => {
    renderDialog({}, 'login');
    fireEvent.click(screen.getByRole('button', { name: 'Create one' }));
    expect(useUiStore.getState().authDialog).toBe('signup');
  });
});
