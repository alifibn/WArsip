import { useState } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, RefreshCw, ShieldCheck } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { copyText } from '../../lib/clipboard';
import { Button } from '../ui/Button';
import { Input, Select } from '../ui/Field';
import { Modal } from '../ui/Modal';

/**
 * Form tambah/edit user (dipakai UserManager).
 * Password otomatis di-generate & siap copy-paste; checklist perusahaan
 * dinonaktifkan saat role Admin (akses penuh otomatis).
 */
export function UserFormModal({
  open,
  editing = null,
  form,
  onChange,
  companies = [],
  saving = false,
  error = '',
  onSubmit,
  onClose,
  onGeneratePassword,
}) {
  const toast = useToast();
  const [showPassword, setShowPassword] = useState(true);
  const [copied, setCopied] = useState(false);

  const update = (key, value) => onChange({ ...form, [key]: value });
  const isAdminRole = form.role === 'admin';
  const toggleCompany = (companyId) => {
    if (isAdminRole) return;
    const next = form.companyIds.includes(companyId)
      ? form.companyIds.filter((id) => id !== companyId)
      : [...form.companyIds, companyId];
    onChange({ ...form, companyIds: next });
  };

  const handleCopy = async () => {
    if (!form.password) {
      toast.error('Password kosong', 'Generate password terlebih dahulu.');
      return;
    }
    const ok = await copyText(form.password);
    if (ok) {
      setCopied(true);
      toast.success('Password disalin!', 'Tempel (paste) ke chat/kredensial user.');
      setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error('Gagal menyalin', 'Salin manual dari kolom password.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      title={editing ? 'Edit user' : 'Tambah user'}
      description="Password otomatis dibuat — tinggal salin dan kirim ke user. Centang perusahaan yang boleh diakses (user biasa)."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button onClick={onSubmit} loading={saving} icon={ShieldCheck}>
            {editing ? 'Simpan perubahan' : 'Buat user'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Nama lengkap"
            value={form.fullName}
            onChange={(event) => update('fullName', event.target.value)}
            placeholder="mis. Budi Santoso"
            autoFocus
          />
          <Input
            label="Username"
            hint="Tanpa spasi"
            value={form.username}
            onChange={(event) => update('username', event.target.value.replace(/\s+/g, ''))}
            placeholder="mis. admin_ntn"
            autoComplete="off"
          />
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-xs font-medium text-ink-soft">
              Password {editing ? <span className="font-normal text-faint">(opsional)</span> : null}
            </span>
            <span className="font-mono text-[10px] text-faint">
              {editing ? 'Kosongkan bila tidak direset' : 'Auto-generate · siap copy'}
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5">
            <div className="relative min-w-0 flex-1">
              <Input
                value={form.password}
                onChange={(event) => update('password', event.target.value)}
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="••••••••"
                icon={KeyRound}
                className="pr-10 font-mono"
              />
              <button
                type="button"
                onClick={() => setShowPassword((current) => !current)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-faint transition-colors hover:text-ink"
                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                title={showPassword ? 'Sembunyikan' : 'Tampilkan'}
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            <button
              type="button"
              onClick={onGeneratePassword}
              title={editing ? 'Generate password baru' : 'Generate ulang password'}
              className="flex h-10 shrink-0 items-center gap-1.5 rounded-field border border-line bg-surface px-2.5 text-[11px] font-medium text-muted transition-colors hover:bg-surface-muted hover:text-ink"
            >
              <RefreshCw size={13} />
              <span className="hidden sm:inline">{editing ? 'Reset' : 'Ulang'}</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              title="Salin password"
              className="flex h-10 shrink-0 items-center gap-1.5 rounded-field border border-line bg-surface px-2.5 text-[11px] font-medium text-muted transition-colors hover:bg-surface-muted hover:text-ink"
            >
              {copied ? <Check size={13} className="text-success" /> : <Copy size={13} />}
              <span className="hidden sm:inline">{copied ? 'Tersalin' : 'Salin'}</span>
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Role" value={form.role} onChange={(event) => update('role', event.target.value)}>
            <option value="user">User biasa</option>
            <option value="admin">Admin</option>
          </Select>
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-ink-soft">Status akun</span>
            <label className="flex h-10 cursor-pointer items-center gap-2 rounded-field border border-line bg-surface px-3 text-xs text-ink">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(event) => update('isActive', event.target.checked)}
                className="h-4 w-4 accent-[var(--color-accent)]"
              />
              Akun aktif (boleh login)
            </label>
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-xs font-medium text-ink-soft">Perusahaan yang diakses</span>
            <span className="font-mono text-[10px] text-faint">
              {isAdminRole ? 'akses penuh' : `${form.companyIds.length} / ${companies.length} dipilih`}
            </span>
          </div>
          {isAdminRole ? (
            <p className="rounded-field border border-accent/25 bg-accent-soft/50 px-3 py-2 text-[11px] text-accent">
              Admin memiliki akses penuh ke seluruh perusahaan — pembatasan checklist dinonaktifkan.
            </p>
          ) : null}
          <div
            className={`grid gap-1.5 sm:grid-cols-2 ${isAdminRole ? 'pointer-events-none opacity-50' : ''}`}
            aria-disabled={isAdminRole}
          >
            {companies.length === 0 ? (
              <p className="text-[11px] text-muted">Belum ada perusahaan.</p>
            ) : (
              companies.map((company) => {
                const checked = isAdminRole || form.companyIds.includes(company.id);
                return (
                  <label
                    key={company.id}
                    className={`flex cursor-pointer items-start gap-2 rounded-field border px-3 py-2 text-xs transition-colors ${
                      checked
                        ? 'border-accent/40 bg-accent-soft/60 text-ink'
                        : 'border-line bg-surface text-muted hover:text-ink'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isAdminRole}
                      onChange={() => toggleCompany(company.id)}
                      className="mt-0.5 h-3.5 w-3.5 accent-[var(--color-accent)]"
                    />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{company.name}</span>
                      <span className="block truncate font-mono text-[9px] text-faint">
                        {company.shortName || company.slug} · {company.fileCount ?? 0} file
                      </span>
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </div>

        {error ? (
          <p className="rounded-field border border-danger/25 bg-danger-soft px-3 py-2 text-[11px] text-danger">
            {error}
          </p>
        ) : null}
        {editing ? (
          <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-faint">
            Akun dibuat {new Date(editing.createdAt).toLocaleDateString('id-ID')} · @{editing.username}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
