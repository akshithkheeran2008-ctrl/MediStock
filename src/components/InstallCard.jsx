import React from 'react';
import { Download, Share, X } from 'lucide-react';
import { useUi } from '../context/AppContext';

/**
 * Install prompt card (mobile only, below md). Shows when the browser
 * offers installation (beforeinstallprompt fired), or iOS instructions
 * when Safari is in use. Never shows on desktop, never shows when the
 * app is already installed, and stays dismissed once the user closes it.
 */
export default function InstallCard() {
  const { showInstallCard, showIosInstructions, promptInstall, dismissInstall, canInstall } =
    useUi();

  if (!showInstallCard && !showIosInstructions) return null;

  return (
    <section aria-label="Install MediStock app" className="panel panel-corners p-4 md:hidden">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-blue-500 via-cyan-400 to-violet-500 text-white shadow-glow">
          {showIosInstructions ? <Share className="h-5 w-5" /> : <Download className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-white">
            {showIosInstructions ? 'Install on iPhone' : 'Install MediStock App'}
          </h2>
          {showIosInstructions ? (
            <ol className="mt-1 list-decimal space-y-1 pl-4 text-sm leading-relaxed text-slate-300">
              <li>
                Tap the <span className="font-bold text-cyan-300">Share</span> button in Safari.
              </li>
              <li>
                Tap <span className="font-bold text-cyan-300">Add to Home Screen</span>, then{' '}
                <span className="font-bold text-cyan-300">Add</span>.
              </li>
              <li>MediStock then opens full-screen and works offline.</li>
            </ol>
          ) : (
            <p className="mt-1 text-sm leading-relaxed text-slate-300">
              Add MediStock to your home screen for full-screen, offline access on patchy networks.
            </p>
          )}
          <div className="mt-3 flex gap-2">
            {showInstallCard && canInstall && (
              <button
                onClick={promptInstall}
                className="flex min-h-[44px] cursor-pointer items-center rounded-lg btn-neon px-4 py-2 font-sans text-xs font-bold text-white transition hover:bg-cyan-300"
              >
                Install App
              </button>
            )}
            <button
              onClick={dismissInstall}
              className="flex min-h-[44px] cursor-pointer items-center gap-1 rounded-lg border border-cyan-400/20 px-4 py-2 font-sans text-xs font-bold text-slate-300 transition hover:bg-white/5"
            >
              <X className="h-4 w-4" /> Not now
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
