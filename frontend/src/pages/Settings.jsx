import { AppearancePanel } from '../components/settings/AppearancePanel';
import { BotSettings } from '../components/settings/BotSettings';
import { CategoryManager } from '../components/settings/CategoryManager';
import { CompanyManager } from '../components/settings/CompanyManager';
import { SecurityPanel } from '../components/settings/SecurityPanel';
import { SystemStatus } from '../components/settings/SystemStatus';
import { PageHeader } from '../components/ui/PageHeader';

export default function SettingsPage() {
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Sistem"
        title="Pengaturan"
        description="Kelola perusahaan, kategori, perilaku bot WhatsApp, keamanan akun, tema tampilan, dan pantau kesehatan layanan WArsip."
        actions={
          <span className="hidden items-center gap-1.5 rounded-field border border-line bg-surface px-3 py-2 font-mono text-[9px] uppercase tracking-[0.14em] text-faint sm:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            local-first · v1.1
          </span>
        }
      />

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
    </div>
  );
}
