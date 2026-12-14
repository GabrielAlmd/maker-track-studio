import { useBlocker } from 'react-router-dom';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import api from '../services/api';
import { getDesktopApp } from '../platform/runtime';
import { DraftContext } from './context';
import { pruneDrafts } from './storage';

export default function DraftProvider({ children }) {
  const { t } = useTranslation();
  const [scope, setScope] = useState();
  const guards = useRef(new Set());
  const checkpoints = useRef(new Map());
  const request = useRef(0);
  const currentScope = useRef(null);
  const lastDirty = useRef(false);
  const invalidate = useCallback(() => { request.current++; }, []);
  const refresh = useCallback(async (replacement = false) => {
    const generation = ++request.current;
    try {
      const { data } = await api.get('/workflow-draft-scope', { localizedError: true });
      const next = typeof data?.scope === 'string' && /^[0-9a-f-]{36}$/i.test(data.scope) ? data.scope : null;
      if (generation === request.current) {
        const previous = currentScope.current;
        setScope(next);
        currentScope.current = next;
        try {
          if (next) {
            const rejected = pruneDrafts(next, replacement === true && previous !== next ? previous : undefined);
            for (const reason of rejected) toast(t(`drafts.${reason}`));
          }
        } catch {
          // Storage can be disabled independently of the backend.
        }
      }
      return next;
    } catch {
      if (generation === request.current) setScope(previous => previous ?? null);
      // Keep in-memory safeguards active when the backend or storage is unavailable.
    }
  }, [t]);
  const hasChanges = useCallback(() => [...guards.current].some(guard => guard.current.dirty || guard.current.busy), []);
  const notify = useCallback(() => {
    const dirty = hasChanges();
    if (lastDirty.current === dirty) return;
    lastDirty.current = dirty;
    getDesktopApp()?.SetWorkflowDraftDirty?.(dirty)?.catch?.(() => {});
  }, [hasChanges]);
  const register = useCallback(guard => {
    guards.current.add(guard);
    notify();
    return () => {
      guards.current.delete(guard);
      notify();
    };
  }, [notify]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search) && hasChanges());
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    const busy = [...guards.current].some(guard => guard.current.busy);
    if (!busy && window.confirm(t('drafts.leave'))) blocker.proceed();
    else blocker.reset();
  }, [blocker, t]);
  useEffect(() => {
    const beforeUnload = event => {
      if (!hasChanges()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('focus', refresh);
    window.addEventListener('maker-track-draft-scope-changed', refresh);
    refresh();
    return () => {
      invalidate();
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('maker-track-draft-scope-changed', refresh);
    };
  }, [hasChanges, invalidate, refresh]);
  return <DraftContext.Provider value={{ scope, register, notify, refresh, checkpoints: checkpoints.current }}>{children}</DraftContext.Provider>;
}
