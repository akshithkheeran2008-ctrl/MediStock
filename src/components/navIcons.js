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
 * Icon component per NAV_ITEMS icon name (constants/navigation.js), shared
 * by the Sidebar and the Command Palette so the map exists once.
 * Box is the fallback for an unknown name.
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

export const FALLBACK_NAV_ICON = Box;
