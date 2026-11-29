import newOperationID from '../utils/operationID';
import { useFormState } from 'react-hook-form';
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DraftContext } from './context';
import { draftKey, mergeDraft, readDraft, serialize, writeDraft } from './storage';

export default function useWorkflowDraft({ editor, revision = 0, base, values, restore, enabled = true, busy = false, mayStore, mayMerge, dirty: formDirty }) {
  const { t } = useTranslation();
  const context = useContext(DraftContext);
  const scope = useRef(null);
  const storeChanged = enabled && Boolean(scope.current && context?.scope && scope.current !== context.scope);
  const key = enabled && editor && !storeChanged ? draftKey(context?.scope, editor) : null;
  const persistent = Boolean(key && context?.scope);
  useLayoutEffect(() => {
    if (enabled && !scope.current && context?.scope) scope.current = context.scope;
  }, [enabled, context?.scope]);
  const checkpoints = context?.checkpoints;
  const [loaded, setLoaded] = useState(null);
  const [active, setActive] = useState(null);
  const [problem, setProblem] = useState(null);
  const [checking, setChecking] = useState(false);
  const latest = useRef(null);
  const ownership = useRef(null);
  const id = useRef(null);
  const attempt = useRef(null);
  const guard = useRef({ dirty: false, busy: false });
  const dirty = enabled && (formDirty ?? (base !== undefined && serialize(base) !== serialize(values)));
  const pending = loaded?.key === key && loaded?.revision === revision ? loaded.draft : null;
  const stored = key && active?.key === key;
  const register = context?.register;

  useLayoutEffect(() => {
    guard.current = { dirty, busy: busy || checking };
    context?.notify?.();
    latest.current = { base, values, revision };
  });
  useLayoutEffect(() => enabled ? register?.(guard) : undefined, [enabled, register]);

  useEffect(() => {
    if (!key) return;
    let draft = checkpoints?.get(key);
    try {
      if (persistent) {
        const local = readDraft(key);
        if (!draft) draft = local;
        ownership.current = { key, stamp: local?.stamp };
        id.current = local?.id ?? null;
      }
    } catch {
      setProblem({ key, message: 'drafts.unavailable' });
    }
    setLoaded({ key, revision, draft });
  }, [key, persistent, revision, checkpoints]);

  function ownsLocalDraft() {
    return ownership.current?.key === key && ownership.current.stamp === readDraft(key)?.stamp;
  }

  function saveLocal(snapshot) {
    if (mayStore && !mayStore(snapshot.values, attempt.current)) throw new Error('drafts.privateURL');
    if (!ownsLocalDraft()) throw new Error('Draft changed in another editor');
    const stamp = newOperationID();
    id.current ??= newOperationID();
    writeDraft(key, { ...snapshot, id: id.current, stamp, attempt: attempt.current });
    ownership.current = { key, stamp };
  }

  const fingerprint = serialize(values);
  useEffect(() => {
    if (!persistent || !stored || pending || !active) return;
    if (fingerprint === active.fingerprint) return;
    try {
      saveLocal(latest.current);
      setActive({ key, fingerprint });
      setProblem(null);
    } catch (failure) {
      setProblem({ key, message: failure.message === 'drafts.privateURL' ? 'drafts.privateURL' : 'drafts.unavailable' });
    }
    // saveLocal uses this editor's storage key and the ref for ownership.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persistent, stored, pending, active, key, fingerprint]);

  function clear({ keepAttempt = false } = {}) {
    checkpoints?.delete(key);
    if (!keepAttempt) attempt.current = null;
    id.current = null;
    try {
      if (persistent && ownsLocalDraft()) {
        localStorage.removeItem(key);
        ownership.current = { key };
      }
      setProblem(null);
    } catch {
      setProblem({ key, message: 'drafts.unavailable' });
    }
    setActive(null);
    setLoaded({ key, revision, draft: null });
  }

  function saved() {
    guard.current = { dirty: false, busy: false };
    context?.notify?.();
    clear();
  }

  function confirmLeave() {
    return !guard.current.busy && (!guard.current.dirty || window.confirm(t('drafts.leave')));
  }

  async function keep() {
    if (!persistent || !dirty || pending || busy || checking) return;
    if (!window.confirm(t('drafts.privacy'))) return;
    setChecking(true);
    try {
      if (await context.refresh() !== context.scope) throw new Error('Draft store changed');
      saveLocal(latest.current);
      setActive({ key, fingerprint: serialize(latest.current.values) });
      setProblem(null);
    } catch (failure) {
      setProblem({ key, message: failure.message === 'drafts.privateURL' ? 'drafts.privateURL' : 'drafts.unavailable' });
    } finally {
      setChecking(false);
    }
  }

  async function recover() {
    if (!pending || busy || checking) return;
    setChecking(true);
    try {
      if (persistent && await context.refresh() !== context.scope) throw new Error('Draft store changed');
      const current = latest.current;
      const exact = pending.revision === current.revision && serialize(pending.base) === serialize(current.base);
      const compatible = exact || !mayMerge || mayMerge(pending.base, current.base);
      const result = exact ? { value: pending.values } :
        compatible ? mergeDraft(pending.base, pending.values, current.base) : { conflict: true };
      if (result.conflict) {
        setProblem({ key, message: 'drafts.overlap' });
        return;
      }
      attempt.current = pending.attempt ?? null;
      restore(result.value);
      if (persistent && readDraft(key)) setActive({ key, fingerprint: serialize(pending.values) });
      checkpoints?.delete(key);
      setLoaded({ key, revision, draft: null });
      setProblem(null);
    } catch {
      setProblem({ key, message: 'drafts.unavailable' });
    } finally {
      setChecking(false);
    }
  }

  function reload(action) {
    if (busy || pending) return;
    if (!dirty) return action();
    if (!checkpoints) {
      if (confirmLeave()) return action();
      return;
    }
    checkpoints.set(key, { ...latest.current, attempt: attempt.current });
    return action();
  }

  function operationID(signature) {
    if (attempt.current?.signature === signature) return attempt.current.id;
    if (attempt.current) {
      setProblem({ key, message: 'drafts.retryRequired' });
      throw new Error('Resolve the previous save before changing its payload');
    }
    const operation = { signature, id: newOperationID() };
    if (persistent && stored && mayStore && !mayStore(latest.current.values, operation)) {
      setProblem({ key, message: 'drafts.privateURL' });
      throw new Error('Remove the local copy before sending the restricted request');
    }
    attempt.current = operation;
    if (persistent && stored) {
      try { saveLocal(latest.current); }
      catch {
        attempt.current = null;
        setProblem({ key, message: 'drafts.unavailable' });
        throw new Error('Unable to persist the operation identity');
      }
    }
    return operation.id;
  }

  function endFailedWrite(failure) {
    const status = failure?.response?.status;
    if (!(status >= 400 && status < 500) || status === 408 || status === 429 ||
      failure?.response?.data?.code === 'DRAFT_SCOPE_CHANGED') return;
    attempt.current = null;
    if (pending) setLoaded({ key, revision, draft: { ...pending, attempt: null } });
    const checkpoint = checkpoints?.get(key);
    if (checkpoint) checkpoints.set(key, { ...checkpoint, attempt: null });
    try {
      if (persistent && ownsLocalDraft()) {
        const local = readDraft(key);
        if (local) saveLocal(local);
      }
    } catch {
      setProblem({ key, message: 'drafts.unavailable' });
    }
  }

  return {
    saved, confirmLeave, keep, recover, reload, operationID, endFailedWrite,
    discard: () => { if (window.confirm(t('drafts.discardConfirm'))) clear(); },
    removeCopy: () => { if (window.confirm(t('drafts.removeCopyConfirm'))) clear({ keepAttempt: true }); },
    pending: Boolean(pending),
    pendingValues: pending?.values,
    previousAttempt: pending?.attempt ?? attempt.current,
    stale: Boolean(pending && (pending.revision !== revision || serialize(pending.base) !== serialize(base))),
    requestOptions: enabled && scope.current ? { headers: { 'X-Maker-Draft-Scope': scope.current }, localizedError: true } : undefined,
    waiting: storeChanged || Boolean(key && context && (context.scope === undefined || (persistent && (loaded?.key !== key || loaded?.revision !== revision)))),
    available: persistent,
    stored: Boolean(stored),
    dirty,
    busy: busy || checking,
    error: storeChanged ? 'drafts.storeChanged' : problem?.key === key ? problem.message : null,
  };
}

export function useFormDraft(form, options) {
  const { watch, reset, control } = form;
  const { defaultValues, isDirty } = useFormState({ control });
  return useWorkflowDraft({
    ...options,
    base: defaultValues,
    values: watch(),
    dirty: isDirty,
    restore: values => reset(values, { keepDefaultValues: true }),
  });
}
