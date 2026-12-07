import React, { useState } from 'react';
import {
  LayoutDashboard,
  TrendingDown,
  Hourglass,
  ArrowLeftRight,
  ShoppingCart,
  MoreHorizontal
} from 'lucide-react';
import { useUi, useSupply } from '../context/AppContext';
import MoreSheet from './MoreSheet.jsx';

/**
 * Mobile bottom tab bar (visible below the md breakpoint only).
 * The desktop Sidebar stays untouched. Five primary tabs + a More button
 * that opens the bottom sheet (Decisions, Audit Trail, Install, How this
 * solves the problem). Live badges reuse the Sidebar's counts.
 */
const TABS = [
  { id: 'dashboard', label: 'Home', icon: LayoutDashboard, badge: null },
  { id: 'stockouts', label: 'Stockouts', icon: TrendingDown, badge: 'critical' },
  { id: 'expiry', label: 'Expiry', icon: Hourglass, badge: 'expiring' },
  { id: 'redistribution', label: 'Transfers', icon: ArrowLeftRight, badge: 'pending' },
  { id: 'procurement', label: 'Orders', icon: ShoppingCart, badge: null }
];

export default function BottomTabBar() {
  const { page, setPage } = useUi();
  const { stockouts, proposals, expiry } = useSupply();
  const [moreOpen, setMoreOpen] = useState(false);

  const badges = {
    critical: stockouts.filter((r) => r.band === 'CRITICAL').length,
    expiring: expiry.length,
    pending: proposals.filter((p) => p.status === 'PENDING').length
  };

  return (
    <>
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-[80] border-t border-violet-400/15 bg-[#070b20]/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
      >
        <div className="grid grid-cols-6">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = page === tab.id;
            const badgeCount = tab.badge ? badges[tab.badge] : 0;
            return (
              <button
                key={tab.id}
                onClick={() => setPage(tab.id)}
                aria-label={tab.label}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex min-h-[60px] cursor-pointer flex-col items-center justify-center gap-1 px-1 py-2 ${
                  isActive ? 'text-cyan-300' : 'text-slate-400'
                }`}
              >
                {isActive && (
                  <span className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-gradient-to-r from-blue-500 via-cyan-400 to-violet-500 shadow-glow" />
                )}
                <span className="relative">
                  <Icon
                    className={`h-5 w-5 ${isActive ? 'drop-shadow-[0_0_6px_rgba(34,211,238,0.9)]' : ''}`}
                  />
                  {badgeCount > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                      {badgeCount}
                    </span>
                  )}
                </span>
                <span className="font-mono text-[10px] font-bold leading-none">{tab.label}</span>
              </button>
            );
          })}
          <button
            onClick={() => setMoreOpen(true)}
            aria-label="More options"
            className={`relative flex min-h-[60px] cursor-pointer flex-col items-center justify-center gap-1 px-1 py-2 ${
              page === 'decisions' || page === 'audit' || page === 'how' || page === 'compare'
                ? 'text-cyan-300'
                : 'text-slate-400'
            }`}
          >
            <MoreHorizontal className="h-5 w-5" />
            <span className="font-mono text-[10px] font-bold leading-none">More</span>
          </button>
        </div>
      </nav>
      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} />
    </>
  );
}
