import { createContext, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    let alive = true;
    api
      .get('/auth/me')
      .then((response) => {
        if (alive) setAdmin(response.data.admin);
      })
      .catch(() => {
        if (alive) setAdmin(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const handleUnauthorized = () => {
      setAdmin(null);
      navigate('/login', { replace: true });
    };
    window.addEventListener('warsip:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('warsip:unauthorized', handleUnauthorized);
  }, [navigate]);

  const login = async (username, password) => {
    const { data } = await api.post('/auth/login', { username, password });
    setAdmin(data.admin);
    return data.admin;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setAdmin(null);
      navigate('/login', { replace: true });
    }
  };

  // Role dibaca ulang dari backend pada setiap /auth/me & login.
  const isAdmin = admin?.role === 'admin';
  const displayName = admin?.fullName || admin?.username || '';

  return (
    <AuthContext.Provider
      value={{ admin, user: admin, isAdmin, displayName, role: admin?.role || null, loading, login, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth harus dipakai di dalam AuthProvider');
  return context;
}
