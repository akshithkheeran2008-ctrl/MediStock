import React, { useState, useEffect } from 'react';
import {
  Search,
  Bell,
  ShieldCheck,
  ChevronDown,
  AlertTriangle,
  Clock,
  WifiOff
} from 'lucide-react';
import { useUi, useSupply, NAV_ITEMS } from '../context/AppContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

function LiveClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="hidden items-center gap-2 font-mono text-[11px] text-slate-300 md:flex">
      <Clock className="h-3.5 w-3.5 text-cyan-300" />
      <span className="tabular-nums">
        {now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} ·{' '}
        {now.toLocaleTimeString('en-IN', { hour12: false })}
      </span>
    </div>
  );
}

function NotificationDropdown({ onNavigate }) {
  const [isOpen, setIsOpen] = useState(false);
  const { stockouts } = useSupply();
  const criticals = stockouts.filter((r) => r.band === 'CRITICAL').slice(0, 5);
  const criticalCount = stockouts.filter((r) => r.band === 'CRITICAL').length;

  const handleSelect = (targetPage) => {
    onNavigate(targetPage);
    setIsOpen(false);
  };

  return (
    <div
      className="relative"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setIsOpen(false);
      }}
    >
      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-haspopup="true"
        aria-label={
          criticalCount > 0
            ? `Critical stockout alerts: ${criticalCount}`
            : 'Critical stockout alerts'
        }
        className="relative grid h-11 w-11 cursor-pointer place-items-center rounded-full border border-cyan-400/10 bg-[#070b20] text-slate-300 transition hover:bg-[#070b20]/80 hover:text-white"
      >
        <Bell className="h-4 w-4" />
        {criticalCount > 0 && (
          <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-rose-500 text-[9px] font-bold text-white">
            {criticalCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-cyan-400/10 bg-[#070b20] shadow-2xl">
          <div className="flex items-center justify-between border-b border-cyan-400/10 px-4 py-2.5">
            <span className="label">Critical Stockouts</span>
            <span className="font-mono text-[10px] text-slate-400">{criticalCount} live</span>
          </div>
          <div className="max-h-[320px] overflow-y-auto">
            {criticals.length === 0 && (
              <div className="px-4 py-6 text-center text-xs text-slate-400">
                No critical stockouts right now.
              </div>
            )}
            {criticals.map((row) => (
              <button
                key={`${row.facilityId}-${row.medicineId}`}
                onClick={() => handleSelect('stockouts')}
                className="flex w-full cursor-pointer items-start gap-3 border-b border-cyan-400/5 px-4 py-3 text-left transition hover:bg-cyan-400/5"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white">
                    {row.medicineName} — {row.facilityName}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {row.days.toFixed(1)} days left · {row.stock} units left
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function HeaderTitle() {
  const { page } = useUi();
  const activeItem = NAV_ITEMS.find((item) => item.id === page);
  const title = activeItem ? activeItem.label : 'Command Center';

  // Not an <h1>: each page already has exactly one <h1> in its
  // SectionHeader. This is a repeated navigation label, not a heading.
  return (
    <div className="hidden font-display text-lg font-bold tracking-wide text-white sm:block">
      {title}
    </div>
  );
}

export default function Header() {
  const { setPage, setCommandPaletteOpen, auditLogs } = useUi();
  const { stockouts } = useSupply();
  const online = useOnlineStatus();
  const criticalCount = stockouts.filter((r) => r.band === 'CRITICAL').length;

  return (
    <header className="sticky top-0 z-40 flex h-[calc(4rem+env(safe-area-inset-top))] items-center justify-between gap-3 border-b border-violet-400/15 bg-[#05081a]/75 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-xl md:px-6">
      <div className="flex items-center gap-3">
        <img src="./medistock.svg" alt="MediStock" className="h-7 w-7 sm:hidden" />
        <HeaderTitle />

        <button
          onClick={() => setCommandPaletteOpen(true)}
          aria-label="Search"
          className="glass-input grid h-11 w-11 cursor-pointer place-items-center rounded-lg text-slate-300 transition hover:text-slate-200 lg:hidden"
        >
          <Search className="h-5 w-5" />
        </button>

        <button
          onClick={() => setCommandPaletteOpen(true)}
          className="glass-input hidden cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-400 transition hover:text-slate-200 lg:flex"
        >
          <Search className="h-4 w-4" />
          <span className="w-48 text-left">Search medicines, facilities, transfers...</span>
          <kbd className="rounded border border-cyan-400/20 bg-[#05081a] px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
            CTRL+K
          </kbd>
        </button>
      </div>

      <div className="flex items-center gap-2 md:gap-3">
        {!online && (
          <div className="flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5">
            <WifiOff className="h-3.5 w-3.5 text-amber-300" />
            <span className="font-mono text-[11px] font-bold tracking-wider text-amber-300">
              OFFLINE — SAVED DATA
            </span>
          </div>
        )}

        <div className="flex items-center gap-2 rounded-full border border-rose-500/20 bg-rose-500/5 px-3 py-1.5 shadow-glow-red">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75"></span>
            <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500"></span>
          </span>
          <span className="font-mono text-[11px] font-bold tracking-wider text-rose-300">
            {criticalCount} CRITICAL
          </span>
        </div>

        <div className="hidden items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-500/5 px-3 py-1.5 shadow-glow-green lg:flex">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          <span className="font-mono text-[11px] font-bold tracking-wider text-emerald-300">
            LEDGER VERIFIED · {auditLogs.length} ENTRIES
          </span>
        </div>

        <LiveClock />
        <NotificationDropdown onNavigate={setPage} />

        <div className="glass-input flex items-center gap-2 rounded-lg py-1.5 pl-1.5 pr-2">
          <div className="grid h-7 w-7 place-items-center rounded-md bg-gradient-to-br from-blue-500 via-cyan-400 to-violet-500 font-display text-[11px] font-bold text-white shadow-glow">
            DP
          </div>
          <div className="hidden leading-none md:block">
            <div className="text-xs font-bold text-white">District Pharmacist</div>
            <div className="mt-0.5 text-[10px] text-slate-400">Authorised · 6 Facilities</div>
          </div>
          <ChevronDown className="hidden h-3.5 w-3.5 text-slate-500 md:block" />
        </div>
      </div>
    </header>
  );
}
