import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AdminApp } from './AdminApp';
import './admin.css';

const rootEl = document.getElementById('admin-root');
if (!rootEl) {
  throw new Error('Missing #admin-root mount element');
}

createRoot(rootEl).render(
  <StrictMode>
    <AdminApp />
  </StrictMode>,
);
