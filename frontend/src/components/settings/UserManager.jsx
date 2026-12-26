import { useState } from 'react';
import { KeyRound, Pencil, Plus, RefreshCw, Trash2, UserRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api, apiError } from '../../lib/api';
import { generatePassword } from '../../lib/password';
import { formatPhoneDisplay } from '../../lib/phone';
import { useApiQuery } from '../../lib/useApi';
import { useDirectory } from '../../lib/useDirectory';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { CredentialsDialog } from './CredentialsDialog';
import { UserFormModal } from './UserFormModal';

const makeEmptyForm = () => ({
  fullName: '',
  username: '',
  password: generatePassword(14),
  role: 'user',
  isActive: true,
  companyIds: [],
});

/** Manajemen user dashboard + checklist perusahaan yang boleh diakses (khusus admin). */
export function UserManager() {
  const toast = useToast();
  const { admin } = useAuth();
  const directory = useDirectory();
  const usersQuery = useApiQuery('/admin/users');
  const users = usersQuery.data?.users ?? [];
  const companies = directory.companies;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(makeEmptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [credentials, setCredentials] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setForm(makeEmptyForm());
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (user) => {
    setEditing(user);
    setForm({
      fullName: user.fullName || '',
      username: user.username || '',
      password: '',
      role: user.role,
      isActive: user.isActive,
      companyIds: user.companyIds || [],
    });
    setFormError('');
    setModalOpen(true);
  };

  const generateNewPassword = () => {
    setForm((current) => ({ ...current, password: generatePassword(14) }));
    toast.info('Password baru dibuat', 'Klik tombol Salin di form untuk menyalin.');
  };

  const submit = async () => {
    setFormError('');
    if (!form.fullName.trim()) return setFormError('Nama lengkap wajib diisi.');
    if (!form.username.trim()) return setFormError('Username wajib diisi.');
    if (/\s/.test(form.username)) return setFormError('Username tidak boleh mengandung spasi.');
    if (!editing && form.password.length < 8) return setFormError('Password minimal 8 karakter.');
    if (editing && form.password && form.password.length < 8) return setFormError('Password baru minimal 8 karakter.');
    if (form.role === 'user' && form.companyIds.length === 0) {
      return setFormError('Pilih minimal satu perusahaan untuk user biasa.');
    }

    setSaving(true);
    try {
      const payload = {
        fullName: form.fullName.trim(),
        username: form.username.trim(),
        role: form.role,
        companyIds: form.companyIds,
        isActive: form.isActive,
      };
      if (form.password) payload.password = form.password;

      if (editing) {
        await api.put(`/admin/users/${editing.id}`, payload);
        toast.success('User diperbarui', form.username.trim());
      } else {
        await api.post('/admin/users', payload);
        toast.success('User dibuat', `${form.username.trim()} (${form.role === 'admin' ? 'Admin' : 'User biasa'})`);
        setCredentials({
          fullName: form.fullName.trim(),
          username: form.username.trim(),
          password: form.password,
        });
      }
      await usersQuery.refresh({ silent: true });
      setModalOpen(false);
    } catch (error) {
      setFormError(apiError(error));
    } finally {
      setSaving(false);
    }
  };

  const submitDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/admin/users/${deleteTarget.id}`);
      await usersQuery.refresh({ silent: true });
      toast.success('User dihapus', deleteTarget.username);
      setDeleteTarget(null);
    } catch (error) {
      toast.error('Gagal menghapus user', apiError(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <section className="rounded-card border border-line bg-surface p-5 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Akses &amp; peran</p>
            <h2 className="mt-0.5 text-sm font-semibold text-ink">Manajemen user</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">
              Admin memiliki akses ke seluruh perusahaan. User biasa hanya melihat, mengunggah, mencari, dan mengelola
              arsip pada perusahaan yang dicentang — berlaku di dashboard maupun bot WhatsApp. Password user dibuat
              otomatis dan siap disalin; nomor WhatsApp dikelola sendiri oleh tiap user lewat menu profil.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              onClick={() => usersQuery.refresh()}
              loading={usersQuery.loading}
            >
              Segarkan
            </Button>
            <Button size="sm" icon={Plus} onClick={openCreate}>
              Tambah user
            </Button>
          </div>
        </div>

        {usersQuery.error ? (
          <p className="mt-3 rounded-field border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger">
            {usersQuery.error}
          </p>
        ) : null}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] border-separate border-spacing-y-1.5 text-left">
            <thead>
              <tr className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
                <th className="px-3 py-1.5">Nama / Username</th>
                <th className="px-3 py-1.5">Role</th>
                <th className="px-3 py-1.5">No. WhatsApp</th>
                <th className="px-3 py-1.5">Perusahaan yang diakses</th>
                <th className="px-3 py-1.5">Status</th>
                <th className="px-3 py-1.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="rounded-field border border-dashed border-line px-3 py-6 text-center text-xs text-muted"
                  >
                    Belum ada user. Tambahkan user pertama untuk membatasi akses per perusahaan.
                  </td>
                </tr>
              ) : (
                users.map((user) => {
                  const isSelf = Boolean(admin?.id) && user.id === admin.id;
                  return (
                    <tr key={user.id} className="rounded-field bg-surface-muted/30 text-xs text-ink">
                      <td className="rounded-l-field border-y border-l border-line px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-line bg-surface text-faint">
                            <UserRound size={13} />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-ink">{user.fullName || user.username}</p>
                            <p className="truncate font-mono text-[10px] text-faint">@{user.username}</p>
                          </div>
                        </div>
                      </td>
                      <td className="border-y border-line px-3 py-2.5">
                        <Badge tone={user.role === 'admin' ? 'accent' : 'neutral'}>
                          {user.role === 'admin' ? 'Admin' : 'User biasa'}
                        </Badge>
                      </td>
                      <td className="border-y border-line px-3 py-2.5">
                        {user.whatsappNumbers?.length ? (
                          <div className="flex flex-wrap items-center gap-1">
                            {user.whatsappNumbers.slice(0, 2).map((number) => (
                              <span
                                key={number.id}
                                className="font-mono text-[10px] text-muted"
                                title={number.label || undefined}
                              >
                                {formatPhoneDisplay(number.phoneNumber)}
                              </span>
                            ))}
                            {user.whatsappNumbers.length > 2 ? (
                              <Badge tone="neutral" className="font-mono text-[9px]">
                                +{user.whatsappNumbers.length - 2}
                              </Badge>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-[11px] text-faint">—</span>
                        )}
                      </td>
                      <td className="border-y border-line px-3 py-2.5">
                        {user.role === 'admin' ? (
                          <Badge tone="success">Semua perusahaan</Badge>
                        ) : user.companies?.length ? (
                          <div className="flex flex-wrap gap-1">
                            {user.companies.map((company) => (
                              <Badge key={company.id} tone="neutral" className="font-mono text-[10px]">
                                {company.shortName || company.name}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-danger">Belum ada akses</span>
                        )}
                      </td>
                      <td className="border-y border-line px-3 py-2.5">
                        <Badge tone={user.isActive ? 'success' : 'danger'} dot>
                          {user.isActive ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </td>
                      <td className="rounded-r-field border-y border-r border-line px-3 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            title="Edit user"
                            onClick={() => openEdit(user)}
                            className="rounded p-1.5 text-faint transition-colors hover:bg-surface hover:text-ink"
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            title={isSelf ? 'Tidak dapat menghapus akun sendiri' : 'Hapus user'}
                            disabled={isSelf}
                            onClick={() => setDeleteTarget(user)}
                            className="rounded p-1.5 text-faint transition-colors hover:bg-danger-soft hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <p className="mt-3 font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
          {users.length} akun · {companies.length} perusahaan tersedia
        </p>
      </section>
      <UserFormModal
        open={modalOpen}
        editing={editing}
        form={form}
        onChange={setForm}
        companies={companies}
        saving={saving}
        error={formError}
        onSubmit={submit}
        onClose={() => setModalOpen(false)}
        onGeneratePassword={generateNewPassword}
      />

      <CredentialsDialog
        open={Boolean(credentials)}
        credentials={credentials}
        onClose={() => setCredentials(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={submitDelete}
        loading={deleting}
        title="Hapus user?"
        description="User tidak akan bisa login lagi. Riwayat arsip dan chat WhatsApp tidak terhapus."
        confirmLabel="Hapus user"
      >
        {deleteTarget ? (
          <div className="space-y-1">
            <p className="font-medium text-ink">{deleteTarget.fullName || deleteTarget.username}</p>
            <p className="font-mono text-[11px] text-muted">@{deleteTarget.username}</p>
            <p className="pt-1 text-xs text-danger">Tindakan ini tidak dapat dibatalkan.</p>
          </div>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
