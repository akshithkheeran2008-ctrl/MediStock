import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { AppProvider } from '../src/context/AppContext.jsx';
import Dashboard from '../src/pages/Dashboard.jsx';
import Stockouts from '../src/pages/Stockouts.jsx';
import Expiry from '../src/pages/Expiry.jsx';
import Redistribution from '../src/pages/Redistribution.jsx';
import Procurement from '../src/pages/Procurement.jsx';
import Decisions from '../src/pages/Decisions.jsx';
import AuditTrail from '../src/pages/AuditTrail.jsx';

// SSR smoke test — every page renders to a string inside the AppProvider
// and the engine-driven content actually appears. Navigation is state-based
// and hash-driven (no router routes exist anymore), and the App shell's
// boot screen is sessionStorage-gated, so the pages are the renderable
// unit here. React SSR inserts <!-- --> separators around interpolations,
// so needles must not span a JSX expression boundary.
const PAGES = {
  dashboard: [
    Dashboard,
    [
      'Medicine Supply Command Center',
      'Facility A runs out of Medicine X in',
      'A transfer proposal is already waiting'
    ]
  ],
  stockouts: [Stockouts, ['Which Medicines Run Out', 'Medicine X', 'CRITICAL']],
  expiry: [Expiry, ['Stop Medicines Expiring Unused', 'BX-101']],
  redistribution: [Redistribution, ['Transfer Proposals', 'TRF-004', 'Approve']],
  procurement: [Procurement, ['Purchase Recommendations', 'ARRIVES LATE']],
  decisions: [Decisions, ['Why the Engine Decided That', 'Recommended action']],
  audit: [AuditTrail, ['Immutable Medicine Audit Trail', 'Verify Chain', 'MS-0001', 'VERIFIED']]
};

describe('SSR smoke — every page renders', () => {
  for (const [page, [Page, needles]] of Object.entries(PAGES)) {
    it(`${page} renders with its engine-driven content`, () => {
      const html = renderToString(
        <AppProvider>
          <Page />
        </AppProvider>
      );
      for (const needle of needles) {
        expect(html).toContain(needle);
      }
    });
  }
});
