import { createContext, useContext, useEffect, useRef, useState } from 'react';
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
  const statusFetched = useRef(false);

  useEffect(() => {
    if (loading) return undefined;
    if (!admin) {
      setSocket(null);
      setConnected(false);
      return undefined;
    }

    const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;
    const instance = io(socketUrl, {
      path: '/socket.io',
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

    instance.on('connect', () => setConnected(true));
    instance.on('disconnect', () => setConnected(false));
    instance.on('whatsapp:status', (status) => setWhatsapp({ ...EMPTY_STATUS, ...status }));
    instance.on('connect_error', () => setConnected(false));
    setSocket(instance);

    if (!statusFetched.current) {
      statusFetched.current = true;
      api
        .get('/whatsapp/status')
        .then((response) => setWhatsapp({ ...EMPTY_STATUS, ...response.data }))
        .catch(() => {});
    }

    return () => {
      instance.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [admin, loading]);

  return (
    <RealtimeContext.Provider value={{ socket, connected, whatsapp, setWhatsapp }}>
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
