/**
 * @file useDialogAccessibility.js
 * Shared modal keyboard behaviour: initial focus, Tab containment, Escape to
 * close, and focus restoration to the element that opened the dialog.
 */
import { useEffect } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

/**
 * @param {boolean} open
 * @param {import('react').RefObject<HTMLElement | null>} containerRef
 * @param {() => void} onClose
 * @param {import('react').RefObject<HTMLElement | null>} [initialFocusRef]
 */
export function useDialogAccessibility(open, containerRef, onClose, initialFocusRef) {
  useEffect(() => {
    if (!open) return undefined;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const container = containerRef.current;
    const initialTarget =
      initialFocusRef?.current ??
      container?.querySelector(/** @type {string} */ (FOCUSABLE_SELECTOR)) ??
      container;
    if (initialTarget instanceof HTMLElement) initialTarget.focus();

    /** @param {KeyboardEvent} event */
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !container) return;

      const focusable = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
        (element) => element instanceof HTMLElement && !element.hasAttribute('disabled')
      );
      if (focusable.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!(first instanceof HTMLElement) || !(last instanceof HTMLElement)) return;

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [open, containerRef, onClose, initialFocusRef]);
}
