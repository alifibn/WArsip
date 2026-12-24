import { useEffect, useState } from 'react';
import { Save, Terminal } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api, apiError } from '../../lib/api';
import { useApiQuery } from '../../lib/useApi';
import { Button } from '../ui/Button';
import { Input, Textarea } from '../ui/Field';
import { Skeleton } from '../ui/Skeleton';

const EMPTY_FORM = {
  botName: '',
  welcomeMessage: '',
  sessionTimeoutSeconds: 60,
  maxFileSizeMb: 50,
};

const COMMANDS = [
  ['/newcategory <Nama>', 'Membuat kategori utama baru'],
  ['/newfolder <Kategori>/<Sub>', 'Membuat folder atau subfolder'],
  ['/cari <kata kunci> [jenis]', 'Mencari file arsip & kirim ulang via nomor'],
  ['/folders', 'Menampilkan tree kategori di chat'],
  ['/help', 'Panduan singkat untuk pengirim'],
];

export function BotSettings() {
  const toast = useToast();
  const { data, loading, error, refresh } = useApiQuery('/settings');
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (data?.bot) setForm(data.bot);
  }, [data]);

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const save = async () => {
    setSaving(true);
    setFormError('');
    try {
      const { data: updated } = await api.put('/settings', {
        botName: form.botName.trim(),
        welcomeMessage: form.welcomeMessage.trim(),
        sessionTimeoutSeconds: Number(form.sessionTimeoutSeconds),
        maxFileSizeMb: Number(form.maxFileSizeMb),
      });
      if (updated?.bot) setForm(updated.bot);
      toast.success('Pengaturan disimpan', 'Nilai baru langsung dipakai bot WhatsApp.');
      refresh({ silent: true });
    } catch (err) {
      const message = apiError(err);
      setFormError(message);
      toast.error('Gagal menyimpan pengaturan', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-card border border-line bg-surface p-5 shadow-soft">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Bot WhatsApp</p>
          <h2 className="mt-0.5 text-sm font-semibold text-ink">Perilaku &amp; batasan</h2>
          <p className="mt-1 text-xs text-muted">Nama bot, pesan sambutan, timeout sesi interaktif, dan batas ukuran file.</p>
        </div>
        <Button size="sm" icon={Save} onClick={save} loading={saving}>
          Simpan
        </Button>
      </div>

      {error ? (
        <p className="mt-3 rounded-field border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>
      ) : null}

      {loading && !data ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-16 w-full rounded-field" />
          ))}
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Nama bot"
              value={form.botName}
              onChange={(event) => update('botName', event.target.value)}
              placeholder="WArsip Assistant"
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Timeout sesi"
                hint="detik"
                type="number"
                min={10}
                max={600}
                value={form.sessionTimeoutSeconds}
                onChange={(event) => update('sessionTimeoutSeconds', event.target.value)}
              />
              <Input
                label="Batas file"
                hint="MB"
                type="number"
                min={1}
                max={500}
                value={form.maxFileSizeMb}
                onChange={(event) => update('maxFileSizeMb', event.target.value)}
              />
            </div>
          </div>
          <Textarea
            label="Pesan sambutan"
            rows={3}
            value={form.welcomeMessage}
            onChange={(event) => update('welcomeMessage', event.target.value)}
            placeholder="Halo! Kirim file untuk diarsipkan…"
          />
          {formError ? <p className="text-[11px] text-danger">{formError}</p> : null}

          <div className="rounded-field border border-line bg-surface-muted/40 p-3">
            <p className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-faint">
              <Terminal size={11} /> Perintah chat
            </p>
            <ul className="mt-2 space-y-1.5">
              {COMMANDS.map(([command, description]) => (
                <li key={command} className="flex flex-wrap items-baseline justify-between gap-2">
                  <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-soft">{command}</code>
                  <span className="text-[10px] text-muted">{description}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
