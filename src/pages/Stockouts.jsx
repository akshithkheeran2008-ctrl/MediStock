import React, { useMemo, useState } from 'react';
import { Search, Filter, TrendingDown, TrendingUp, Minus, ArrowRight } from 'lucide-react';
import { useSupply, useUi } from '../context/AppContext.jsx';
import SectionHeader from '../components/SectionHeader.jsx';
import Pagination from '../components/Pagination.jsx';
import { formatDate } from '../services';
import { RISK_STYLES } from '../constants/risk.js';
import { validateSearchQuery } from '../security/validators.js';

const BANDS = ['all', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
const PAGE_SIZE = 10;

function buildDecisionByPair(decisions) {
  const map = new Map();
  for (const d of decisions) {
    if (d.kind === 'stockout') map.set(d.id.replace('DEC-STK-', ''), d);
  }
  return map;
}

function countBands(stockouts) {
  const c = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
  for (const r of stockouts) c[r.band] += 1;
  return c;
}

function filterStockouts(stockouts, filterBand, searchTerm) {
  const term = searchTerm.trim().toLowerCase();
  return stockouts.filter((r) => {
    if (filterBand !== 'all' && r.band !== filterBand) return false;
    if (!term) return true;
    return (
      r.medicineName.toLowerCase().includes(term) ||
      r.facilityName.toLowerCase().includes(term) ||
      r.facilityFullName.toLowerCase().includes(term) ||
      r.category.toLowerCase().includes(term)
    );
  });
}

function BandStats({ counts }) {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <div className="panel panel-corners card-hover p-4 space-y-1">
        <div className="label">Critical — ≤5 Days</div>
        <div className="font-display text-2xl font-bold text-rose-400">{counts.CRITICAL}</div>
        <div className="text-[10px] text-slate-400">Act today</div>
      </div>
      <div className="panel panel-corners card-hover p-4 space-y-1">
        <div className="label">High — ≤10 Days</div>
        <div className="font-display text-2xl font-bold text-orange-300">{counts.HIGH}</div>
        <div className="text-[10px] text-slate-400">Order or transfer now</div>
      </div>
      <div className="panel panel-corners card-hover p-4 space-y-1">
        <div className="label">Medium — ≤20 Days</div>
        <div className="font-display text-2xl font-bold text-amber-300">{counts.MEDIUM}</div>
        <div className="text-[10px] text-slate-400">Plan replenishment</div>
      </div>
      <div className="panel panel-corners card-hover p-4 space-y-1">
        <div className="label">Low — &gt;20 Days</div>
        <div className="font-display text-2xl font-bold text-emerald-400">{counts.LOW}</div>
        <div className="text-[10px] text-slate-400">Comfortable cover</div>
      </div>
    </div>
  );
}

function StockoutFilters({ filterBand, setFilterBand, setListPage, searchTerm, setSearchTerm }) {
  return (
    <div className="panel flex flex-wrap items-center justify-between gap-4 p-4 font-mono text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 flex items-center gap-1 text-slate-400">
          <Filter className="h-3.5 w-3.5" /> Risk:
        </span>
        {BANDS.map((b) => (
          <button
            key={b}
            onClick={() => {
              setFilterBand(b);
              setListPage(1);
            }}
            className={`cursor-pointer rounded-lg border px-3 py-1.5 uppercase transition ${
              filterBand === b
                ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                : 'border-cyan-400/10 text-slate-400 hover:bg-white/5'
            }`}
          >
            {b}
          </button>
        ))}
      </div>
      <div className="relative w-full max-w-xs">
        <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => {
            const result = validateSearchQuery(e.target.value);
            setSearchTerm(result.ok ? result.value : '');
            setListPage(1);
          }}
          placeholder="Search medicine or facility..."
          aria-label="Search stockout predictions"
          className="w-full rounded-lg border border-cyan-400/15 bg-[#05081a] py-1.5 pl-9 pr-3 text-xs text-white placeholder:text-slate-400 focus:border-cyan-400/50 focus:outline-none"
        />
      </div>
    </div>
  );
}

