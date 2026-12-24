import { ArrowLeft } from 'lucide-react';
import { LogoMark } from '../components/layout/LogoMark';
import { Button } from '../components/ui/Button';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-bg px-6 text-center">
      <LogoMark size={46} />
      <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-faint">404 — halaman tidak ditemukan</p>
      <h1 className="max-w-md text-2xl font-semibold tracking-tight text-ink">
        Jalur arsip ini tidak ada di WArsip.
      </h1>
      <p className="max-w-sm text-sm text-muted">
        Mungkin tautan sudah berubah atau Anda salah mengetik alamat. Kembali ke dashboard untuk melanjutkan.
      </p>
      <Button to="/dashboard" icon={ArrowLeft}>
        Kembali ke dashboard
      </Button>
    </div>
  );
}
