import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * Modal — renders via React Portal directly on document.body.
 *
 * This ensures the backdrop and panel always sit above every stacking context
 * in the app (sidebars, scroll containers, flex layouts), regardless of where
 * in the component tree the modal is declared.
 *
 * Props:
 *   title    — string shown in the header
 *   onClose  — called when backdrop or × button is clicked
 *   children — form content; rendered inside the scrollable panel body
 */
function Modal({ title, onClose, children, size = 'default', focusTitle = false, closeDisabled = false }) {
  const { t } = useTranslation();
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  const dialogRef = useRef(null);
  const headingRef = useRef(null);

  useEffect(() => {
    onCloseRef.current = closeDisabled ? () => {} : onClose;
  }, [onClose, closeDisabled]);

  // Lock body scroll while open so the page doesn't scroll behind the backdrop.
  useEffect(() => {
    const dialog = dialogRef.current;
    const heading = headingRef.current;
    const previous = document.body.style.overflow;
    const previousFocus = document.activeElement;
    document.body.style.overflow = 'hidden';
    const focusable = () => [...dialog.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex]')]
      .filter((element) => element.tabIndex >= 0 && !element.matches(':disabled') && !element.closest('[hidden], [inert]') &&
        (!element.closest('details:not([open])') || element.closest('details:not([open])').querySelector(':scope > summary') === element) &&
        element.checkVisibility?.({ checkVisibilityCSS: true }) !== false &&
        getComputedStyle(element).display !== 'none' && getComputedStyle(element).visibility !== 'hidden');
    const handleKeyDown = (event) => {
      const dialogs = document.querySelectorAll('[data-shared-modal]');
      if (event.defaultPrevented || dialogs[dialogs.length - 1] !== dialog) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
      if (event.key !== 'Tab') return;
      const controls = focusable();
      const first = controls[0];
      const last = controls.at(-1);
      if (!first) {
        event.preventDefault();
        heading.focus();
      } else if (event.shiftKey && (document.activeElement === heading || document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    const initial = !focusTitle && focusable().find(element =>
      element.matches('input, select, textarea, button') && element.closest('.ui-modal-body'));
    (initial || heading).focus({ preventScroll: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus?.();
    };
  }, [focusTitle]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 sm:p-8">
      {/* Semi-transparent backdrop — clicking it closes the modal */}
      <div
        className="ui-modal-backdrop fixed inset-0"
        aria-hidden="true"
        onClick={onClose}
      />

      {/* Panel — sits above the backdrop via relative positioning + same z-index layer */}
      <div ref={dialogRef} data-shared-modal className={`ui-modal relative z-10 my-auto flex max-h-[calc(100dvh-2rem)] w-full flex-col ${size === 'wide' ? 'max-w-xl' : 'max-w-md'}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        {/* Header */}
        <div className="ui-modal-header modal-section-header">
          <h2 ref={headingRef} id={titleId} tabIndex={-1} className="modal-section-title">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={closeDisabled}
            className="ui-icon-button modal-close"
            aria-label={t('common.close')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body — form content goes here */}
        <div className="ui-modal-body modal-section-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export default Modal;
