import { useCallback, useEffect, useRef, useState } from 'react';
import { getDesktopApp } from '../platform/runtime';
import { UpdateContext } from '../platform/updateState';

export default function SoftwareUpdateProvider({ children }) {
  const app = getDesktopApp();
  const [status, setStatus] = useState(null);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    if (!app?.GetUpdateStatus) return;
    const id = ++generation.current;
    try {
      const next = await app.GetUpdateStatus();
      if (id === generation.current) setStatus(next);
    } catch {
      if (id === generation.current) setStatus({ phase: 'unavailable' });
    }
  }, [app]);
  const invalidate = useCallback(() => { generation.current++; }, []);
  useEffect(() => {
    if (!app?.GetUpdateStatus) return;
    let active = true;
    let timer;
    const poll = async () => {
      await refresh();
      if (active) timer = setTimeout(poll, 1200);
    };
    poll();
    return () => { active = false; invalidate(); clearTimeout(timer); };
  }, [app, refresh, invalidate]);
  return <UpdateContext.Provider value={{ app, status, refresh }}>{children}</UpdateContext.Provider>;
}
