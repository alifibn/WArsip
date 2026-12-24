import { ConnectionPanel } from '../components/whatsapp/ConnectionPanel';
import { ChatWorkspace } from '../components/whatsapp/ChatWorkspace';
import { Badge } from '../components/ui/Badge';
import { PageHeader } from '../components/ui/PageHeader';
import { useRealtime } from '../context/RealtimeContext';
import { WHATSAPP_STATUS_META } from '../lib/format';

export default function WhatsAppPage() {
  const { whatsapp } = useRealtime();
  const meta = WHATSAPP_STATUS_META[whatsapp.status] || WHATSAPP_STATUS_META.disconnected;
  const tone =
    whatsapp.status === 'connected' ? 'success' : ['qr', 'connecting'].includes(whatsapp.status) ? 'warning' : 'neutral';

  return (
    <div className="flex h-[calc(100vh-9.5rem)] min-h-[540px] flex-col gap-4 overflow-hidden">
      <PageHeader
        className="shrink-0"
        eyebrow="Workspace"
        title="WhatsApp"
        description="Tautkan akun dengan QR, pantau pesan masuk secara real-time, dan arsipkan ulang media dari riwayat chat."
        actions={
          <Badge tone={tone} dot>
            {meta.label}
            {whatsapp.status === 'connected' && whatsapp.user?.number ? ` · +${whatsapp.user.number}` : ''}
          </Badge>
        }
      />

      <div className="grid min-h-0 flex-1 gap-4 overflow-hidden xl:grid-cols-[340px_minmax(0,1fr)]">
        <div className="min-h-0 overflow-hidden">
          <ConnectionPanel />
        </div>
        <div className="min-h-0 overflow-hidden">
          <ChatWorkspace />
        </div>
      </div>
    </div>
  );
}
