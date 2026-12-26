import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { FullScreenLoader } from '../ui/PageLoader';

export function ProtectedRoute({ children }) {
  const { admin, loading } = useAuth();
  const location = useLocation();

  if (loading) return <FullScreenLoader />;
  if (!admin) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

/**
 * Halaman khusus admin (mis. /whatsapp, /pengaturan).
 * User biasa diarahkan ke `redirectTo`; API juga menolak dengan 403.
 */
export function AdminRoute({ children, redirectTo = '/dashboard' }) {
  const { admin, isAdmin, loading } = useAuth();
  const location = useLocation();

  if (loading) return <FullScreenLoader />;
  if (!admin) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!isAdmin) return <Navigate to={redirectTo} replace />;
  return children;
}

