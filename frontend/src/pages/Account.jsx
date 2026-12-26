import { Link } from 'react-router-dom';
import { Building2, IdCard, Settings2, ShieldCheck, UserRound } from 'lucide-react';
import { WhatsAppNumbersPanel } from '../components/account/WhatsAppNumbersPanel';
import { AppearancePanel } from '../components/settings/AppearancePanel';
import { SecurityPanel } from '../components/settings/SecurityPanel';
import { Badge } from '../components/ui/Badge';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../context/AuthContext';
import { useDirectory } from '../lib/useDirectory';

/** Kartu profil dasar (read-only) untuk halaman /account. */
function ProfileCard() {
  const { admin, isAdmin, displayName } = useAuth();
  const directory = useDirectory();
  const companies = directory.companies;

  return (
    <section className="rounded-card border border-line bg-surface p-5 shadow-soft">
      <div className="flex items-start gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-accent-soft text-accent">
          <IdCard size={16} />
        </span>
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Informasi profil</p>
          <h2 className="mt-0.5 truncate text-sm font-semibold text-ink">{displayName || admin?.username || '-'}</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Data profil dan akses perusahaan dikelola oleh Admin. Hubungi Admin bila ada perubahan.
          </p>
        </div>
      </div>

      <dl className="mt-4 grid gap-2 sm:grid-cols-2">
        <div className="rounded-field border border-line bg-surface-muted/40 px-3 py-2.5">
          <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">Nama lengkap</dt>
          <dd className="mt-0.5 truncate text-xs font-medium text-ink">{displayName || '-'}</dd>
        </div>
        <div className="rounded-field border border-line bg-surface-muted/40 px-3 py-2.5">
          <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">Username</dt>
          <dd className="mt-0.5 truncate font-mono text-xs text-ink">@{admin?.username || '-'}</dd>
        </div>
        <div className="rounded-field border border-line bg-surface-muted/40 px-3 py-2.5">
          <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">Role</dt>
          <dd className="mt-1">
            <Badge tone={isAdmin ? 'accent' : 'neutral'}>
              <UserRound size={10} className="mr-1" />
              {isAdmin ? 'Admin' : 'User'}
            </Badge>
          </dd>
        </div>
        <div className="rounded-field border border-line bg-surface-muted/40 px-3 py-2.5">
          <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">Akses perusahaan</dt>
          <dd className="mt-0.5 text-xs font-medium text-ink">
            {isAdmin ? 'Semua perusahaan' : `${companies.length} perusahaan`}
          </dd>
        </div>
      </dl>

      <div className="mt-3">
        <p className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
          <Building2 size={11} />
          Perusahaan yang dapat diakses
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {companies.length === 0 ? (
            <p className="text-xs text-muted">Belum ada perusahaan yang di-assign.</p>
          ) : (
            companies.map((company) => (
              <Badge key={company.id} tone="neutral" className="font-mono text-[10px]">
                {company.shortName ? `${company.shortName} · ${company.name}` : company.name}
              </Badge>
            ))
          )}
        </div>
      </div>
    </section>
  );
}

export default function AccountPage() {
  const { isAdmin } = useAuth();

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Akun"
        title="Pengaturan Akun"
        description="Kelola profil, password, dan nomor WhatsApp pribadi Anda. Nomor WhatsApp di sini otomatis dikenali bot dengan akses sesuai akun."
        actions={
          isAdmin ? (
            <Link
              to="/pengaturan"
              className="inline-flex items-center gap-2 rounded-field border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
            >
              <Settings2 size={14} className="text-faint" />
              Pengaturan sistem
            </Link>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-field border border-line bg-surface px-3 py-2 font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
              <ShieldCheck size={11} />
              akses terbatas
            </span>
          )
        }
      />

      <div className="grid gap-4 xl:grid-cols-[1.35fr_0.85fr]">
        <div className="space-y-4">
          <ProfileCard />
          <WhatsAppNumbersPanel />
        </div>
        <div className="space-y-4">
          <SecurityPanel />
          <AppearancePanel />
        </div>
      </div>
    </div>
  );
}
