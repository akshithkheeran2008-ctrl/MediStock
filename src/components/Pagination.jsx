import React, { memo } from 'react';
import PropTypes from 'prop-types';

/**
 * Shared pager for long lists (Stockouts table, audit log). Renders nothing
 * when everything fits on one page. Buttons are disabled at the bounds so
 * keyboard and screen-reader users cannot walk off the list.
 * Memoized: props are primitives and a stable setter, so typing in a search
 * box above it does not re-render the pager.
 * @param {object} props
 * @param {number} props.page - 1-based current page
 * @param {number} props.totalPages
 * @param {(next: number) => void} props.onPage
 */
function Pagination({ page, totalPages, onPage }) {
  if (totalPages <= 1) return null;
  return (
    <nav
      aria-label="Pagination"
      className="flex items-center justify-between gap-3 border-t border-cyan-400/10 pt-4"
    >
      <button
        type="button"
        aria-label="Previous page"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
        className="min-h-[44px] cursor-pointer rounded-lg border border-cyan-400/30 px-4 py-2 font-mono text-xs font-bold text-cyan-300 transition hover:bg-cyan-400/10 disabled:cursor-not-allowed disabled:opacity-40"
      >
        ← Previous
      </button>
      <span aria-live="polite" className="font-mono text-xs text-slate-400">
        Page {page} of {totalPages}
      </span>
      <button
        type="button"
        aria-label="Next page"
        disabled={page >= totalPages}
        onClick={() => onPage(page + 1)}
        className="min-h-[44px] cursor-pointer rounded-lg border border-cyan-400/30 px-4 py-2 font-mono text-xs font-bold text-cyan-300 transition hover:bg-cyan-400/10 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Next →
      </button>
    </nav>
  );
}
Pagination.propTypes = {
  page: PropTypes.number.isRequired,
  totalPages: PropTypes.number.isRequired,
  onPage: PropTypes.func.isRequired
};

export default memo(Pagination);
