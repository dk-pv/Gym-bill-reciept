/**
 * Lightweight browser performance marks for measuring auth, startup, and logout transitions.
 * Zero PII or credentials are ever recorded. Logs concise summaries in development only.
 */
const PREFIX = 'bnb:';

export function perfMark(name: string): void {
  if (typeof performance === 'undefined' || typeof performance.mark !== 'function') return;
  try {
    performance.mark(`${PREFIX}${name}`);
  } catch {
    // Ignore unsupported or cleared mark errors.
  }
}

export function perfMeasure(name: string, startMark: string, endMark?: string): number | null {
  if (
    typeof performance === 'undefined' ||
    typeof performance.measure !== 'function' ||
    typeof performance.getEntriesByName !== 'function'
  ) {
    return null;
  }
  try {
    const start = `${PREFIX}${startMark}`;
    if (!performance.getEntriesByName(start, 'mark').length) return null;
    const end = endMark ? `${PREFIX}${endMark}` : undefined;
    if (end && !performance.getEntriesByName(end, 'mark').length) return null;
    const entry = performance.measure(`${PREFIX}${name}`, start, end);
    if (process.env.NODE_ENV === 'development' && typeof console !== 'undefined') {
      console.debug(`[bnb-perf] ${name}: ${entry.duration.toFixed(1)}ms`);
    }
    return entry.duration;
  } catch {
    return null;
  }
}
