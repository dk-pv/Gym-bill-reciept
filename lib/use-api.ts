'use client';

import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from './api/client';

/**
 * Loads data in the browser. `key` identifies the request: when it changes the load
 * runs again (the previous data stays visible meanwhile, which suits pagination).
 */
export function useApi<T>(load: () => Promise<T>, key: string) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{ for?: string; data?: T; error?: string }>({});
  const current = `${key}#${version}`;
  // Stable, so effects can depend on it (a new function each render restarted their timers).
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let live = true;
    load().then(
      (data) => live && setState({ for: current, data }),
      (e: unknown) => live && setState((s) => ({ for: current, data: s.data, error: errorMessage(e) })),
    );
    return () => {
      live = false;
    };
    // `current` captures everything the request depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  return {
    data: state.data,
    error: state.for === current ? state.error : undefined,
    loading: state.for !== current,
    reload,
  };
}
