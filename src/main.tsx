import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initVersionAutoRefresh } from './systems/version/autoRefreshOnUpdate';
import './styles/cockpit.css';
import './styles/cartoon-theme.css';
import './styles/arcade-hub.css';
import './styles/mic-verifier.css';
import './styles/phone-mic.css';

initVersionAutoRefresh();

// Prevent browser-level pinch zoom / double-tap gesture interference in in-car Chromium WebViews
if (typeof window !== 'undefined') {
  window.addEventListener(
    'gesturestart',
    (event) => {
      event.preventDefault();
    },
    { passive: false },
  );
}

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Missing #root mount element');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
