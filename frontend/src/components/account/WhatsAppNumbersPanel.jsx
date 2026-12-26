import { useEffect, useState } from 'react';
import { Info, MessageCircle, Phone, Plus, RefreshCw, Star, Trash2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api, apiError } from '../../lib/api';
import { formatPhoneDisplay, normalizePhoneNumber } from '../../lib/phone';
import { useApiQuery } from '../../lib/useApi';
import { WA_NUMBERS_UPDATED_EVENT } from '../../lib/whatsappOnboarding';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Input } from '../ui/Field';

/**
 * Panel "Nomor WhatsApp Saya" di /account.
 * Setiap user (admin & user biasa) dapat mendaftarkan maksimal 5 nomor.
 * Nomor otomatis mewarisi akses perusahaan akun untuk bot WhatsApp.
 */
export function WhatsAppNumbersPanel() {
  const toast = useToast();
  const query = useApiQuery('/account/whatsapp-numbers');
  const numbers = query.data?.numbers ?? [];
  const used = query.data?.used ?? numbers.length;
  const limit = query.data?.limit ?? 5;
  const full = used >= limit;

  const [phone, setPhone] = useState('');
  const [label, setLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const normalizedPreview = phone.trim() ? normalizePhoneNumber(phone) : null;

  // Nomor bisa ditambahkan dari pop-up onboarding (di luar halaman ini) →
  // segarkan daftar begitu event internal diterima.
  useEffect(() => {
    const handleUpdated = () => query.refresh({ silent: true });
    window.addEventListener(WA_NUMBERS_UPDATED_EVENT, handleUpdated);
    return () => window.removeEventListener(WA_NUMBERS_UPDATED_EVENT, handleUpdated);
  }, [query.refresh]);

  const submit = async () => {
    setError('');
    if (!phone.trim()) return setError('Nomor WhatsApp wajib diisi.');
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) return setError('Nomor WhatsApp tidak valid. Contoh: 08123456789 atau +62 812-3456-789.');
    if (full) return setError(`Maksimal ${limit} nomor WhatsApp per akun.`);

    setSaving(true);
    try {
      await api.post('/account/whatsapp-numbers', { phoneNumber: normalized, label: label.trim() || null });
      await query.refresh({ silent: true });
      toast.success('Nomor WhatsApp ditambahkan', formatPhoneDisplay(normalized));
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
      await api.delete(`/account/whatsapp-numbers/${deleteTarget.id}`);
      await query.refresh({ silent: true });
      toast.success('Nomor WhatsApp dihapus', formatPhoneDisplay(deleteTarget.phoneNumber));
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
          <div className="flex items-start gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-accent-soft text-accent">
              <MessageCircle size={16} />
            </span>
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Bot WhatsApp</p>
              <h2 className="mt-0.5 text-sm font-semibold text-ink">Nomor WhatsApp saya</h2>
              <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">
                Nomor pada daftar ini otomatis dapat mengakses arsip lewat bot WhatsApp sesuai perusahaan yang
                diizinkan untuk akun Anda. Maksimal {limit} nomor per akun.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={full ? 'warning' : 'neutral'} dot>
              {used}/{limit} nomor
            </Badge>
            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              onClick={() => query.refresh()}
              loading={query.loading}
            >
              Segarkan
            </Button>
          </div>
        </div>

        {query.error ? (
          <p className="mt-3 rounded-field border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger">
            {query.error}
          </p>
        ) : null}

        <ul className="mt-4 space-y-1.5">
          {query.loading && !query.data ? (
            <li className="rounded-field border border-dashed border-line px-3 py-4 text-center text-xs text-muted">
              Memuat nomor WhatsApp…
            </li>
          ) : numbers.length === 0 ? (
            <li className="rounded-field border border-dashed border-line px-3 py-4 text-center text-xs text-muted">
              Belum ada nomor WhatsApp. Tambahkan nomor Anda agar bot mengenali pengirim file.
            </li>
          ) : (
            numbers.map((entry) => (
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
                    {entry.isDefault ? (
                      <Badge tone="accent">
                        <Star size={10} className="mr-1" />
                        Utama
                      </Badge>
                    ) : null}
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

        <div className="mt-4 space-y-2 border-t border-line pt-4">
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-faint">Tambah nomor WhatsApp</p>
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <Input
              icon={Phone}
              placeholder="08123456789"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              disabled={full || saving}
              hint={normalizedPreview ? `→ ${normalizedPreview}` : undefined}
            />
            <Input
              placeholder="Label (opsional) — mis. HP Utama"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              disabled={full || saving}
              maxLength={80}
            />
            <Button icon={Plus} onClick={submit} loading={saving} disabled={full}>
              Tambah
            </Button>
          </div>
          {full ? (
            <p className="flex items-start gap-1.5 rounded-field border border-warning/30 bg-warning-soft px-3 py-2 text-[11px] text-warning">
              <Info size={12} className="mt-0.5 shrink-0" />
              Maksimal {limit} nomor WhatsApp per akun. Hapus salah satu nomor untuk menambahkan yang baru.
            </p>
          ) : null}
          {error ? (
            <p className="rounded-field border border-danger/25 bg-danger-soft px-3 py-2 text-[11px] text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={submitDelete}
        loading={deleting}
        title="Hapus nomor WhatsApp?"
        description="Nomor ini tidak lagi dikenali bot WhatsApp sebagai milik akun Anda."
        confirmLabel="Hapus nomor"
      >
        {deleteTarget ? (
          <div className="space-y-1">
            <p className="font-mono font-medium text-ink">{formatPhoneDisplay(deleteTarget.phoneNumber)}</p>
            {deleteTarget.label ? <p className="text-xs text-muted">{deleteTarget.label}</p> : null}
            {deleteTarget.isDefault ? (
              <p className="pt-1 text-xs text-warning">
                Nomor utama akun. Nomor lain (bila ada) akan otomatis menjadi nomor utama.
              </p>
            ) : null}
          </div>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
