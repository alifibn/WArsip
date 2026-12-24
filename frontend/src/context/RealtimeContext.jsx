import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from '../lib/api';
import { useAuth } from './AuthContext';

const RealtimeContext = createContext(null);

const EMPTY_STATUS = {
  status: 'disconnected',
  qr: null,
  user: null,
  connectedAt: null,
  lastError: null,
};

export function RealtimeProvider({ children }) {
  const { admin, loading } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [whatsapp, setWhatsapp] = useState(EMPTY_STATUS);
  const lastStatusRef = useRef('');

  // Terapkan status hanya jika isinya berubah → UI tidak berkedip saat event beruntun.
  const applyWhatsAppStatus = useCallback((status) => {
    if (!status || typeof status !== 'object') return;
    const next = { ...EMPTY_STATUS, ...status };
    const signature = JSON.stringify(next);
    if (signature === lastStatusRef.current) return;
    lastStatusRef.current = signature;
    setWhatsapp(next);
  }, []);

  // Sinkronisasi status via REST — TIDAK pernah memicu POST /connect.
  const refreshWhatsAppStatus = useCallback(async () => {
    try {
      const response = await api.get('/whatsapp/status');
      applyWhatsAppStatus(response.data);
      return response.data;
    } catch {
      return null;
    }
  }, [applyWhatsAppStatus]);

  useEffect(() => {
    if (loading) return undefined;
    if (!admin) {
      lastStatusRef.current = '';
      setSocket(null);
      setConnected(false);
      setWhatsapp(EMPTY_STATUS);
      return undefined;
    }

    let cancelled = false;
    const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;
    const socketPath = import.meta.env.VITE_SOCKET_PATH || '/socket.io';
    const instance = io(socketUrl, {
      path: socketPath,
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnectionDelay: 800,
      reconnectionDelayMax: 6000,
    });

    instance.on('connect', () => {
      if (!cancelled) setConnected(true);
    });
    instance.on('disconnect', () => {
      if (!cancelled) setConnected(false);
    });
    instance.on('connect_error', () => {
      if (!cancelled) setConnected(false);
    });
    instance.on('whatsapp:status', (status) => {
      if (!cancelled) applyWhatsAppStatus(status);
    });
    setSocket(instance);

    // Sinkronisasi awal cukup GET status. Refresh halaman / buka tab baru TIDAK
    // pernah memanggil connectWhatsApp() di backend.
    refreshWhatsAppStatus();

    return () => {
      cancelled = true;
      instance.removeAllListeners();
      instance.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [admin, loading, applyWhatsAppStatus, refreshWhatsAppStatus]);

  return (
    <RealtimeContext.Provider
      value={{
        socket,
        connected,
        whatsapp,
        setWhatsapp: applyWhatsAppStatus,
        applyWhatsAppStatus,
        refreshWhatsAppStatus,
      }}
    >
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  const context = useContext(RealtimeContext);
  if (!context) throw new Error('useRealtime harus dipakai di dalam RealtimeProvider');
  return context;
}

/** Berlangganan event Socket.IO dengan cleanup otomatis. */
export function useSocketEvent(event, handler) {
  const { socket } = useRealtime();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!socket || !event) return undefined;
    const listener = (payload) => handlerRef.current?.(payload);
    socket.on(event, listener);
    return () => socket.off(event, listener);
  }, [socket, event]);
}

/** Debounce refresh data saat event realtime terjadi. */
export function useLiveRefresh(events, refresh, delay = 450) {
  const { socket } = useRealtime();
  const timer = useRef(null);
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    if (!socket) return undefined;
    const listener = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => refreshRef.current?.({ silent: true }), delay);
    };
    for (const event of events) socket.on(event, listener);
    return () => {
      clearTimeout(timer.current);
      for (const event of events) socket.off(event, listener);
    };
  }, [socket, events.join('|'), delay]);
}
