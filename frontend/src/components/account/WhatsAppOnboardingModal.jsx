import { useState } from 'react';
import { MessageCircle, Phone, Plus, ShieldCheck, Tag } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api, apiError } from '../../lib/api';
import { normalizePhoneNumber } from '../../lib/phone';
import { useApiQuery } from '../../lib/useApi';
import {
  dismissWhatsappOnboarding,
  emitWhatsappNumbersUpdated,
  isWhatsappOnboardingDismissed,
} from '../../lib/whatsappOnboarding';
import { Button } from '../ui/Button';
import { Input } from '../ui/Field';
import { Modal } from '../ui/Modal';

/**
 * Pop-up arahan (opsional) bagi akun yang belum memiliki nomor WhatsApp.
 *
 * Muncul otomatis di dashboard bila `GET /api/account/whatsapp-numbers`
 * melaporkan `used === 0`. Bila user memilih "Nanti saja" / menutup modal,
 * penanda disimpan di `sessionStorage` (bukan permanen) sehingga tidak muncul
 * terus-menerus selama sesi, tetapi kembali mengingatkan pada sesi login
 * berikutnya selama nomor belum ditambahkan.
 */
export function WhatsAppOnboardingModal() {
  const toast = useToast();
  const query = useApiQuery('/account/whatsapp-numbers');
  const used = query.data?.used ?? null;
  const limit = query.data?.limit ?? 5;

  const [dismissed, setDismissed] = useState(() => isWhatsappOnboardingDismissed());
  const [phone, setPhone] = useState('');
  const [label, setLabel] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const normalizedPreview = phone.trim() ? normalizePhoneNumber(phone) : null;
  const open = !dismissed && !query.loading && used === 0;

  const skip = () => {
    dismissWhatsappOnboarding();
    setDismissed(true);
  };

  const submit = async () => {
    setError('');
    if (!phone.trim()) return setError('Nomor WhatsApp wajib diisi.');
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) return setError('Nomor WhatsApp tidak valid. Contoh: 08123456789.');

    setSaving(true);
    try {
      await api.post('/account/whatsapp-numbers', { phoneNumber: normalized, label: label.trim() || null });
      // Segarkan state akun → jumlah nomor menjadi 1/5 di Pengaturan Akun.
      await query.refresh({ silent: true });
      dismissWhatsappOnboarding();
      setDismissed(true);
      emitWhatsappNumbersUpdated();
      toast.success(
        'Nomor WhatsApp berhasil ditambahkan',
        'Anda sekarang dapat mengakses bot WhatsApp WArsip.',
      );
      setPhone('');
      setLabel('');
    } catch (err) {
      setError(apiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={skip}
      title="Hubungkan Nomor WhatsApp Anda"
      description="Opsional — bisa dilewati kapan saja."
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={skip} disabled={saving}>
            Nanti saja
          </Button>
          <Button type="submit" form="wa-onboarding-form" icon={Plus} loading={saving}>
            Simpan &amp; Hubungkan
          </Button>
        </>
      }
    >
      <form
        id="wa-onboarding-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="flex items-start gap-3 rounded-field border border-line bg-surface-muted/50 p-3.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-accent-soft text-accent">
            <MessageCircle size={16} />
          </span>
          <p className="text-xs leading-relaxed text-muted">
            Nomor WhatsApp Anda belum terhubung. Langkah ini{' '}
            <strong className="font-semibold text-ink">opsional</strong> — Anda tetap bisa mengakses dashboard web
            seperti biasa. Namun, jika ingin mencari, mengunggah, atau mengarsipkan file langsung melalui{' '}
            <strong className="font-semibold text-ink">bot WhatsApp WArsip</strong>, silakan daftarkan nomor WhatsApp
            Anda di bawah ini.
          </p>
        </div>

        <div className="grid gap-3">
          <Input
            label="Nomor WhatsApp"
            icon={Phone}
            placeholder="08123456789"
            value={phone}
            onChange={(event) => {
              setPhone(event.target.value);
              if (error) setError('');
            }}
            disabled={saving}
            inputMode="tel"
            autoComplete="tel"
            hint={normalizedPreview ? `→ ${normalizedPreview}` : undefined}
          />
          <Input
            label="Label (opsional)"
            icon={Tag}
            placeholder="Contoh: HP Utama / WA Kantor"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            disabled={saving}
            maxLength={80}
          />
        </div>

        <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-faint">
          <ShieldCheck size={12} className="mt-0.5 shrink-0" />
          Format 08xx atau 628xx akan otomatis disesuaikan. Maksimal {limit} nomor per akun.
        </p>

        {error ? (
          <p className="rounded-field border border-danger/25 bg-danger-soft px-3 py-2 text-[11px] leading-relaxed text-danger">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
