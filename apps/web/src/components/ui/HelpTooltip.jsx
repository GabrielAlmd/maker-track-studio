import { useId, useLayoutEffect, useRef, useState } from 'react';
import { CircleHelp, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ContextualHelp } from '../../help/HelpCenter';

const gutter = 12;

export default function HelpTooltip({ label, children, topic, variant = 'tooltip' }) {
  const { t } = useTranslation();
  const id = useId();
  const anchor = useRef(null);
  const trigger = useRef(null);
  const panel = useRef(null);
  const closeButton = useRef(null);
  const hovered = useRef(false);
  const [mode, setMode] = useState(null);
  const [articleOpen, setArticleOpen] = useState(false);
  function openArticle() {
    trigger.current.focus({ preventScroll: true });
    setMode(null);
    setArticleOpen(true);
  }
  const rich = variant === 'popover';
  const open = mode !== null;
  const title = topic ? t(`helpTopics.${topic}.title`) : label;
  const content = topic ? t(`helpTopics.${topic}.body`) : children;

  useLayoutEffect(() => {
    if (!open) return;
    const button = trigger.current;
    const overlay = panel.current;
    const modal = button.closest('[data-shared-modal]');
    function position(event) {
      if (event?.target instanceof Node && overlay.contains(event.target)) return;
      const rect = button.getBoundingClientRect();
      const width = Math.max(0, Math.min(320, window.innerWidth - 2 * gutter));
      const above = Math.max(0, rect.top - gutter);
      const below = Math.max(0, window.innerHeight - rect.bottom - gutter);
      overlay.style.width = `${width}px`;
      overlay.style.left = `${Math.max(gutter, Math.min(rect.left, window.innerWidth - width - gutter))}px`;
      const placeBelow = below >= overlay.scrollHeight || below >= above;
      overlay.style.maxHeight = `${placeBelow ? below : above}px`;
      overlay.style.top = `${placeBelow ? rect.bottom : rect.top - overlay.offsetHeight}px`;
    }
    function onKeyDown(event) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const dialogs = document.querySelectorAll('[data-shared-modal]');
      if ((dialogs[dialogs.length - 1] ?? null) !== modal) return;
      event.preventDefault();
      setMode(null);
      if (rich) button.focus({ preventScroll: true });
    }
    function onPointerDown(event) {
      if (!anchor.current.contains(event.target)) setMode(null);
    }
    position();
    if (rich) closeButton.current.focus({ preventScroll: true });
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) setMode(null);
    });
    observer?.observe(button);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open, rich, content]);

  return <span ref={anchor} data-help-topic={topic}
    onPointerEnter={event => {
      if (articleOpen || rich || event.pointerType !== 'mouse') return;
      hovered.current = true;
      setMode(current => current ?? 'hover');
    }}
    onPointerLeave={() => {
      hovered.current = false;
      if (document.activeElement !== trigger.current) setMode(current => current === 'hover' ? null : current);
    }}
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) {
        setMode(current => current && hovered.current ? 'hover' : null);
      }
    }}>
    <button
      ref={trigger}
      type="button"
      aria-label={t('common.helpFor', { label: label ?? title })}
      aria-describedby={!rich ? id : undefined}
      aria-haspopup={rich || topic ? 'dialog' : undefined}
      aria-controls={rich && open ? id : undefined}
      aria-expanded={rich ? open : undefined}
      onFocus={event => {
        if (!articleOpen && !rich && event.currentTarget.matches(':focus-visible')) setMode(current => current ?? 'focus');
      }}
      onClick={() => topic && !rich ? openArticle() : setMode(current => current === 'activated' ? null : 'activated')}
      className="ui-icon-button ml-2 inline-flex min-h-6 min-w-6 items-center justify-center align-middle rounded-full"
    >
      <CircleHelp className="h-4 w-4" aria-hidden="true" />
    </button>
    {rich ? open && <span ref={panel} id={id} role="dialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
      className="ui-help-popover fixed z-[60] block overflow-auto overscroll-contain p-3 text-sm font-normal">
      <span className="flex items-start justify-between gap-2">
        <span id={`${id}-title`} className="font-semibold">{title}</span>
        <button ref={closeButton} type="button" className="ui-icon-button inline-flex min-h-6 min-w-6 items-center justify-center rounded-full"
          aria-label={t('common.close')} onClick={() => {
            trigger.current.focus({ preventScroll: true });
            setMode(null);
          }}><X className="h-4 w-4" aria-hidden="true" /></button>
      </span>
      <span id={`${id}-description`} className="mt-1 block whitespace-pre-line">{content}</span>
      {topic && <button type="button" className="mt-2 ui-text-primary-action underline" onClick={openArticle}>{t('help.readArticle')}</button>}
    </span> : <span ref={panel} id={id} role="tooltip" hidden={!open}
      className="ui-tooltip fixed z-[60] overflow-auto overscroll-contain px-3 py-2 text-sm font-normal">
      {content}
    </span>}
    {articleOpen && <ContextualHelp topic={topic} onClose={() => setArticleOpen(false)} />}
  </span>;
}
