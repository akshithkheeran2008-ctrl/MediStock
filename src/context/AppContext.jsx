import { createContext, useContext, useMemo } from 'react';
import { useNavigationState } from '../hooks/useNavigationState.js';
import { useToastAuditState } from '../hooks/useToastAuditState.js';
import { useSupplyState } from '../hooks/useSupplyState.js';
import { useInstallPrompt } from '../hooks/useInstallPrompt.js';
import { analyseAll } from '../services/index.js';
import { NAV_ITEMS } from '../constants/navigation.js';

export { NAV_ITEMS } from '../constants/navigation.js';

/** @typedef {ReturnType<typeof useToastAuditState> & ReturnType<typeof useNavigationState> & ReturnType<typeof useInstallPrompt>} UiContextValue */
/** @typedef {ReturnType<typeof useSupplyState>} SupplyContextValue */

/** @type {import('react').Context<UiContextValue | null>} */
export const UiContext = createContext(/** @type {UiContextValue | null} */ (null));
/** @type {import('react').Context<SupplyContextValue | null>} */
export const SupplyContext = createContext(/** @type {SupplyContextValue | null} */ (null));

/**
 * Root Application Context Provider orchestrating modular state domains.
 * Composes domain-specific contexts to prevent cross-cutting render churn.
 * The engine runs once on load; every number in the app derives from it.
 * @param {object} props
 * @param {import('react').ReactNode} props.children
 */
export function AppProvider({ children }) {
  const analysis = useMemo(() => analyseAll(), []);
  const {
    toasts,
    setToasts,
    addToast,
    auditLogs,
    setAuditLogs,
    logAudit,
    verifyLedger,
    simulateTamper
  } = useToastAuditState(analysis.auditLog);
  const nav = useNavigationState(NAV_ITEMS);
  const supply = useSupplyState(analysis, addToast, logAudit);
  const install = useInstallPrompt();

  const uiValue = useMemo(
    () => ({
      toasts,
      setToasts,
      addToast,
      auditLogs,
      setAuditLogs,
      logAudit,
      verifyLedger,
      simulateTamper,
      ...install,
      ...nav
    }),
    [
      toasts,
      setToasts,
      addToast,
      auditLogs,
      setAuditLogs,
      logAudit,
      verifyLedger,
      simulateTamper,
      install,
      nav
    ]
  );

  return (
    <UiContext.Provider value={uiValue}>
      <SupplyContext.Provider value={supply}>{children}</SupplyContext.Provider>
    </UiContext.Provider>
  );
}

export const AppProviders = AppProvider;

export function useUi() {
  const context = useContext(UiContext);
  if (!context) {
    throw new Error('useUi must be used within an AppProvider');
  }
  return context;
}

export function useSupply() {
  const context = useContext(SupplyContext);
  if (!context) {
    throw new Error('useSupply must be used within an AppProvider');
  }
  return context;
}

/**
 * Backward compatibility facade composing domain hooks.
 */
export function useApp() {
  const ui = useUi();
  const supply = useSupply();

  return { ...ui, ...supply };
}
