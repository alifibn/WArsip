import { useState } from 'react';
import { Check, Copy, KeyRound } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { copyText } from '../../lib/clipboard';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

/**
 * Kartu ringkasan kredensial (sekali tampil setelah user dibuat).
 * Format teks siap kirim: `Username: admin_ntn | Password: ...`
 */
export function CredentialsDialog({ open, credentials, onClose }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  if (!credentials) return null;

  const message = `Username: ${credentials.username} | Password: ${credentials.password}`;

  const handleCopy = async () => {
    const ok = await copyText(message);
    if (ok) {
      setCopied(true);
      toast.success('Kredensial disalin!', 'Teks siap dikirim ke WhatsApp user.');
      setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error('Gagal menyalin', 'Salin manual dari kartu ini.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="User berhasil dibuat"
      description="Simpan kredensial ini sekarang — password tidak ditampilkan lagi setelah dialog ditutup."
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Tutup
          </Button>
          <Button onClick={handleCopy} icon={copied ? Check : Copy}>
            {copied ? 'Tersalin' : 'Salin kredensial lengkap'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex items-start gap-2.5 rounded-field border border-accent/25 bg-accent-soft/50 px-3 py-2.5">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-accent">
            <KeyRound size={13} />
          </span>
          <p className="text-[11px] leading-relaxed text-ink-soft">
            Bagikan kredensial ke user melalui kanal aman (WhatsApp/email internal). User dapat mengganti password
            sendiri lewat menu profil → <span className="font-medium">Pengaturan Akun</span>.
          </p>
        </div>

        <div className="rounded-field border border-line bg-surface-muted/40 px-3 py-2.5">
          <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">Nama lengkap</p>
          <p className="mt-0.5 truncate text-xs font-medium text-ink">{credentials.fullName || '-'}</p>
        </div>

        <div className="rounded-field border border-line bg-surface-muted/40 px-3 py-2.5">
          <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">Username</p>
          <p className="mt-0.5 break-all font-mono text-xs text-ink">{credentials.username}</p>
        </div>

        <div className="rounded-field border border-line bg-surface-muted/40 px-3 py-2.5">
          <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">Password</p>
          <p className="mt-0.5 break-all font-mono text-xs font-semibold text-ink">{credentials.password}</p>
        </div>

        <p className="break-all rounded-field border border-dashed border-line px-3 py-2 font-mono text-[10px] leading-relaxed text-muted">
          Username: {credentials.username} | Password: {credentials.password}
        </p>
      </div>
    </Modal>
  );
}
