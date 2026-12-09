import { Search } from 'lucide-react';
import { RISK_STYLES } from '../constants/risk.js';

/**
 * Shared page primitives. The stat-card grid, risk badge, table header,
 * empty state, filter buttons and search box were copy-pasted across the
 * lazy pages (26 stat cards alone); they live here once so a style change
 * happens in one place and every page chunk ships less duplicated markup.
 * Each primitive renders exactly the DOM/classes the copies rendered.
 */

/**
 * Grid of stat cards. Items are [label, value, valueToneClass, sublabel].
 * With `bare`, cards drop the panel chrome (dashboard impact strip).
 * @param {object} props
 * @param {Array<[string, import('react').ReactNode, string, import('react').ReactNode]>} props.items
 * @param {string} [props.className] grid classes
 * @param {boolean} [props.bare]
 */
export function StatGrid({ items, className = 'grid grid-cols-2 gap-4 lg:grid-cols-4', bare }) {
  return (
    <div className={className}>
      {items.map(([label, value, tone, sub]) => (
        <div
          key={label}
          className={bare ? undefined : 'panel panel-corners card-hover p-4 space-y-1'}
        >
          <div className="label">{label}</div>
          <div className={`font-display text-2xl font-bold ${tone}`}>{value}</div>
          <div className="text-[10px] text-slate-400">{sub}</div>
        </div>
      ))}
    </div>
  );
}

/**
 * Small status/risk pill. `tone` is a colour-map entry (risk.js).
 * @param {object} props
 * @param {string} props.tone
 * @param {string} [props.className] extra classes (e.g. shrink-0)
 * @param {import('react').ReactNode} props.children
 */
export function Badge({ tone, className, children }) {
  return (
    <span
      className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ring-1 ${tone}${className ? ` ${className}` : ''}`}
    >
      {children}
    </span>
  );
}

/**
 * @param {object} props
 * @param {string} props.band risk band (CRITICAL/HIGH/MEDIUM/LOW)
 * @param {string} [props.className]
 */
export function RiskBadge({ band, className }) {
  return (
    <Badge tone={RISK_STYLES[band] || RISK_STYLES.LOW} className={className}>
      {band}
    </Badge>
  );
}

/**
 * Table header cell; right-aligned for numeric columns.
 * @param {object} props
 * @param {boolean} [props.right]
 * @param {string} [props.className] replaces the default padding classes
 * @param {import('react').ReactNode} props.children
 */
export function Th({ right, className, children }) {
  return (
    <th scope="col" className={className || `pb-2 ${right ? 'text-right ' : ''}font-normal`}>
      {children}
    </th>
  );
}

/** @param {{ children: import('react').ReactNode }} props */
export function EmptyPanel({ children }) {
  return (
    <div className="panel flex items-center justify-center p-8 text-center font-mono text-xs text-slate-400">
      {children}
    </div>
  );
}

/**
 * Row of toggle filter buttons. Options are ids, or [id, label] pairs when
 * the label carries a count.
 * @param {object} props
 * @param {Array<string | [string, string]>} props.options
 * @param {string} props.value active option id
 * @param {(id: string) => void} props.onSelect
 */
export function FilterButtons({ options, value, onSelect }) {
  return (
    <>
      {options.map((option) => {
        const [id, label] = Array.isArray(option) ? option : [option, option];
        return (
          <button
            key={id}
            onClick={() => onSelect(id)}
            className={`cursor-pointer rounded-lg border px-3 py-1.5 uppercase transition ${
              value === id
                ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                : 'border-cyan-400/10 text-slate-400 hover:bg-white/5'
            }`}
          >
            {label}
          </button>
        );
      })}
    </>
  );
}

/**
 * Search box; callers validate the value with validateSearchQuery.
 * @param {object} props
 * @param {string} props.value
 * @param {(value: string) => void} props.onChange
 * @param {string} props.placeholder
 * @param {string} props.label aria-label
 */
export function SearchInput({ value, onChange, placeholder, label }) {
  return (
    <div className="relative w-full max-w-xs">
      <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className="w-full rounded-lg border border-cyan-400/15 bg-[#05081a] py-1.5 pl-9 pr-3 text-xs text-white placeholder:text-slate-400 focus:border-cyan-400/50 focus:outline-none"
      />
    </div>
  );
}
