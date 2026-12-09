import React, { useState, useMemo, useRef, useEffect } from 'react';
import PropTypes from 'prop-types';
import {
  Search,
  LayoutDashboard,
  TrendingDown,
  Hourglass,
  ArrowLeftRight,
  ShoppingCart,
  BrainCircuit,
  ShieldCheck,
  Pill,
  CornerDownLeft,
  MousePointer2,
  ShieldAlert,
  Box,
  Cross
} from 'lucide-react';
import { useUi, useSupply, NAV_ITEMS } from '../context/AppContext';
import { validateSearchQuery } from '../security/validators.js';
import { useDialogAccessibility } from '../hooks/useDialogAccessibility.js';

const ICON_MAP = {
  LayoutDashboard: LayoutDashboard,
  TrendingDown: TrendingDown,
  Hourglass: Hourglass,
  ArrowLeftRight: ArrowLeftRight,
  ShoppingCart: ShoppingCart,
  BrainCircuit: BrainCircuit,
  ShieldCheck: ShieldCheck
};

const MODAL_CONTENT_CLASS = `relative w-full max-w-lg rounded-2xl border border-cyan-400/10 bg-[#05081a] shadow-2xl`;

function Modal({ children }) {
  const { commandPaletteOpen, setCommandPaletteOpen } = useUi();
  const dialogRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  useDialogAccessibility(commandPaletteOpen, dialogRef, () => setCommandPaletteOpen(false));

  if (!commandPaletteOpen) return null;

  const handleOverlayClick = () => {
    setCommandPaletteOpen(false);
  };

  const handleContentClick = (e) => {
    e.stopPropagation();
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/70 px-4 pt-[10vh] backdrop-blur-sm"
      onClick={handleOverlayClick}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        tabIndex={-1}
        className={MODAL_CONTENT_CLASS}
        onClick={handleContentClick}
      >
        {children}
        <div className="flex items-center justify-between border-t border-cyan-400/10 bg-[#070b20] px-4 py-2 rounded-b-2xl">
          <div className="flex items-center gap-2 font-mono text-[10px] text-slate-400">
            <MousePointer2 className="h-3 w-3" />
            <span>Navigate directly, or type to filter</span>
          </div>
          <div className="flex items-center gap-1 font-mono text-[10px] text-slate-400">
            <CornerDownLeft className="h-3 w-3" />
            <span>to run</span>
          </div>
        </div>
      </div>
    </div>
  );
}
Modal.propTypes = {
  children: PropTypes.node.isRequired
};

function QuickActionsSection({ setCommandPaletteOpen }) {
  const { verifyLedger, simulateTamper, setPage } = useUi();

  const handleVerify = () => {
    const result = verifyLedger();
    setCommandPaletteOpen(false);
    if (result.intact) setPage('audit');
  };

  const handleTamper = () => {
    simulateTamper();
    setCommandPaletteOpen(false);
    setPage('audit');
  };

  const handleGoToAudit = () => {
    setCommandPaletteOpen(false);
    setPage('audit');
  };

  return (
    <div className="border-b border-cyan-400/10 px-2 py-3">
      <div className="px-2 pb-2 label text-cyan-300">Quick Actions</div>
      <button
        onClick={handleVerify}
        className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left text-sm text-slate-200 transition hover:bg-cyan-400/10"
      >
        <ShieldCheck className="h-4 w-4 text-emerald-400" />
        <div>
          <div className="font-semibold">Verify Ledger Integrity</div>
          <div className="text-xs text-slate-400">Re-check every SHA-256 audit hash</div>
        </div>
      </button>
      <button
        onClick={handleTamper}
        className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left text-sm text-slate-200 transition hover:bg-cyan-400/10"
      >
        <ShieldAlert className="h-4 w-4 text-rose-400" />
        <div>
          <div className="font-semibold">Simulate Tamper</div>
          <div className="text-xs text-slate-400">Alter an audit entry, then verify</div>
        </div>
      </button>
      <button
        onClick={handleGoToAudit}
        className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left text-sm text-slate-200 transition hover:bg-cyan-400/10"
      >
        <Cross className="h-4 w-4 text-cyan-300" />
        <div>
          <div className="font-semibold">Open Audit Trail</div>
          <div className="text-xs text-slate-400">Hash-chained decision log</div>
        </div>
      </button>
    </div>
  );
}
QuickActionsSection.propTypes = {
  setCommandPaletteOpen: PropTypes.func.isRequired
};

