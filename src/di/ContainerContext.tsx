import type { ReactNode } from 'react';
import type { AppContainer } from './container';
import { ContainerContext } from './context';

export function ContainerProvider({
  container,
  children,
}: {
  container: AppContainer;
  children: ReactNode;
}) {
  return <ContainerContext.Provider value={container}>{children}</ContainerContext.Provider>;
}
