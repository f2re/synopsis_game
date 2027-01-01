import { useEffect, useState } from 'react';
import { getSessionToken } from '../../api';

/** Read-only endpoint, keyed by owner or report id in the parent component. */
export function usePersonalSummary<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [request, setRequest] = useState(0);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const token = getSessionToken();
    const abort = new AbortController();
    let open = true;
    const timer = window.setTimeout(() => abort.abort(), 8000);
    load(abort.signal).then(value => {
      if (open && token === getSessionToken()) setData(value);
    }).catch(() => {
      if (open && token === getSessionToken()) setError(true);
    }).finally(() => window.clearTimeout(timer));
    return () => { open = false; window.clearTimeout(timer); abort.abort(); };
  }, [load, request]);
  return { data, error, retry: () => { setError(false); setRequest(n => n + 1); } };
}
