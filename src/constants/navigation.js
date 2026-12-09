/**
 * Navigation item configurations and route metadata.
 */

/**
 * @typedef {object} NavItem
 * @property {string} id
 * @property {string} label
 * @property {string} icon
 * @property {string | null} badge
 * @property {boolean} [hideFromNav]
 */

/** @type {NavItem[]} */
export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Command Center', icon: 'LayoutDashboard', badge: null },
  { id: 'stockouts', label: 'Stockout Intelligence', icon: 'TrendingDown', badge: null },
  { id: 'expiry', label: 'Expiry Intelligence', icon: 'Hourglass', badge: null },
  { id: 'redistribution', label: 'Redistribution', icon: 'ArrowLeftRight', badge: null },
  { id: 'compare', label: 'Compare', icon: 'GitCompareArrows', badge: null },
  { id: 'procurement', label: 'Procurement Planning', icon: 'ShoppingCart', badge: null },
  { id: 'decisions', label: 'AI Decision Intelligence', icon: 'BrainCircuit', badge: null },
  { id: 'simulation', label: 'Scenario Simulation', icon: 'BrainCircuit', badge: null },
  { id: 'network', label: 'Supply Network', icon: 'ArrowLeftRight', badge: null },
  { id: 'audit', label: 'Audit Trail', icon: 'ShieldCheck', badge: null },
  // Hidden from the sidebar + tab bar (hideFromNav) but reachable from the
  // More sheet and by hash — the "How this solves the problem" mapping.
  {
    id: 'how',
    label: 'How This Solves the Problem',
    icon: 'Lightbulb',
    badge: null,
    hideFromNav: true
  }
];
