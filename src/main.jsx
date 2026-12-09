import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { AppProvider } from './context/AppContext.jsx';
import './index.css';

// PWA service worker (vite-plugin-pwa generateSW, autoUpdate): precached
// app shell works offline. Registered natively to avoid shipping the
// workbox-window helper chunk (~2.2 KB gzip) for one call.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Missing #root element: cannot mount MediStock.');
}

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </React.StrictMode>
);
