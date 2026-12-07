import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.jsx';
import { AppProvider } from './context/AppContext.jsx';
import './index.css';

// PWA service worker (vite-plugin-pwa, registerType: 'autoUpdate'):
// precached app shell works offline; updates apply silently on next launch.
registerSW({ immediate: true });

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
