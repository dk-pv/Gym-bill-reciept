'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage, isAbortError } from './api/client';

/**
 * Loads data in the browser. `key` identifies the request: when it changes the previous
 * request is aborted cleanly and the new load runs (keeping previous data visible meanwhile,
 * which suits search and pagination without flashing empty screens).
 */
export function useApi<T>(load: (signal: AbortSignal) => Promise<T>, key: string) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{ for?: string; data?: T; error?: string }>({});
  const current = `${key}#${version}`;
  const currentRef = useRef(current);
  useEffect(() => {
    currentRef.current = current;
  }, [current]);
  // Stable, so effects can depend on it (a new function each render restarted their timers).
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  // Lets mutations that already return the updated resource apply it without a redundant GET.
  const setData = useCallback(
    (next: T) => setState({ for: currentRef.current, data: next }),
    [],
  );

  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => {
        if (!live || controller.signal.aborted) return;
        setState({ for: current, data });
      },
      (e: unknown) => {
        if (!live || controller.signal.aborted || isAbortError(e)) return;
        setState((s) => ({ for: current, data: s.data, error: errorMessage(e) }));
      },
    );
    return () => {
      live = false;
      controller.abort();
    };
    // `current` captures everything the request depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  return {
    data: state.data,
    error: state.for === current ? state.error : undefined,
    loading: state.for !== current,
    reload,
    setData,
  };
}
