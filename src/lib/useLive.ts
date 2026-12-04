import { useEffect, useRef } from 'react';

// Re-run a screen's load function when the tab regains focus and every 30s while visible.
export function useLiveReload(reload: () => void) {
  const ref = useRef(reload);
  ref.current = reload;
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') ref.current(); };
    document.addEventListener('visibilitychange', tick);
    const t = setInterval(tick, 30000);
    return () => { document.removeEventListener('visibilitychange', tick); clearInterval(t); };
  }, []);
}
