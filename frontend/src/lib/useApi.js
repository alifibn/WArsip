import { useCallback, useEffect, useRef, useState } from 'react';
import { api, apiError } from './api';

/**
 * Fetch GET sederhana dengan loading, error, dan refresh (silent optional).
 * `url` boleh null untuk menunda request.
 */
export function useApiQuery(url, { enabled = true, initialData = null } = {}) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(Boolean(enabled && url));
  const [error, setError] = useState(null);
  const requestId = useRef(0);

  const refresh = useCallback(
    async ({ silent = false } = {}) => {
      if (!url) return null;
      const currentRequest = ++requestId.current;
      if (!silent) setLoading(true);
      try {
        const response = await api.get(url);
        if (currentRequest === requestId.current) {
          setData(response.data);
          setError(null);
        }
        return response.data;
      } catch (err) {
        if (currentRequest === requestId.current) setError(apiError(err));
        return null;
      } finally {
        if (currentRequest === requestId.current) setLoading(false);
      }
    },
    [url],
  );

  useEffect(() => {
    if (!enabled || !url) {
      setLoading(false);
      return;
    }
    refresh();
  }, [enabled, url, refresh]);

  return { data, loading, error, refresh, setData };
}

export function useDebouncedValue(value, delay = 320) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
