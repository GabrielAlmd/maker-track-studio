const prefix = 'maker-track:workflow-draft:';
const version = 1;
const ttl = 7 * 24 * 60 * 60 * 1000;
const maxLength = 512 * 1024;

function scopePrefix(scope) {
  return `${prefix}${scope}:`;
}

export function draftKey(scope, editor) {
  return scopePrefix(scope) + JSON.stringify(editor);
}

function inspectDraft(key) {
  const raw = localStorage.getItem(key);
  if (!raw) return {};
  if (raw.length > maxLength) return { rejected: 'incompatible' };
  let draft;
  try { draft = JSON.parse(raw); } catch { return { rejected: 'incompatible' }; }
  if (draft?.version !== version || !isObject(draft.base) || !isObject(draft.values)) {
    return { rejected: 'incompatible' };
  }
  return draft.expires > Date.now() ? { draft } : { rejected: 'expired' };
}

export function readDraft(key) {
  return inspectDraft(key).draft ?? null;
}

export function writeDraft(key, draft) {
  const raw = JSON.stringify({ ...draft, version, expires: Date.now() + ttl });
  if (raw.length > maxLength) throw new Error('Draft exceeds storage limit');
  localStorage.setItem(key, raw);
}

export function pruneDrafts(scope, replacedScope) {
  const rejected = new Set();
  for (const key of Object.keys(localStorage).filter(key => key.startsWith(prefix))) {
    const draft = inspectDraft(key);
    if (draft.rejected && key.startsWith(scopePrefix(scope))) rejected.add(draft.rejected);
    if (draft.rejected || (replacedScope && key.startsWith(scopePrefix(replacedScope)))) localStorage.removeItem(key);
  }
  return rejected;
}

const isObject = value => value && typeof value === 'object' && !Array.isArray(value);

export const serialize = value => JSON.stringify(value);

// Form collections may reorder, remove, or replace rows. Treat them as one
// value so edits against changed row identities are never overlaid by index.
export function mergeDraft(base, draft, latest) {
  if (serialize(draft) === serialize(base)) return { value: latest };
  if (serialize(latest) === serialize(base) || serialize(latest) === serialize(draft)) return { value: draft };
  if (![base, draft, latest].every(isObject)) return { conflict: true };
  const entries = [];
  for (const key of new Set([...Object.keys(base), ...Object.keys(draft), ...Object.keys(latest)])) {
    const result = mergeDraft(base[key], draft[key], latest[key]);
    if (result.conflict) return result;
    if (result.value !== undefined) entries.push([key, result.value]);
  }
  return { value: Object.fromEntries(entries) };
}

export function readAttempt(attempt) {
  if (typeof attempt?.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(attempt.id)) return null;
  try {
    const args = JSON.parse(attempt.signature);
    return Array.isArray(args) ? { id: attempt.id, args } : null;
  } catch {
    return null;
  }
}
