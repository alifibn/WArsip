import { useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api, apiError } from '../../lib/api';
import { Button } from '../ui/Button';
import { Input } from '../ui/Field';

/** Form ubah password admin. Hash baru disimpan di MySQL (bcrypt), langsung aktif. */
export function SecurityPanel() {
  const toast = useToast();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [visible, setVisible] = useState({ current: false, next: false });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(null);

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!form.currentPassword) {
      setError('Password saat ini wajib diisi.');
      return;
    }
    if (form.newPassword.length < 8) {
      setError('Password baru minimal 8 karakter.');
      return;
    }
    if (form.newPassword !== form.confirmPassword) {
      setError('Konfirmasi password baru tidak cocok.');
      return;
    }
    if (form.newPassword === form.currentPassword) {
      setError('Password baru harus berbeda dari password saat ini.');
      return;
    }
    setSaving(true);
    try {
      const { data } = await api.put('/settings/password', {
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      });
      setUpdatedAt(data.updatedAt || new Date().toISOString());
      setForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      toast.success(
        'Password admin diperbarui',
        'Password baru tersimpan di database dan langsung aktif untuk login berikutnya.',
      );
    } catch (err) {
      setError(apiError(err, 'Gagal mengubah password.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-card border border-line bg-surface p-5 shadow-soft">
      <div className="flex items-start gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-accent-soft text-accent">
          <ShieldCheck size={16} />
        </span>
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Keamanan &amp; akun</p>
          <h2 className="mt-0.5 text-sm font-semibold text-ink">Ubah password admin</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Password disimpan terenkripsi (bcrypt) di MySQL. Perubahan langsung berlaku tanpa restart server dan tanpa
            mengubah file <span className="font-mono text-[11px]">.env</span>.
          </p>
        </div>
      </div>

      <form onSubmit={submit} className="mt-4 space-y-3">
        <div className="relative">
          <Input
            label="Password saat ini"
            icon={KeyRound}
            type={visible.current ? 'text' : 'password'}
            value={form.currentPassword}
            onChange={(event) => update('currentPassword', event.target.value)}
            autoComplete="current-password"
            placeholder="••••••••"
          />
          <button
            type="button"
            onClick={() => setVisible((current) => ({ ...current, current: !current.current }))}
            className="absolute right-2 top-[27px] rounded-md p-1.5 text-faint transition-colors hover:text-ink"
            aria-label="Tampilkan atau sembunyikan password saat ini"
          >
            {visible.current ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="relative">
            <Input
              label="Password baru"
              hint="Min. 8 karakter"
              type={visible.next ? 'text' : 'password'}
              value={form.newPassword}
              onChange={(event) => update('newPassword', event.target.value)}
              autoComplete="new-password"
              placeholder="••••••••"
            />
            <button
              type="button"
              onClick={() => setVisible((current) => ({ ...current, next: !current.next }))}
              className="absolute right-2 top-[27px] rounded-md p-1.5 text-faint transition-colors hover:text-ink"
              aria-label="Tampilkan atau sembunyikan password baru"
            >
              {visible.next ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          <Input
            label="Konfirmasi password baru"
            type={visible.next ? 'text' : 'password'}
            value={form.confirmPassword}
            onChange={(event) => update('confirmPassword', event.target.value)}
            autoComplete="new-password"
            placeholder="••••••••"
            error={
              form.confirmPassword && form.confirmPassword !== form.newPassword
                ? 'Konfirmasi belum cocok.'
                : undefined
            }
          />
        </div>

        {error ? (
          <p className="rounded-field border border-danger/25 bg-danger-soft px-3 py-2 text-[11px] leading-relaxed text-danger">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[10px] leading-relaxed text-faint">
            {updatedAt
              ? 'Password baru sudah aktif. Gunakan password baru pada login berikutnya.'
              : 'Minimal 8 karakter. Disarankan kombinasi huruf, angka, dan simbol.'}
          </p>
          <Button type="submit" size="sm" icon={ShieldCheck} loading={saving}>
            Simpan password
          </Button>
        </div>
      </form>
    </section>
  );
}
