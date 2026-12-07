import React, { createContext, useContext, useMemo } from 'react';
import { useNavigationState } from '../hooks/useNavigationState';
import { useToastAuditState } from '../hooks/useToastAuditState';
import { useSupplyState } from '../hooks/useSupplyState';
import { useInstallPrompt } from '../hooks/useInstallPrompt';
import { analyseAll } from '../services';
import { NAV_ITEMS } from '../constants/navigation';

export { NAV_ITEMS } from '../constants/navigation';

/** @type {React.Context<any>} */
export const UiContext = createContext(null);
/** @type {React.Context<any>} */
export const SupplyContext = createContext(null);

/**
 * Root Application Context Provider orchestrating modular state domains.
 * Composes domain-specific contexts to prevent cross-cutting render churn.
 * The engine runs once on load; every number in the app derives from it.
 * @param {object} props
 * @param {React.ReactNode} props.children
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
