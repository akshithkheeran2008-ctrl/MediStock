import { useState, useEffect, useCallback } from 'react';

/**
 * Manages hash-based router navigation, sidebar state, and global keyboard shortcuts.
 * @param {import('../constants/navigation.js').NavItem[]} navItems - Navigation items array
 */
export function useNavigationState(navItems) {
  const getInitialPage = useCallback(() => {
    try {
      if (typeof window === 'undefined' || !window.location) return 'dashboard';
      const hash = window.location.hash.replace('#/', '').replace('#', '');
      return navItems.some((item) => item.id === hash) ? hash : 'dashboard';
    } catch {
      return 'dashboard';
    }
  }, [navItems]);

  const [page, setPageState] = useState(getInitialPage);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  useEffect(() => {
    const handleHashChange = () => {
      setPageState(getInitialPage());
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [getInitialPage]);

  /** @param {string} newPage */
  const setPage = (newPage) => {
    window.location.hash = `/${newPage}`;
    setPageState(newPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    /** @param {KeyboardEvent} e */
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      } else if (e.key === 'Escape' && commandPaletteOpen) {
        e.preventDefault();
        setCommandPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [commandPaletteOpen]);

  return {
    page,
    setPage,
    sidebarCollapsed,
    setSidebarCollapsed,
    commandPaletteOpen,
    setCommandPaletteOpen
  };
}
