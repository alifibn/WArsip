import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { RealtimeProvider } from './context/RealtimeContext';
import { AdminRoute, ProtectedRoute } from './components/layout/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';
import { AttributionLayer } from './components/layout/AttributionLayer';
import { PageLoader } from './components/ui/PageLoader';
import LoginPage from './pages/Login.jsx';
import NotFoundPage from './pages/NotFound.jsx';

const DashboardPage = lazy(() => import('./pages/Dashboard.jsx'));
const WhatsAppPage = lazy(() => import('./pages/WhatsApp.jsx'));
const ArchivePage = lazy(() => import('./pages/Archive.jsx'));
const DocumentsPage = lazy(() => import('./pages/Documents.jsx'));
const MediaPage = lazy(() => import('./pages/Media.jsx'));
const UploadPage = lazy(() => import('./pages/Upload.jsx'));
const SettingsPage = lazy(() => import('./pages/Settings.jsx'));
const AccountPage = lazy(() => import('./pages/Account.jsx'));

export default function App() {
  // Basename mengikuti `base` Vite → produksi '/app/warsip', lokal '/'.
  const basename = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '') || '/';

  return (
    <BrowserRouter basename={basename}>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <RealtimeProvider>
              <AttributionLayer />
              <Suspense fallback={<PageLoader label="Memuat halaman…" />}>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route
                    element={
                      <ProtectedRoute>
                        <AppShell />
                      </ProtectedRoute>
                    }
                  >
                    <Route index element={<Navigate to="/dashboard" replace />} />
                    <Route path="/dashboard" element={<DashboardPage />} />
                    <Route
                      path="/whatsapp"
                      element={
                        <AdminRoute>
                          <WhatsAppPage />
                        </AdminRoute>
                      }
                    />
                    <Route path="/arsip" element={<ArchivePage />} />
                    <Route path="/dokumen" element={<DocumentsPage />} />
                    <Route path="/media" element={<MediaPage />} />
                    <Route path="/unggah" element={<UploadPage />} />
                    <Route path="/account" element={<AccountPage />} />
                    <Route
                      path="/pengaturan"
                      element={
                        <AdminRoute redirectTo="/account">
                          <SettingsPage />
                        </AdminRoute>
                      }
                    />
                  </Route>
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </Suspense>
            </RealtimeProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
