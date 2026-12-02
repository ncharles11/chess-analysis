import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createContainer, ContainerProvider } from '@/di';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { App } from './App';
import '@/styles/index.css';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root element missing from index.html');

// Composition root: built once, outside React, so StrictMode double-mounts never spawn two engines.
const container = createContainer();
window.addEventListener('pagehide', () => {
  container.dispose();
});

createRoot(rootEl).render(
  <StrictMode>
    <ErrorBoundary>
      <ContainerProvider container={container}>
        <App />
      </ContainerProvider>
    </ErrorBoundary>
  </StrictMode>,
);
