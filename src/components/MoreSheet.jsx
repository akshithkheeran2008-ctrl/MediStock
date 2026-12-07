import React, { useState, useRef, useEffect } from 'react';
import PropTypes from 'prop-types';
import {
  BrainCircuit,
  ShieldCheck,
  GitCompareArrows,
  Lightbulb,
  Download,
  Share,
  Check,
  ChevronRight,
  X
} from 'lucide-react';
import { useUi } from '../context/AppContext';

/**
 * Mobile "More" bottom sheet (opened from the tab bar). Holds the two
 * pages that don't fit the tab bar, the install action, and the
 * problem-statement mapping page. Desktop never sees it.
 */
/**
 * @param {object} props
 * @param {any} props.icon
 * @param {string} props.label
 * @param {string} [props.sub]
 * @param {() => void} props.onClick
 * @param {number} [props.badge]
 */
function SheetRow({ icon: Icon, label, sub, onClick, badge }) {
  return (
    <button
      onClick={onClick}
      className="flex min-h-[56px] w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-cyan-400/5"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-cyan-400/15 bg-[#05081a] text-cyan-300">
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-white">{label}</span>
        {sub ? <span className="block truncate text-xs text-slate-400">{sub}</span> : null}
      </span>
      {badge ? (
        <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-bold text-white">
          {badge}
        </span>
      ) : null}
      <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
    </button>
  );
}

export default function MoreSheet({ open, onClose }) {
  const { setPage, canInstall, isIOS, isStandalone, showIosInstructions, promptInstall } = useUi();
  const [showIosSteps, setShowIosSteps] = useState(false);
  const closeRef = useRef(/** @type {HTMLButtonElement | null} */ (null));

  // Escape closes the sheet; focus moves to the Close button on open so
  // keyboard users land inside the dialog instead of behind it.
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    closeRef.current?.focus();
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const go = (target) => {
    setPage(target);
    onClose();
  };

  const handleInstall = async () => {
    if (isIOS) {
      setShowIosSteps((prev) => !prev);
      return;
    }
    if (canInstall) {
      await promptInstall();
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-[90] md:hidden" role="dialog" aria-label="More options">
      <button
        aria-label="Close menu"
        onClick={onClose}
        className="absolute inset-0 cursor-pointer bg-black/60"
      />
      <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-cyan-400/15 bg-[#070b20] px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 shadow-2xl">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-600" />
        <div className="mb-2 flex items-center justify-between">
          <span className="label">More</span>
          <button
            ref={closeRef}
            onClick={onClose}
            aria-label="Close"
            className="grid h-11 w-11 cursor-pointer place-items-center rounded-full text-slate-400 hover:bg-white/5"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-1">
          <SheetRow
            icon={BrainCircuit}
            label="AI Decision Intelligence"
            sub="Why each risk exists and what fixes it"
            onClick={() => go('decisions')}
          />
          <SheetRow
            icon={GitCompareArrows}
            label="Compare"
            sub="Facilities, medicines and transfers side by side"
            onClick={() => go('compare')}
          />
          <SheetRow
            icon={ShieldCheck}
            label="Audit Trail"
            sub="Hash-chained log of every decision"
            onClick={() => go('audit')}
          />
          <SheetRow
            icon={Lightbulb}
            label="How This Solves the Problem"
            sub="The 5 requirements — and the screen for each"
            onClick={() => go('how')}
          />
          {!isStandalone && (
            <SheetRow
              icon={isIOS ? Share : Download}
              label={isIOS ? 'Install on iPhone' : 'Install MediStock App'}
              sub={
                isIOS
                  ? 'Add to Home Screen for full-screen, offline use'
                  : canInstall
                    ? 'Add to your home screen for offline use'
                    : 'Install from your browser menu when offered'
              }
              onClick={handleInstall}
            />
          )}
          {isStandalone && (
            <SheetRow
              icon={Check}
              label="App Installed"
              sub="Running full-screen from your home screen"
              onClick={onClose}
            />
          )}
        </div>

        {showIosSteps && (showIosInstructions || isIOS) && (
          <div className="mt-3 rounded-xl border border-cyan-400/15 bg-[#05081a] p-4 text-sm leading-relaxed text-slate-300">
            <p className="font-bold text-white">Install on iPhone</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>
                Tap the <span className="font-bold text-cyan-300">Share</span> button in Safari.
              </li>
              <li>
                Scroll down and tap{' '}
                <span className="font-bold text-cyan-300">Add to Home Screen</span>.
              </li>
              <li>
                Tap <span className="font-bold text-cyan-300">Add</span>. MediStock then opens
                full-screen and works offline.
              </li>
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}
MoreSheet.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired
};
