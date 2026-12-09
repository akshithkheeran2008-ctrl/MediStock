import { memo } from 'react';

/**
 * Memoized: props are strings (and an optional node), so a parent re-render
 * for unrelated state does not re-render the header.
 * @param {object} props
 * @param {string} [props.eyebrow]
 * @param {string} props.title
 * @param {string} [props.desc]
 * @param {import('react').ReactNode} [props.right]
 */
function SectionHeader({ eyebrow, title, desc, right }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-violet-400/15 pb-4">
      <div>
        {eyebrow && (
          <div className="label flex items-center gap-2 text-cyan-300/80">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-gradient-to-r from-cyan-400 to-violet-500 shadow-glow"></span>
            {eyebrow}
          </div>
        )}
        <h1 className="mt-1 font-display text-2xl font-bold tracking-wide text-white md:text-3xl">
          {title}
        </h1>
        {desc && <p className="mt-1 max-w-3xl text-sm text-slate-400">{desc}</p>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

export default memo(SectionHeader);
