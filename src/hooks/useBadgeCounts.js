import { useSupply } from '../context/AppContext';

/**
 * Live navigation badge counts, shared by the desktop Sidebar and the
 * mobile BottomTabBar so both always show the same numbers.
 * @returns {{ stockouts: number, expiry: number, redistribution: number }}
 */
export function useBadgeCounts() {
  const { stockouts, proposals, expiry } = useSupply();
  return {
    stockouts: stockouts.filter((r) => r.band === 'CRITICAL').length,
    expiry: expiry.length,
    redistribution: proposals.filter((p) => p.status === 'PENDING').length
  };
}
