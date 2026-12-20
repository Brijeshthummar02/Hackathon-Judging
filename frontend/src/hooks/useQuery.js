/**
 * Lightweight SWR-like data fetching hook with:
 * - In-memory cache with TTL
 * - Stale-while-revalidate pattern
 * - Request deduplication
 * - Background refetch
 * - Smart polling with change detection
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '@/context/AuthContext';

// Global cache store (shared across all hook instances)
const cache = new Map();
const inflight = new Map(); // deduplication of in-flight requests

function getCacheEntry(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  return entry;
}

function setCacheEntry(key, data, ttl = 30000) {
  cache.set(key, {
    data,
    timestamp: Date.now(),
    ttl,
    hash: JSON.stringify(data), // for change detection
  });
}

// Invalidate cache entries by key prefix
export function invalidateCache(...prefixes) {
  for (const key of cache.keys()) {
    if (prefixes.some(p => key.startsWith(p))) {
      cache.delete(key);
    }
  }
}

// Clear entire cache
export function clearCache() {
  cache.clear();
}

/**
 * useQuery - SWR-like hook for GET requests
 * 
 * @param {string} url - API endpoint (e.g., '/admin/teams')
 * @param {object} options
 * @param {number} options.ttl - Cache TTL in ms (default 30s)
 * @param {number} options.pollInterval - Polling interval in ms (0 = disabled)
 * @param {boolean} options.enabled - Whether to fetch (default true)
 * @param {function} options.onSuccess - Callback on successful fetch
 */
export function useQuery(url, options = {}) {
  const {
    ttl = 30000,
    pollInterval = 0,
    enabled = true,
    onSuccess,
  } = options;

  const [data, setData] = useState(() => {
    // Initialize from cache if available (instant render)
    const entry = getCacheEntry(url);
    return entry ? entry.data : null;
  });
  const [loading, setLoading] = useState(() => {
    return !getCacheEntry(url);
  });
  const [error, setError] = useState(null);
  const mountedRef = useRef(true);
  const urlRef = useRef(url);
  urlRef.current = url;

  const fetchData = useCallback(async (isBackground = false) => {
    const currentUrl = urlRef.current;
    if (!currentUrl) return;

    // Deduplicate: if same request is in-flight, wait for it
    if (inflight.has(currentUrl)) {
      try {
        const result = await inflight.get(currentUrl);
        if (mountedRef.current) {
          setData(result);
          setLoading(false);
        }
      } catch (e) {
        // handled below
      }
      return;
    }

    if (!isBackground) {
      // Only show loading if no cached data
      const entry = getCacheEntry(currentUrl);
      if (!entry) setLoading(true);
    }

    const promise = api.get(currentUrl).then(res => res.data);
    inflight.set(currentUrl, promise);

    try {
      const result = await promise;

      // Change detection: only update state if data actually changed
      const entry = getCacheEntry(currentUrl);
      const newHash = JSON.stringify(result);
      const hasChanged = !entry || entry.hash !== newHash;

      setCacheEntry(currentUrl, result, ttl);

      if (mountedRef.current && hasChanged) {
        setData(result);
        onSuccess?.(result);
      }
      if (mountedRef.current) {
        setLoading(false);
        setError(null);
      }
    } catch (err) {
      if (mountedRef.current && !isBackground) {
        setError(err);
        setLoading(false);
      }
    } finally {
      inflight.delete(currentUrl);
    }
  }, [ttl, onSuccess]);

  // Initial fetch + refetch when URL changes
  useEffect(() => {
    mountedRef.current = true;
    if (!enabled) return;

    // Serve stale data instantly, then revalidate in background
    const entry = getCacheEntry(url);
    if (entry) {
      setData(entry.data);
      setLoading(false);
      // Revalidate if stale
      if (Date.now() - entry.timestamp > entry.ttl) {
        fetchData(true); // background revalidate
      }
    } else {
      fetchData(false);
    }

    return () => { mountedRef.current = false; };
  }, [url, enabled, fetchData]);

  // Smart polling with change detection
  useEffect(() => {
    if (!pollInterval || !enabled) return;
    const interval = setInterval(() => {
      fetchData(true); // always background for polls
    }, pollInterval);
    return () => clearInterval(interval);
  }, [pollInterval, enabled, fetchData]);

  const refetch = useCallback(() => {
    cache.delete(urlRef.current);
    return fetchData(false);
  }, [fetchData]);

  // Mutate cache optimistically
  const mutate = useCallback((newData) => {
    const resolved = typeof newData === 'function' ? newData(data) : newData;
    setData(resolved);
    setCacheEntry(urlRef.current, resolved, ttl);
  }, [data, ttl]);

  return { data, loading, error, refetch, mutate };
}

export default useQuery;
