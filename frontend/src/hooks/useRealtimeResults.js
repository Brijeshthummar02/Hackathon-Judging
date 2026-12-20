/**
 * useRealtimeResults — WebSocket hook for live admin results.
 *
 * Connects to ws://<backend>/ws/admin/results?token=<jwt>
 * Receives { type: "results_update", data: [...] } messages.
 * Falls back to HTTP polling if WebSocket fails/disconnects.
 *
 * Features:
 * - Auto-reconnect with exponential backoff (1s → 2s → 4s … capped at 30s)
 * - Heartbeat ping every 30s to keep connection alive
 * - Deduplication via JSON hash (no re-render if data unchanged)
 * - Graceful fallback to polling when WS is unavailable
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '@/context/AuthContext';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8000';
const WS_URL = BACKEND_URL.replace(/^http/, 'ws');

const MAX_RECONNECT_DELAY = 30000;
const MAX_RECONNECT_ATTEMPTS = 10;
const HEARTBEAT_INTERVAL = 30000;
const FALLBACK_POLL_INTERVAL = 15000; // slower poll as fallback only

export function useRealtimeResults({ onUpdate } = {}) {
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);

  const wsRef = useRef(null);
  const reconnectDelay = useRef(1000);
  const reconnectAttempts = useRef(0);
  const reconnectTimer = useRef(null);
  const heartbeatTimer = useRef(null);
  const mountedRef = useRef(true);
  const hashRef = useRef(null);
  const fallbackTimer = useRef(null);
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  // Hash-based change detection
  const updateResults = useCallback((data) => {
    const newHash = JSON.stringify(data);
    if (newHash === hashRef.current) return; // no change
    hashRef.current = newHash;
    if (mountedRef.current) {
      setResults(data);
      setLoading(false);
      onUpdateRef.current?.(data);
    }
  }, []);

  // Fetch via HTTP (fallback)
  const fetchViaHTTP = useCallback(async () => {
    try {
      const res = await api.get('/admin/results');
      updateResults(res.data);
    } catch (err) {
      console.error('[useRealtimeResults] HTTP fallback error:', err);
    }
  }, [updateResults]);

  // Start fallback polling (only when WS is down)
  const startFallbackPolling = useCallback(() => {
    stopFallbackPolling();
    // Initial fetch immediately
    fetchViaHTTP();
    fallbackTimer.current = setInterval(fetchViaHTTP, FALLBACK_POLL_INTERVAL);
  }, [fetchViaHTTP]);

  const stopFallbackPolling = useCallback(() => {
    if (fallbackTimer.current) {
      clearInterval(fallbackTimer.current);
      fallbackTimer.current = null;
    }
  }, []);

  // Connect to WebSocket
  const connect = useCallback(() => {
    if (!mountedRef.current) return;

    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const token = localStorage.getItem('token');
    if (!token) {
      startFallbackPolling();
      setLoading(false);
      return;
    }

    try {
      const ws = new WebSocket(`${WS_URL}/ws/admin/results?token=${token}`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current) return;
        setConnected(true);
        setLoading(false);
        reconnectAttempts.current = 0;
        reconnectDelay.current = 1000; // reset backoff
        stopFallbackPolling(); // WS is up, stop polling

        // Start heartbeat
        heartbeatTimer.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send('ping');
          }
        }, HEARTBEAT_INTERVAL);
      };

      ws.onmessage = (event) => {
        if (!mountedRef.current) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'results_update' && msg.data) {
            updateResults(msg.data);
          }
          // pong messages are silently ignored
        } catch (e) {
          console.error('[useRealtimeResults] Parse error:', e);
        }
      };

      ws.onclose = (event) => {
        if (!mountedRef.current) return;
        setConnected(false);
        cleanup();

        // Stop retrying when auth is invalid/forbidden.
        if (event?.code === 4001 || event?.code === 4003) {
          setLoading(false);
          startFallbackPolling();
          return;
        }

        // Start fallback polling while reconnecting
        startFallbackPolling();

        if (reconnectAttempts.current >= MAX_RECONNECT_ATTEMPTS) {
          setLoading(false);
          return;
        }

        // Schedule reconnect with exponential backoff
        const delay = reconnectDelay.current;
        reconnectDelay.current = Math.min(delay * 2, MAX_RECONNECT_DELAY);
        reconnectAttempts.current += 1;
        reconnectTimer.current = setTimeout(connect, delay);
      };

      ws.onerror = (err) => {
        console.error('[useRealtimeResults] WebSocket error:', err);
        ws.close();
      };
    } catch (err) {
      console.error('[useRealtimeResults] Failed to create WebSocket:', err);
      startFallbackPolling();
      setLoading(false);
    }
  }, [updateResults, startFallbackPolling, stopFallbackPolling]);

  const cleanup = useCallback(() => {
    if (heartbeatTimer.current) {
      clearInterval(heartbeatTimer.current);
      heartbeatTimer.current = null;
    }
  }, []);

  // Lifecycle
  useEffect(() => {
    mountedRef.current = true;
    connect();

    return () => {
      mountedRef.current = false;
      cleanup();
      stopFallbackPolling();
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
      }
      if (wsRef.current) {
        wsRef.current.onclose = null; // prevent reconnect on unmount
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect, cleanup, stopFallbackPolling]);

  // Manual refetch (force HTTP)
  const refetch = useCallback(() => fetchViaHTTP(), [fetchViaHTTP]);

  return { results, loading, connected, refetch };
}

export default useRealtimeResults;
