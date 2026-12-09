import React, { lazy, Suspense, useState } from 'react';
import { useSupply, useUi } from './context/AppContext';
import BootScreen from './components/BootScreen.jsx';
import Sidebar from './components/Sidebar.jsx';
import Header from './components/Header.jsx';
import LiveTicker from './components/LiveTicker.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import CommandPalette from './components/CommandPalette.jsx';
import ToastContainer from './components/ToastContainer.jsx';
import BottomTabBar from './components/BottomTabBar.jsx';
import Chatbot from './components/Chatbot.jsx';

const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Stockouts = lazy(() => import('./pages/Stockouts.jsx'));
const Expiry = lazy(() => import('./pages/Expiry.jsx'));
const Redistribution = lazy(() => import('./pages/Redistribution.jsx'));
const Compare = lazy(() => import('./pages/Compare.jsx'));
const Procurement = lazy(() => import('./pages/Procurement.jsx'));
const Decisions = lazy(() => import('./pages/Decisions.jsx'));
const AuditTrail = lazy(() => import('./pages/AuditTrail.jsx'));
const HowItWorks = lazy(() => import('./pages/HowItWorks.jsx'));
const Simulation = lazy(() => import('./pages/Simulation.jsx'));
const Network = lazy(() => import('./pages/Network.jsx'));

const PAGES = {
  dashboard: Dashboard,
  stockouts: Stockouts,
  expiry: Expiry,
  redistribution: Redistribution,
  compare: Compare,
  procurement: Procurement,
  decisions: Decisions,
  audit: AuditTrail,
  simulation: Simulation,
  network: Network,
  how: HowItWorks
};

function PageLoader() {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <div className="text-center">
        <div className="mx-auto h-12 w-12 animate-spin rounded-full border-2 border-violet-400/20 border-t-cyan-400 shadow-glow"></div>
        <p className="mt-4 font-mono text-xs uppercase tracking-[0.2em] text-slate-400">
          Loading Supply Module
        </p>
      </div>
    </div>
  );
}

export default function App() {
  const { page, sidebarCollapsed } = useUi();
  const { backendStatus } = useSupply();
  const [showBoot, setShowBoot] = useState(() => {
    try {
      return !sessionStorage.getItem('medistock-boot');
    } catch {
      return true;
    }
  });

  const handleBootDone = () => {
    try {
      sessionStorage.setItem('medistock-boot', '1');
    } catch {
      /* sessionStorage unavailable — boot screen simply shows again next visit */
    }
    setShowBoot(false);
  };

  if (showBoot) {
    return <BootScreen onDone={handleBootDone} />;
  }

  const ActivePage = PAGES[page] || Dashboard;

  return (
    <div className="app-bg min-h-screen text-slate-100">
      <a
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-cyan-400 focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-black"
      >
        Skip to main content
      </a>

      <Sidebar />

      <div className={sidebarCollapsed ? 'md:pl-20' : 'md:pl-64'}>
        <Header />
        <LiveTicker />

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-7xl px-4 pb-24 pt-6 outline-none md:px-6 md:pb-6"
        >
          <ErrorBoundary>
            <Suspense fallback={<PageLoader />}>
              <ActivePage />
            </Suspense>
          </ErrorBoundary>

          <footer className="mt-10 border-t border-cyan-400/10 pt-4 text-center font-mono text-[10px] text-slate-400">
            MediStock · Demo — simulated data only. No real patients, stock, or orders. Predictions
            are computed by a deterministic rules engine from simulated inventory records.
            {backendStatus !== 'demo' && ` Backend: ${backendStatus}.`}
          </footer>
        </main>
      </div>

      {/* Mobile bottom tab bar (hidden on desktop, where the Sidebar rules) */}
      <BottomTabBar />

      <CommandPalette />
      <ToastContainer />
      <Chatbot />
    </div>
  );
}