function StockoutRow({ r, selected, setSelected }) {
  return (
    <tr
      key={`${r.facilityId}-${r.medicineId}`}
      onClick={() => setSelected(`${r.facilityId}-${r.medicineId}`)}
      className={`cursor-pointer transition hover:bg-white/5 ${selected === `${r.facilityId}-${r.medicineId}` ? 'bg-cyan-400/10' : ''}`}
    >
      <td className="py-2.5 text-slate-100">{r.medicineName}</td>
      <td className="py-2.5 text-slate-400">{r.facilityName}</td>
      <td className="py-2.5 text-right text-slate-300">{r.stock}</td>
      <td className="py-2.5 text-right text-slate-300">{r.avgDaily.toFixed(2)}</td>
      <td className="py-2.5 text-right font-bold text-white">{r.days.toFixed(1)}</td>
      <td className="py-2.5 text-right">
        <span
          className={`inline-flex items-center gap-1 ${r.trendPct > 2 ? 'text-rose-300' : r.trendPct < -2 ? 'text-emerald-300' : 'text-slate-400'}`}
        >
          {r.trendPct > 2 ? (
            <TrendingUp className="h-3 w-3" />
          ) : r.trendPct < -2 ? (
            <TrendingDown className="h-3 w-3" />
          ) : (
            <Minus className="h-3 w-3" />
          )}
          {r.trendPct >= 0 ? '+' : ''}
          {r.trendPct.toFixed(1)}%
        </span>
      </td>
      <td className="py-2.5 text-slate-400">{formatDate(r.stockoutDate)}</td>
      <td className="py-2.5 text-right">
        <span
          className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ring-1 ${RISK_STYLES[r.band] || RISK_STYLES.LOW}`}
        >
          {r.band}
        </span>
      </td>
    </tr>
  );
}

function StockoutTablePanel({ paginated, filtered, safePage, totalPages, selected, setSelected }) {
  return (
    <div className="panel p-5">
      <div className="mb-3 flex items-center justify-between border-b border-cyan-400/10 pb-3">
        <h2 className="text-lg font-bold text-white">All Medicine × Facility Pairs</h2>
        <span className="font-mono text-xs text-slate-400">
          Showing {paginated.length} of {filtered.length} pairs · Page {safePage} of {totalPages}
        </span>
      </div>
      {filtered.length === 0 ? (
        <div className="panel flex items-center justify-center p-8 text-center font-mono text-xs text-slate-400">
          No pairs match this filter.
        </div>
      ) : (
        <div className="hidden overflow-x-auto md:block">
          <table
            className="w-full text-left font-mono text-xs"
            aria-label="All medicine by facility pairs"
          >
            <thead>
              <tr className="border-b border-cyan-400/10 text-slate-400">
                <th scope="col" className="pb-2 font-normal">
                  Medicine
                </th>
                <th scope="col" className="pb-2 font-normal">
                  Facility
                </th>
                <th scope="col" className="pb-2 text-right font-normal">
                  Stock
                </th>
                <th scope="col" className="pb-2 text-right font-normal">
                  Use / Day
                </th>
                <th scope="col" className="pb-2 text-right font-normal">
                  Days Left
                </th>
                <th scope="col" className="pb-2 text-right font-normal">
                  Trend
                </th>
                <th scope="col" className="pb-2 font-normal">
                  Stockout Date
                </th>
                <th scope="col" className="pb-2 text-right font-normal">
                  Risk
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cyan-400/5">
              {paginated.map((r) => (
                <StockoutRow
                  key={`${r.facilityId}-${r.medicineId}`}
                  r={r}
                  selected={selected}
                  setSelected={setSelected}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function MobileCard({ r, decision, selected, setSelected, setPage }) {
  return (
    <article
      key={`${r.facilityId}-${r.medicineId}`}
      onClick={() => setSelected(`${r.facilityId}-${r.medicineId}`)}
      className={`panel cursor-pointer space-y-2 p-4 ${
        selected === `${r.facilityId}-${r.medicineId}` ? 'border-cyan-400/50' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-bold text-white">{r.medicineName}</h3>
          <p className="truncate font-mono text-[11px] text-slate-400">
            {r.facilityName} · {r.facilityFullName}
          </p>
        </div>
        <span
          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ring-1 ${RISK_STYLES[r.band] || RISK_STYLES.LOW}`}
        >
          {r.band}
        </span>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="font-display text-2xl font-bold text-white">{r.days.toFixed(1)}</span>
        <span className="font-mono text-xs text-slate-400">
          days left · {r.stock} units at {r.avgDaily.toFixed(2)}/day · out{' '}
          {formatDate(r.stockoutDate)}
        </span>
      </div>
      <p className="text-sm leading-relaxed text-slate-300">{r.explanation}</p>
      {decision && (
        <p className="text-sm leading-relaxed text-slate-300">
          <span className="font-bold text-cyan-300">Recommended action: </span>
          {decision.action}
        </p>
      )}
      {(r.band === 'CRITICAL' || r.band === 'HIGH') && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            setPage('redistribution');
          }}
          className="flex min-h-[44px] cursor-pointer items-center gap-1 rounded-lg border border-cyan-400/30 px-3 py-2 font-mono text-xs font-bold text-cyan-300 transition hover:bg-cyan-400/10"
        >
          Find a transfer <ArrowRight className="h-3.5 w-3.5" />
        </button>
      )}
    </article>
  );
}

function MobileCards({ filtered, paginated, decisionByPair, selected, setSelected, setPage }) {
  return (
    filtered.length > 0 && (
      <div className="space-y-3 md:hidden">
        {paginated.map((r) => (
          <MobileCard
            key={`${r.facilityId}-${r.medicineId}`}
            r={r}
            decision={decisionByPair.get(`${r.facilityId}-${r.medicineId}`)}
            selected={selected}
            setSelected={setSelected}
            setPage={setPage}
          />
        ))}
      </div>
    )
  );
}

function SelectedPanel({ sel, maxHistory }) {
  return (
    <div className="panel panel-corners space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-400/10 pb-3">
        <h2 className="text-lg font-bold text-white">
          {sel.medicineName} at {sel.facilityName} — {sel.facilityFullName}
        </h2>
        <span
          className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ring-1 ${RISK_STYLES[sel.band] || RISK_STYLES.LOW}`}
        >
          {sel.band}
        </span>
      </div>
      <p className="text-sm leading-relaxed text-slate-300">{sel.explanation}</p>
      <div>
        <div className="label mb-2">Daily consumption — last 30 days (units/day)</div>
        <div className="flex h-24 items-end gap-[2px]">
          {sel.history.map((v, i) => (
            <div
              key={i}
              className={`bar-h-${Math.min(100, Math.max(4, Math.round(((v / maxHistory) * 100) / 4) * 4))} flex-1 rounded-t ${v > sel.avgDaily ? 'bg-rose-400/70' : 'bg-cyan-400/60'}`}
              title={`Day ${i + 1}: ${v} units`}
            />
          ))}
        </div>
        <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-400">
          <span>30 days ago</span>
          <span>Average {sel.avgDaily.toFixed(2)}/day</span>
          <span>Today</span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 font-mono text-xs md:grid-cols-4">
        <div className="rounded-lg bg-white/[0.03] p-3">
          <div className="label">Stock</div>
          <div className="mt-1 text-base font-bold text-white">{sel.stock} units</div>
        </div>
        <div className="rounded-lg bg-white/[0.03] p-3">
          <div className="label">Lead Time</div>
          <div className="mt-1 text-base font-bold text-white">{sel.leadTimeDays} days</div>
        </div>
        <div className="rounded-lg bg-white/[0.03] p-3">
          <div className="label">Unit Cost</div>
          <div className="mt-1 text-base font-bold text-white">₹{sel.unitCost}</div>
        </div>
        <div className="rounded-lg bg-white/[0.03] p-3">
          <div className="label">Stockout Date</div>
          <div className="mt-1 text-base font-bold text-white">{formatDate(sel.stockoutDate)}</div>
        </div>
      </div>
    </div>
  );
}

