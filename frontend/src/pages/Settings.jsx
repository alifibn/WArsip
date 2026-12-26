import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, SlidersHorizontal, UserRound, Users } from 'lucide-react';
import { AppearancePanel } from '../components/settings/AppearancePanel';
import { BotSettings } from '../components/settings/BotSettings';
import { CategoryManager } from '../components/settings/CategoryManager';
import { CompanyManager } from '../components/settings/CompanyManager';
import { SecurityPanel } from '../components/settings/SecurityPanel';
import { SystemStatus } from '../components/settings/SystemStatus';
import { UserManager } from '../components/settings/UserManager';
import { WhatsAppWhitelistManager } from '../components/settings/WhatsAppWhitelistManager';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../context/AuthContext';
import { cn } from '../lib/cn';

const TABS = [
  { id: 'umum', label: 'Umum', icon: SlidersHorizontal },
  { id: 'users', label: 'Manajemen User', icon: Users },
  { id: 'whitelist', label: 'Whitelist WhatsApp', icon: ShieldCheck },
];

/** Pengaturan sistem global — hanya untuk admin (dijaga AdminRoute). */
export default function SettingsPage() {
  const { displayName, admin } = useAuth();
  const [tab, setTab] = useState('umum');

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Sistem"
        title="Pengaturan"
        description="Kelola perusahaan, kategori, user & whitelist WhatsApp, perilaku bot, keamanan akun, tema tampilan, dan kesehatan layanan WArsip."
        actions={
          <Link
            to="/account"
            className="inline-flex items-center gap-2 rounded-field border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
          >
            <UserRound size={14} className="text-faint" />
            {displayName || admin?.username || 'Akun saya'}
          </Link>
        }
      />

      <div className="flex flex-wrap gap-1.5">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={cn(
              'inline-flex h-9 items-center gap-2 rounded-field border px-3 text-xs font-medium transition-colors',
              tab === item.id
                ? 'border-accent/40 bg-accent-soft text-accent'
                : 'border-line bg-surface text-muted hover:bg-surface-muted hover:text-ink',
            )}
          >
            <item.icon size={14} />
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'users' ? <UserManager /> : null}
      {tab === 'whitelist' ? <WhatsAppWhitelistManager /> : null}

      {tab === 'umum' ? (
        <div className="grid gap-4 xl:grid-cols-[1.45fr_0.75fr]">
          <div className="space-y-4">
            <CompanyManager />
            <CategoryManager />
            <BotSettings />
          </div>
          <div className="space-y-4">
            <SecurityPanel />
            <AppearancePanel />
            <SystemStatus />
          </div>
        </div>
      ) : null}
    </div>
  );
}


