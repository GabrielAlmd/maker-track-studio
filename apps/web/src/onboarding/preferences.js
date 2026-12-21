import { useContext, useState } from 'react';
import { DraftContext } from '../drafts/context';

const STORAGE_KEY = 'maker-track-studio-onboarding';
const empty = { dismissed: false, reviewed: false };

function read(scope) {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (scope && stored?.scope === scope) return { dismissed: stored.dismissed === true, reviewed: stored.reviewed === true };
  } catch { /* Optional browser storage. */ }
  return empty;
}

export function useOnboardingPreference() {
  const scope = useContext(DraftContext)?.scope;
  const [session, setSession] = useState(null);
  const preference = session && session.scope === scope ? session : read(scope);
  function update(changes) {
    const next = { ...preference, ...changes, scope };
    setSession(next);
    try {
      if (scope) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch { /* Keep the current session usable. */ }
  }
  function reset() {
    setSession({ ...empty, scope });
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* Optional storage. */ }
  }
  return { scope, preference, update, reset };
}
