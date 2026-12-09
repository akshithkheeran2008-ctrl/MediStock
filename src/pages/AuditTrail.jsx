import { useMemo, useState } from 'react';
import {
  Download,
  Filter,
  User,
  Bot,
  Cpu,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck
} from 'lucide-react';
import { useUi } from '../context/AppContext.jsx';
import SectionHeader from '../components/SectionHeader.jsx';
import Pagination from '../components/Pagination.jsx';
import { verifyChain } from '../services/audit.js';
import { StatGrid, Th, FilterButtons, SearchInput } from '../components/ui.jsx';
import { validateSearchQuery } from '../security/validators.js';

const PAGE_SIZE = 10;

function downloadAuditCsv(auditLogs, addToast) {
  const headers = 'id,timestamp,actor,action,target,type,hash\n';
  const rows = auditLogs
    .map(
      (l) =>
        `"${l.id}","${new Date(l.ts).toISOString()}","${l.actor}","${l.action.replace(/"/g, '""')}","${l.target}","${l.type}","${l.hash}"`
    )
    .join('\n');
  const blob = new Blob([headers + rows], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `medistock-audit-trail-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  addToast('CSV Exported', 'Downloaded the complete hash-chained audit trail', 'green');
}

function countAuditTypes(auditLogs) {
  let human = 0;
  let agent = 0;
  let system = 0;
  for (const l of auditLogs) {
    if (l.type === 'human') human += 1;
    else if (l.type === 'agent') agent += 1;
    else if (l.type === 'system') system += 1;
  }
  return { human, agent, system };
}

function filterAuditLogs(auditLogs, filterType, searchTerm) {
  const term = searchTerm.trim().toLowerCase();
  return auditLogs.filter((log) => {
    if (filterType !== 'all' && log.type !== filterType) return false;
    if (!term) return true;
    return (
      log.actor.toLowerCase().includes(term) ||
      log.action.toLowerCase().includes(term) ||
      log.target.toLowerCase().includes(term) ||
      log.id.toLowerCase().includes(term)
    );
  });
}

function AuditHeaderActions({ auditLogs, addToast, setChainResult }) {
  return (
    <div className="flex items-center gap-2">
      <button
        onClick={() => setChainResult(verifyChain(auditLogs))}
        className="flex cursor-pointer items-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-400/10 px-4 py-2 font-sans text-xs font-bold text-emerald-300 transition hover:bg-emerald-400/20"
      >
        <ShieldCheck className="h-4 w-4" /> Verify Chain
      </button>
      <button
        onClick={() => downloadAuditCsv(auditLogs, addToast)}
        className="flex cursor-pointer items-center gap-2 rounded-lg btn-neon px-4 py-2 font-sans text-xs font-bold text-white transition hover:bg-cyan-300"
      >
        <Download className="h-4 w-4" /> Export Audit CSV
      </button>
    </div>
  );
}

function ChainResultBanner({ chainResult, auditLogs }) {
  return (
    <div
      className={`panel flex items-center gap-3 p-4 font-mono text-xs ${
        chainResult.intact ? 'border-emerald-400/40' : 'border-rose-400/40'
      }`}
    >
      {chainResult.intact ? (
        <>
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-300" />
          <span className="text-emerald-200">
            Chain intact — all {auditLogs.length} entries re-verified. Every hash matches its
            recomputed value and every prevHash links to the previous entry.
          </span>
        </>
      ) : (
        <>
          <AlertTriangle className="h-5 w-5 shrink-0 text-rose-300" />
          <span className="text-rose-200">Chain broken — {chainResult.reason}</span>
        </>
      )}
    </div>
  );
}

function AuditStats({ auditLogs, chain, counts }) {
  return (
    <StatGrid
      className="grid grid-cols-2 gap-4 lg:grid-cols-4 font-mono"
      items={[
        [
          'Total Audit Logs',
          auditLogs.length,
          'text-white',
          chain.intact ? '100% SHA-256 attested · chain intact' : 'Chain broken — see Verify Chain'
        ],
        [
          'AI Engine Decisions',
          counts.agent,
          'text-purple-300',
          'Predictions, proposals, warnings'
        ],
        ['Human Actions', counts.human, 'text-cyan-300', 'Approvals & denials by pharmacists'],
        ['System Events', counts.system, 'text-emerald-400', 'Engine start & data loads']
      ]}
    />
  );
}

function AuditFilters({ filterType, setFilterType, setPage, searchTerm, setSearchTerm }) {
  return (
    <div className="panel flex flex-wrap items-center justify-between gap-4 p-4 font-mono text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 flex items-center gap-1 text-slate-400">
          <Filter className="h-3.5 w-3.5" /> Actor Filter:
        </span>
        <FilterButtons
          options={['all', 'human', 'agent', 'system']}
          value={filterType}
          onSelect={(type) => {
            setFilterType(type);
            setPage(1);
          }}
        />
      </div>
      <SearchInput
        value={searchTerm}
        onChange={(raw) => {
          const result = validateSearchQuery(raw);
          setSearchTerm(result.ok ? result.value : '');
          setPage(1);
        }}
        placeholder="Search action logs..."
        label="Search action logs"
      />
    </div>
  );
}

const ACTOR_META = {
  human: [User, 'text-cyan-300'],
  agent: [Bot, 'text-purple-300'],
  system: [Cpu, 'text-slate-400']
};

function AuditRow({ log, chain, auditLogs }) {
  const [ActorIcon, actorColor] = ACTOR_META[log.type] || ACTOR_META.system;
  const broken =
    !chain.intact && chain.brokenIndex >= 0 && auditLogs.indexOf(log) >= chain.brokenIndex;
  return (
    <tr key={log.id + log.ts} className="hover:bg-white/5 transition">
      <td className="whitespace-nowrap py-3 text-slate-400">
        {new Date(log.ts).toLocaleTimeString('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        })}
      </td>
      <td className="py-3 font-bold text-slate-400">{log.id}</td>
      <td className={`flex items-center gap-1.5 py-3 font-semibold ${actorColor}`}>
        <ActorIcon className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{log.actor}</span>
      </td>
      <td className="max-w-sm truncate py-3 text-slate-100">{log.action}</td>
      <td className="py-3 text-cyan-300/80">{log.target}</td>
      <td className="py-3 text-[10px] text-slate-400">{log.hash.slice(0, 14)}...</td>
      <td className="py-3">
        {broken ? (
          <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
            <AlertTriangle className="h-3 w-3" /> MISMATCH
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded bg-emerald-400/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
            <CheckCircle2 className="h-3 w-3" /> VERIFIED
          </span>
        )}
      </td>
    </tr>
  );
}

function AuditTable({
  paginatedLogs,
  filteredLogs,
  chain,
  auditLogs,
  safePage,
  totalPages,
  setPage
}) {
  return (
    <div className="panel space-y-3 p-5">
      <div className="flex items-center justify-between border-b border-cyan-400/10 pb-3">
        <div>
          <span className="label text-cyan-300">Ledger Ingestion</span>
          <h2 className="text-lg font-bold text-white">Cryptographic Action History</h2>
        </div>
        <span className="font-mono text-xs text-slate-400">
          Showing {paginatedLogs.length} of {filteredLogs.length}{' '}
          {chain.intact ? 'verified' : 'unverified'} records · Page {safePage} of {totalPages}
        </span>
      </div>
      <div
        className="overflow-x-auto"
        tabIndex={0}
        role="region"
        aria-label="Cryptographic action history table (scrollable)"
      >
        <table
          className="w-full text-left font-mono text-xs"
          aria-label="Cryptographic action history"
        >
          <thead>
            <tr className="border-b border-cyan-400/10 text-slate-400">
              <Th>Timestamp</Th>
              <Th>Log ID</Th>
              <Th>Actor</Th>
              <Th>Action Performed</Th>
              <Th>Target Entity</Th>
              <Th>SHA-256 Hash</Th>
              <Th>Attested</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cyan-400/5">
            {paginatedLogs.map((log) => (
              <AuditRow key={log.id + log.ts} log={log} chain={chain} auditLogs={auditLogs} />
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={safePage} totalPages={totalPages} onPage={setPage} />
    </div>
  );
}

export default function AuditTrail() {
  const { auditLogs, addToast } = useUi();
  const [filterType, setFilterType] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [chainResult, setChainResult] = useState(
    /** @type {{ intact: boolean, brokenIndex: number, reason: string | null } | null} */ (null)
  );

  const chain = useMemo(() => verifyChain(auditLogs), [auditLogs]);

  const counts = useMemo(() => countAuditTypes(auditLogs), [auditLogs]);

  const filteredLogs = useMemo(
    () => filterAuditLogs(auditLogs, filterType, searchTerm),
    [auditLogs, filterType, searchTerm]
  );

  // Pagination — 10 entries per page; filtering or searching restarts at 1.
  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedLogs = filteredLogs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="07 · Compliance"
        title="Immutable Medicine Audit Trail"
        desc="Every prediction, proposal, approval and denial is time-stamped and hash-chained to the previous entry. Actions you take across MediStock appear here instantly, and the whole chain can be re-verified at any time."
        right={
          <AuditHeaderActions
            auditLogs={auditLogs}
            addToast={addToast}
            setChainResult={setChainResult}
          />
        }
      />

      {chainResult ? <ChainResultBanner chainResult={chainResult} auditLogs={auditLogs} /> : null}

      <AuditStats auditLogs={auditLogs} chain={chain} counts={counts} />

      <AuditFilters
        filterType={filterType}
        setFilterType={setFilterType}
        setPage={setPage}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
      />

      <AuditTable
        paginatedLogs={paginatedLogs}
        filteredLogs={filteredLogs}
        chain={chain}
        auditLogs={auditLogs}
        safePage={safePage}
        totalPages={totalPages}
        setPage={setPage}
      />
    </div>
  );
}