function ModulesSection({ query, setQuery, setCommandPaletteOpen }) {
  const { setPage } = useUi();

  const filteredModules = useMemo(() => {
    if (!query.trim()) return NAV_ITEMS;
    return NAV_ITEMS.filter((item) => item.label.toLowerCase().includes(query.toLowerCase()));
  }, [query]);

  if (filteredModules.length === 0) return null;

  const handleSelectModule = (moduleId) => {
    setPage(moduleId);
    setCommandPaletteOpen(false);
    setQuery('');
  };

  return (
    <div className="border-b border-cyan-400/10 px-2 py-3">
      <div className="px-2 pb-2 label text-cyan-300">Supply Modules</div>
      {filteredModules.map((item) => {
        const Icon = ICON_MAP[item.icon] || Box;
        return (
          <button
            key={item.id}
            onClick={() => handleSelectModule(item.id)}
            className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left text-sm text-slate-200 transition hover:bg-cyan-400/10"
          >
            <Icon className="h-4 w-4 text-cyan-300" />
            <span className="flex-1 font-semibold">{item.label}</span>
            <span className="font-mono text-[10px] text-slate-400">#{item.id}</span>
          </button>
        );
      })}
    </div>
  );
}
ModulesSection.propTypes = {
  query: PropTypes.string.isRequired,
  setQuery: PropTypes.func.isRequired,
  setCommandPaletteOpen: PropTypes.func.isRequired
};

function MedicinesSection({ query, setQuery, setCommandPaletteOpen }) {
  const { setPage } = useUi();
  const { medicines, stockouts } = useSupply();

  const filteredMedicines = useMemo(() => {
    if (!query.trim()) return medicines.slice(0, 5);
    return medicines.filter((m) => m.name.toLowerCase().includes(query.toLowerCase()));
  }, [query, medicines]);

  if (filteredMedicines.length === 0) return null;

  const handleSelectMedicine = () => {
    setCommandPaletteOpen(false);
    setQuery('');
    setPage('stockouts');
  };

  return (
    <div className="px-2 py-3">
      <div className="px-2 pb-2 label text-cyan-300">Medicines</div>
      {filteredMedicines.map((medicine) => {
        const worst = stockouts
          .filter((r) => r.medicineId === medicine.id)
          .sort((a, b) => a.days - b.days)[0];
        return (
          <button
            key={medicine.id}
            onClick={handleSelectMedicine}
            className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left text-sm text-slate-200 transition hover:bg-cyan-400/10"
          >
            <Pill className="h-4 w-4 text-cyan-300" />
            <div className="flex-1">
              <div className="font-semibold">{medicine.name}</div>
              <div className="text-xs text-slate-400">
                {medicine.category} · {`₹${medicine.unitCost}/unit`}
                {worst
                  ? ` · worst: ${worst.days.toFixed(1)} days left @ ${worst.facilityName}`
                  : ''}
              </div>
            </div>
            <span className="font-mono text-[10px] text-slate-400">{medicine.id}</span>
          </button>
        );
      })}
    </div>
  );
}
MedicinesSection.propTypes = {
  query: PropTypes.string.isRequired,
  setQuery: PropTypes.func.isRequired,
  setCommandPaletteOpen: PropTypes.func.isRequired
};

export default function CommandPalette() {
  const { commandPaletteOpen, setCommandPaletteOpen } = useUi();
  const [query, setQuery] = useState('');
  const inputRef = useRef(/** @type {HTMLInputElement | null} */ (null));

  useEffect(() => {
    if (commandPaletteOpen) setQuery('');
  }, [commandPaletteOpen]);

  return (
    <Modal>
      <div className="flex items-center gap-3 border-b border-cyan-400/10 px-4 py-3">
        <Search className="h-4 w-4 text-slate-400" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            const result = validateSearchQuery(e.target.value);
            setQuery(result.ok ? result.value : '');
          }}
          placeholder="Search modules, medicines, or actions..."
          aria-label="Search modules, medicines, or actions"
          className="w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none"
        />
        <kbd className="rounded border border-cyan-400/20 bg-[#070b20] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
          ESC
        </kbd>
      </div>
      <div className="max-h-[60vh] overflow-y-auto">
        <QuickActionsSection setCommandPaletteOpen={setCommandPaletteOpen} />
        <ModulesSection
          query={query}
          setQuery={setQuery}
          setCommandPaletteOpen={setCommandPaletteOpen}
        />
        <MedicinesSection
          query={query}
          setQuery={setQuery}
          setCommandPaletteOpen={setCommandPaletteOpen}
        />
      </div>
    </Modal>
  );
}
