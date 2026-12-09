import React from 'react';
import {
  LayoutDashboard,
  TrendingDown,
  Hourglass,
  ArrowLeftRight,
  GitCompareArrows,
  ShoppingCart,
  BrainCircuit,
  ShieldCheck,
  ChevronsLeft,
  ChevronsRight,
  Cross,
  Pill,
  Calendar,
  Box
} from 'lucide-react';
import { useUi, useSupply, NAV_ITEMS } from '../context/AppContext';
import { SIM_DATE_LABEL } from '../services';

const ICON_MAP = {
  LayoutDashboard: LayoutDashboard,
  TrendingDown: TrendingDown,
  Hourglass: Hourglass,
  ArrowLeftRight: ArrowLeftRight,
  GitCompareArrows: GitCompareArrows,
  ShoppingCart: ShoppingCart,
  BrainCircuit: BrainCircuit,
  ShieldCheck: ShieldCheck
};

/** @param {{ isCollapsed: boolean }} props */
function SidebarBrand({ isCollapsed }) {
  const handleNavigate = () => {
    window.location.hash = '#/dashboard';
  };
  return (
    <button
      onClick={handleNavigate}
      className="flex items-center gap-3 px-4 py-5 w-full text-left cursor-pointer"
    >
      <img
        src="./medistock.svg"
        alt="MediStock"
        className={`logo-glow-sm h-8 w-8 shrink-0 ${isCollapsed ? 'mx-auto' : ''}`}
      />
      {!isCollapsed && (
        <div className="flex flex-col items-start leading-none gap-1">
          <span className="text-gradient font-display text-lg font-bold tracking-[0.2em]">
            MEDISTOCK
          </span>
          <span className="text-[10px] text-cyan-300/70 font-mono">
            Medicine Supply Intelligence
          </span>
        </div>
      )}
    </button>
  );
}
/** @param {{ item: { id: string, label: string, icon: string }, isCollapsed: boolean, isActive: boolean, badgeCount?: number }} props */
function SidebarNavItem({ item, isCollapsed, isActive, badgeCount = 0 }) {
  const { setPage } = useUi();
  const Icon = ICON_MAP[item.icon] || Box;

  return (
    <button
      onClick={() => setPage(item.id)}
      aria-label={item.label}
      aria-current={isActive ? 'page' : undefined}
      className={`group relative flex items-center gap-3 w-full cursor-pointer rounded-lg px-3 py-2.5 font-display font-bold text-sm transition-all hover:bg-cyan-400/5 hover:text-white ${
        isActive ? 'nav-active' : 'text-slate-300'
      }`}
    >
      <Icon
        className={`h-4 w-4 shrink-0 transition group-hover:text-cyan-300 ${
          isActive ? 'text-cyan-300 drop-shadow-[0_0_6px_rgba(34,211,238,0.9)]' : 'text-slate-500'
        }`}
      />
      {!isCollapsed && (
        <>
          <span className="flex-1 text-left">{item.label}</span>
          {badgeCount > 0 && (
            <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-bold text-white shadow-glow-red">
              {badgeCount}
            </span>
          )}
        </>
      )}
    </button>
  );
}
/** @param {any} supply */
function badgeCountsFor({ stockouts, proposals, expiry }) {
  return {
    stockouts: stockouts.filter((/** @type {any} */ r) => r.band === 'CRITICAL').length,
    expiry: expiry.length,
    redistribution: proposals.filter((/** @type {any} */ p) => p.status === 'PENDING').length
  };
}

export default function Sidebar() {
  const { page, sidebarCollapsed, setSidebarCollapsed } = useUi();
  const { stockouts, proposals, expiry } = useSupply();

  const badgeCounts = badgeCountsFor({ stockouts, proposals, expiry });

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-[80] hidden shrink-0 flex-col border-r border-violet-400/15 bg-[#070b20]/90 backdrop-blur-xl transition-all duration-300 md:flex ${
        sidebarCollapsed ? 'w-20' : 'w-64'
      }`}
    >
      <SidebarBrand isCollapsed={sidebarCollapsed} />

      <div className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        <div
          className={`px-2 text-[10px] font-mono tracking-[0.2em] text-slate-400 mb-2 ${
            sidebarCollapsed ? 'hidden' : 'block'
          }`}
        >
          SUPPLY MODULES
        </div>

        {NAV_ITEMS.filter((item) => !item.hideFromNav).map((item) => (
          <SidebarNavItem
            key={item.id}
            item={item}
            isCollapsed={sidebarCollapsed}
            isActive={page === item.id}
            badgeCount={badgeCounts[item.id] || 0}
          />
        ))}

        <div
          className={`mt-4 rounded-xl border border-emerald-400/20 bg-gradient-to-br from-emerald-500/10 via-transparent to-violet-500/10 p-3 shadow-glow-green ${
            sidebarCollapsed ? 'hidden' : 'block'
          }`}
        >
          <div className="flex items-center gap-2 font-mono text-[10px] font-bold tracking-widest text-emerald-300">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400"></span>
            </span>
            ENGINE ONLINE
          </div>
          <div className="mt-2 text-[11px] text-slate-400 leading-relaxed">
            <div className="flex items-center gap-1.5">
              <Cross className="h-3 w-3 text-cyan-300" />6 facilities · 15 medicines
            </div>
            <div className="mt-1 flex items-center gap-1.5">
              <Pill className="h-3 w-3 text-cyan-300" />
              81 stock lines · simulated
            </div>
            <div className="mt-1 flex items-center gap-1.5">
              <Calendar className="h-3 w-3 text-cyan-300" />
              Simulated date: {SIM_DATE_LABEL}
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-cyan-400/10 p-3">
        <button
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="flex w-full cursor-pointer items-center justify-center rounded-lg py-2 text-slate-400 transition hover:bg-cyan-400/10 hover:text-white"
        >
          {sidebarCollapsed ? (
            <ChevronsRight className="h-5 w-5" />
          ) : (
            <ChevronsLeft className="h-5 w-5" />
          )}
        </button>
      </div>
    </aside>
  );
}