export default function Stockouts() {
  const { stockouts, decisions } = useSupply();
  const { setPage } = useUi();
  const [filterBand, setFilterBand] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [listPage, setListPage] = useState(1);
  const [selected, setSelected] = useState(/** @type {string | null} */ (null));

  // Decision cards keyed by pair — the same why/action the Decisions page
  // shows, joined here so every critical card explains itself.
  const decisionByPair = useMemo(() => buildDecisionByPair(decisions), [decisions]);

  const counts = useMemo(() => countBands(stockouts), [stockouts]);

  const filtered = useMemo(
    () => filterStockouts(stockouts, filterBand, searchTerm),
    [stockouts, filterBand, searchTerm]
  );

  const sel = selected
    ? stockouts.find((r) => `${r.facilityId}-${r.medicineId}` === selected)
    : null;
  const maxHistory = sel ? Math.max(...sel.history, 1) : 1;

  // Pagination — 10 rows per page for the desktop table and the mobile
  // cards alike. Filtering or searching restarts at page 1.
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(listPage, totalPages);
  const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="02 · Predictive Stockout Intelligence"
        title="Which Medicines Run Out — and When"
        desc="Every medicine × facility pair, ranked by days of cover. Days-to-stockout = current stock ÷ average daily consumption (30-day history). Click any row for the full explanation and consumption history."
      />

      <BandStats counts={counts} />

      <StockoutFilters
        filterBand={filterBand}
        setFilterBand={setFilterBand}
        setListPage={setListPage}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
      />

      <StockoutTablePanel
        paginated={paginated}
        filtered={filtered}
        safePage={safePage}
        totalPages={totalPages}
        selected={selected}
        setSelected={setSelected}
      />

      {/* Mobile cards — same filtered list, with the why + recommended action
          on every card (desktop keeps the table above). Tapping a card opens
          the full explanation + history panel below. */}
      <MobileCards
        filtered={filtered}
        paginated={paginated}
        decisionByPair={decisionByPair}
        selected={selected}
        setSelected={setSelected}
        setPage={setPage}
      />

      {filtered.length > 0 && (
        <Pagination page={safePage} totalPages={totalPages} onPage={setListPage} />
      )}

      {sel ? <SelectedPanel sel={sel} maxHistory={maxHistory} /> : null}
    </div>
  );
}
