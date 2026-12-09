import {
  LayoutDashboard,
  TrendingDown,
  Hourglass,
  ArrowLeftRight,
  GitCompareArrows,
  ShoppingCart,
  BrainCircuit,
  ShieldCheck,
  Box
} from 'lucide-react';

/**
 * Shared icon-component contract: every icon rendered by the shell is a
 * lucide-react component, never an untyped value.
 * @typedef {import('lucide-react').LucideIcon} IconComponent
 */

/**
 * Icon component per NAV_ITEMS icon name (constants/navigation.js), shared
 * by the Sidebar and the Command Palette so the map exists once.
 * Box is the fallback for an unknown name.
 * @type {Record<string, IconComponent>}
 */
export const NAV_ICONS = {
  LayoutDashboard,
  TrendingDown,
  Hourglass,
  ArrowLeftRight,
  GitCompareArrows,
  ShoppingCart,
  BrainCircuit,
  ShieldCheck
};

/** @type {IconComponent} */
export const FALLBACK_NAV_ICON = Box;
