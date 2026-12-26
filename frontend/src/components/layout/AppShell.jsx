import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { cn } from '../../lib/cn';
import { WhatsAppOnboardingModal } from '../account/WhatsAppOnboardingModal';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

export function AppShell() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('warsip-sidebar') === 'collapsed';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    try {
      localStorage.setItem('warsip-sidebar', collapsed ? 'collapsed' : 'expanded');
    } catch {
      /* abaikan */
    }
  }, [collapsed]);

  return (
    <div className="min-h-screen bg-bg text-ink">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((value) => !value)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div className={cn('transition-[padding] duration-200', collapsed ? 'lg:pl-[78px]' : 'lg:pl-[262px]')}>
        <Topbar onOpenMobile={() => setMobileOpen(true)} />
        <main className="mx-auto w-full max-w-[1440px] px-4 pb-16 pt-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
      {/* Arahan opsional: hanya tampil bila akun belum punya nomor WhatsApp */}
      <WhatsAppOnboardingModal />
    </div>
  );
}
