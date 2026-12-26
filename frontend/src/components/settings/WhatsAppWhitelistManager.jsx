import { useMemo, useState } from 'react';
import { MessageCircle, Phone, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api, apiError } from '../../lib/api';
import { formatPhoneDisplay, normalizePhoneNumber } from '../../lib/phone';
import { useApiQuery } from '../../lib/useApi';
import { useDirectory } from '../../lib/useDirectory';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Input, Select } from '../ui/Field';

/** Whitelist nomor WhatsApp per perusahaan (khusus admin). */
export function WhatsAppWhitelistManager() {
  const toast = useToast();
  const directory = useDirectory();
  const companies = directory.companies;
  const whitelistQuery = useApiQuery('/admin/whatsapp-whitelist');
  const entries = whitelistQuery.data?.whitelist ?? [];

  const [companyId, setCompanyId] = useState('');
  const [phone, setPhone] = useState('');
  const [label, setLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const activeCompanyId = companyId || String(companies[0]?.id || '');
  const activeCompany = companies.find((company) => String(company.id) === String(activeCompanyId)) || null;
  const companyEntries = useMemo(
    () => entries.filter((entry) => String(entry.companyId) === String(activeCompanyId)),
    [entries, activeCompanyId],
  );

  const normalizedPreview = phone.trim() ? normalizePhoneNumber(phone) : null;

  const submit = async () => {
    setError('');
    if (!activeCompanyId) return setError('Pilih perusahaan terlebih dahulu.');
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) return setError('Nomor WhatsApp tidak valid. Contoh: 08123456789 atau +62 812-3456-789.');
    setSaving(true);
    try {
      await api.post('/admin/whatsapp-whitelist', {
        companyId: Number(activeCompanyId),
        phoneNumber: normalized,
        label: label.trim() || null,
      });
      await whitelistQuery.refresh({ silent: true });
      toast.success('Nomor ditambahkan', `${formatPhoneDisplay(normalized)} → ${activeCompany?.name || 'perusahaan'}`);
      setPhone('');
      setLabel('');
    } catch (err) {
      setError(apiError(err));
    } finally {
      setSaving(false);
    }
  };

  const submitDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/admin/whatsapp-whitelist/${deleteTarget.id}`);
      await whitelistQuery.refresh({ silent: true });
      toast.success('Nomor dihapus', formatPhoneDisplay(deleteTarget.phoneNumber));
      setDeleteTarget(null);
    } catch (err) {
      toast.error('Gagal menghapus nomor', apiError(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <section className="rounded-card border border-line bg-surface p-5 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Bot WhatsApp</p>
            <h2 className="mt-0.5 text-sm font-semibold text-ink">Whitelist nomor WhatsApp</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">
              Nomor yang terdaftar di sini boleh mengakses arsip perusahaan lewat bot WhatsApp (kirim file, /folders,
              /cari, /newfolder). Nomor di luar daftar menerima balasan penolakan sopan.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            onClick={() => whitelistQuery.refresh()}
            loading={whitelistQuery.loading}
          >
            Segarkan
          </Button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-[1.1fr_1fr_0.8fr]">
          <Select
            label="Perusahaan"
            value={activeCompanyId}
            onChange={(event) => {
              setCompanyId(event.target.value);
              setError('');
            }}
          >
            {companies.length === 0 ? <option value="">Belum ada perusahaan</option> : null}
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </Select>
          <Input
            label="Nomor WhatsApp"
            icon={Phone}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="08123456789"
            hint={normalizedPreview ? `→ ${normalizedPreview}` : 'Format 08… / +62…'}
          />
          <Input
            label="Label (opsional)"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="mis. Admin NTN"
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="max-w-xl text-[10px] leading-relaxed text-faint">
            Nomor default akun Admin otomatis menjadi Super Admin bot (akses seluruh perusahaan) dan whitelist default
            perusahaan utama. Nomor utama bersifat opsional dan diatur lewat <span className="font-mono">.env</span>{' '}
            <span className="font-mono text-[10px] text-ink-soft">PRIMARY_WHATSAPP_NUMBER</span>.
          </p>
          <Button size="sm" icon={Plus} onClick={submit} loading={saving}>
            Tambah nomor
          </Button>
        </div>

        {error ? (
          <p className="mt-2 rounded-field border border-danger/25 bg-danger-soft px-3 py-2 text-[11px] text-danger">
            {error}
          </p>
        ) : null}
      </section>
      <section className="rounded-card border border-line bg-surface p-5 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-line bg-accent-soft text-accent">
              <MessageCircle size={15} />
            </span>
            <div>
              <p className="text-xs font-semibold text-ink">{activeCompany?.name || 'Pilih perusahaan'}</p>
              <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
                {companyEntries.length} nomor diizinkan
              </p>
            </div>
          </div>
          <Badge tone={activeCompany?.name === 'PT. Ayalna Inovasi Group' ? 'accent' : 'neutral'}>
            <ShieldCheck size={11} className="mr-1" />
            {activeCompany?.name === 'PT. Ayalna Inovasi Group' ? 'Akses ketat' : 'Whitelist per PT'}
          </Badge>
        </div>

        <ul className="mt-3 space-y-1.5">
          {companyEntries.length === 0 ? (
            <li className="rounded-field border border-dashed border-line px-3 py-4 text-center text-xs text-muted">
              Belum ada nomor pada perusahaan ini. Nomor pada daftar ini otomatis bisa mengarsipkan ke perusahaan ini.
            </li>
          ) : (
            companyEntries.map((entry) => (
              <li
                key={entry.id}
                className="flex items-center gap-3 rounded-field border border-line bg-surface-muted/30 px-3 py-2.5"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-faint">
                  <Phone size={13} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-mono text-xs font-medium text-ink">{formatPhoneDisplay(entry.phoneNumber)}</p>
                    <span className="font-mono text-[9px] text-faint">{entry.phoneNumber}</span>
                    {entry.isPrimaryNumber ? <Badge tone="accent">Nomor utama</Badge> : null}
                    {entry.label ? <Badge tone="neutral">{entry.label}</Badge> : null}
                  </div>
                </div>
                <button
                  type="button"
                  title="Hapus nomor"
                  onClick={() => setDeleteTarget(entry)}
                  className="rounded p-1.5 text-faint transition-colors hover:bg-danger-soft hover:text-danger"
                >
                  <Trash2 size={12} />
                </button>
              </li>
            ))
          )}
        </ul>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={submitDelete}
        loading={deleting}
        title="Hapus nomor dari whitelist?"
        description="Nomor ini tidak lagi bisa mengakses arsip perusahaan tersebut lewat bot WhatsApp."
        confirmLabel="Hapus nomor"
      >
        {deleteTarget ? (
          <div className="space-y-1">
            <p className="font-mono font-medium text-ink">{formatPhoneDisplay(deleteTarget.phoneNumber)}</p>
            <p className="text-xs text-muted">{deleteTarget.companyName}</p>
            {deleteTarget.isPrimaryNumber ? (
              <p className="pt-1 text-xs text-danger">
                Nomor utama PT. Ayalna Inovasi Group. Menghapusnya membuat perusahaan ini tidak dapat diakses nomor mana
                pun.
              </p>
            ) : null}
          </div>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
