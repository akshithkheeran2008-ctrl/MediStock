import { useUi } from '../context/AppContext.jsx';

const TONE_BORDER_CLASSES = {
  red: 'border-l-rose-500',
  rose: 'border-l-rose-500',
  green: 'border-l-emerald-400',
  emerald: 'border-l-emerald-400',
  amber: 'border-l-amber-400',
  yellow: 'border-l-amber-400'
};
const DEFAULT_BORDER_CLASS = 'border-l-cyan-400';

export default function ToastContainer() {
  const { toasts } = useUi();

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed bottom-4 right-4 z-[1000] space-y-2 pointer-events-none"
    >
      {toasts.map((toast) => {
        const borderClass = TONE_BORDER_CLASSES[toast.tone] || DEFAULT_BORDER_CLASS;

        return (
          <div
            key={toast.id}
            role="status"
            className={`panel pointer-events-auto w-84 border-l-4 bg-[#0c182c]/95 p-3.5 shadow-2xl transition-all ${borderClass}`}
          >
            <div className="text-xs font-bold text-white flex items-center justify-between">
              <span>{toast.title}</span>
              <span className="font-mono text-[9px] text-slate-400">MEDISTOCK NOTIF</span>
            </div>
            <div className="mt-1 text-xs text-slate-300 leading-relaxed">{toast.body}</div>
          </div>
        );
      })}
    </div>
  );
}
