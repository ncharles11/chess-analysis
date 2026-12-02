import { useContext } from 'react';
import type { AppContainer } from './container';
import { ContainerContext } from './context';

export function useContainer(): AppContainer {
  const c = useContext(ContainerContext);
  if (!c) throw new Error('useContainer() must be used inside <ContainerProvider>');
  return c;
}
