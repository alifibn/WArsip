import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Eye,
  EyeOff,
  FolderTree,
  LockKeyhole,
  MessageCircle,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { apiError } from '../lib/api';
import { LogoMark } from '../components/layout/LogoMark';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Field';

const FEATURES = [
  { icon: MessageCircle, title: 'Arsip lewat WhatsApp', detail: 'Kirim file, balas nomor folder, selesai.' },
  { icon: FolderTree, title: 'Tree folder presisi', detail: 'Garis penghubung rapi ala perintah tree.' },
  { icon: Sparkles, title: 'Metadata otomatis', detail: 'Thumbnail PDF & gambar via Python service.' },
];

export default function LoginPage() {
  const { admin, loading, login } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const redirectTo = location.state?.from || '/dashboard';

  useEffect(() => {
    if (!loading && admin) navigate(redirectTo, { replace: true });
  }, [admin, loading, navigate, redirectTo]);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(apiError(err, 'Gagal masuk. Periksa username dan password.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg lg:grid lg:grid-cols-[1.05fr_0.95fr]">
      <section className="login-panel relative hidden overflow-hidden px-12 py-9 text-[#F5F2EA] lg:flex lg:flex-col">
        <div className="bg-grid-lines absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="relative flex items-center gap-3">
          <LogoMark size={40} className="shadow-none ring-1 ring-white/15" />
          <div>
            <p className="text-lg font-semibold leading-none tracking-tight">
              WArsip<span className="text-[#9DC3B2]">.</span>
            </p>
            <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.24em] text-white/45">Archive Workspace</p>
          </div>
        </div>

        <div className="relative my-auto max-w-lg py-12">
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-[#9DC3B2]">Dokumen · Media · WhatsApp</p>
          <h1 className="mt-4 text-[2.6rem] font-semibold leading-[1.06] tracking-[-0.035em]">
            Arsip yang rapi,
            <br />
            tanpa ribet.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-white/60">
            Kirim file lewat WhatsApp, pilih folder dengan membalas satu pesan — WArsip menyimpan, memisahkan, dan
            menampilkannya dalam struktur folder yang presisi.
          </p>

          <div className="mt-8 space-y-3">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-[#9DC3B2]">
                  <feature.icon size={15} />
                </span>
                <div>
                  <p className="text-[13px] font-medium text-white/90">{feature.title}</p>
                  <p className="text-[11px] text-white/40">{feature.detail}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-9 rounded-xl border border-white/10 bg-black/25 p-4 backdrop-blur-sm">
            <p className="font-mono text-[9px] uppercase tracking-[0.24em] text-white/35">Struktur arsip</p>
            <pre className="mt-2 overflow-x-auto font-mono text-[11.5px] leading-relaxed text-white/80">{`/Keuangan
├── 2026
│   ├── Laporan Bulanan
│   └── Pajak
└── 2025`}</pre>
          </div>
        </div>

        <div className="relative mt-8 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.18em] text-white/30">
          <span>localhost · 8888</span>
          <span>MySQL · Fastify · Python</span>
        </div>
      </section>

      <section className="flex min-h-screen flex-col px-6 py-6 sm:px-10 lg:px-14">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 lg:hidden">
            <LogoMark size={32} />
            <p className="text-sm font-semibold text-ink">
              WArsip<span className="text-accent">.</span>
            </p>
          </div>
          <span className="hidden lg:block" />
          <button
            type="button"
            onClick={toggleTheme}
            className="flex h-9 w-9 items-center justify-center rounded-field border border-line bg-surface text-muted transition-colors hover:text-ink"
            aria-label="Ganti tema"
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-faint">Administrator</p>
          <h2 className="mt-2 text-[27px] font-semibold tracking-[-0.02em] text-ink">Masuk ke WArsip</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Gunakan akun admin tunggal dari{' '}
            <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[11px] text-ink-soft">
              backend/.env
            </code>
            . Tidak ada registrasi publik.
          </p>

          <form onSubmit={submit} className="mt-7 space-y-4">
            <Input
              label="Username"
              icon={UserRound}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              placeholder="admin"
              required
            />
            <div className="relative">
              <Input
                label="Password"
                icon={LockKeyhole}
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                placeholder="••••••••••"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="absolute right-2 top-[27px] rounded-md p-1.5 text-faint transition-colors hover:text-ink"
                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>

            {error ? (
              <div className="rounded-field border border-danger/30 bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger">
                {error}
              </div>
            ) : null}

            <Button type="submit" loading={submitting} className="w-full" icon={ArrowRight}>
              Masuk ke dashboard
            </Button>
          </form>

          <div className="mt-6 flex items-start gap-2 rounded-field border border-line bg-surface-muted/60 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-accent" />
            Sesi memakai JWT HttpOnly cookie. Kredensial tidak pernah disimpan di frontend.
          </div>

          <p className="mt-8 text-center font-mono text-[9px] uppercase tracking-[0.2em] text-faint">
            WArsip · localhost first · v1.0
          </p>
        </div>
      </section>
    </div>
  );
}
