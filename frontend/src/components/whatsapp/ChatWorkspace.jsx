import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, Inbox, RefreshCw, Send } from 'lucide-react';
import { useRealtime, useLiveRefresh, useSocketEvent } from '../../context/RealtimeContext';
import { formatRelative, initials, WHATSAPP_STATUS_META, whatsappTone } from '../../lib/format';
import { useApiQuery } from '../../lib/useApi';
import { cn } from '../../lib/cn';
import { EmptyState } from '../ui/EmptyState';
import { SkeletonList } from '../ui/Skeleton';
import { Badge } from '../ui/Badge';
import { ArchiveMediaDialog } from './ArchiveMediaDialog';
import { MessageBubble } from './MessageBubble';

const NEAR_BOTTOM_PX = 96;
/** Room terakhir yang dibuka — dipulihkan setelah refresh halaman. */
const LAST_CHAT_KEY = 'warsip:whatsapp:lastChat';

function readInitialChatId() {
  if (typeof window === 'undefined') return null;
  try {
    const parsed = Number(window.localStorage.getItem(LAST_CHAT_KEY));
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function messageTime(message) {
  const raw = message?.timestamp || message?.createdAt;
  const time = raw ? new Date(raw).getTime() : 0;
  return Number.isNaN(time) ? 0 : time;
}

/** Gabungkan pesan lama + baru tanpa duplikat (kunci: id database & waMessageId). */
function mergeMessages(existing, incoming) {
  const seenIds = new Set();
  const seenWaIds = new Set();
  const merged = [];
  for (const message of [...(existing || []), ...(incoming || [])]) {
    if (!message) continue;
    if (message.id !== undefined && seenIds.has(message.id)) continue;
    if (message.waMessageId && seenWaIds.has(message.waMessageId)) continue;
    if (message.id !== undefined) seenIds.add(message.id);
    if (message.waMessageId) seenWaIds.add(message.waMessageId);
    merged.push(message);
  }
  return merged.sort((a, b) => messageTime(a) - messageTime(b) || (a.id ?? 0) - (b.id ?? 0));
}

function sortChats(list) {
  return [...list].sort((a, b) => {
    const at = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
    const bt = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
    if (bt !== at) return bt - at;
    return (b.id ?? 0) - (a.id ?? 0);
  });
}

/** Sisipkan / perbarui satu room lalu urutkan ulang (terbaru di atas). */
function upsertChatInto(list, chat) {
  const current = list || [];
  const previous = current.find((item) => item.id === chat.id);
  const next = current.filter((item) => item.id !== chat.id);
  next.push({ ...previous, ...chat });
  return sortChats(next);
}


export function ChatWorkspace() {
  const { whatsapp } = useRealtime();
  const [selectedChatId, setSelectedChatId] = useState(readInitialChatId);
  const [archiveMessage, setArchiveMessage] = useState(null);
  const [hasNewMessages, setHasNewMessages] = useState(false);

  const scrollRef = useRef(null);
  const nearBottomRef = useRef(true);
  const pendingScrollRef = useRef(false);
  const prevCountRef = useRef(0);

  // Sumber data: MySQL lewat REST. Refresh halaman / restart server selalu
  // memuat ulang seluruh daftar chat + riwayat pesan dari database.
  const chatsQuery = useApiQuery('/whatsapp/chats');
  // Safety net: sinkronkan ulang daftar chat bila ada event realtime.
  useLiveRefresh(['whatsapp:message', 'whatsapp:message:updated'], chatsQuery.refresh);
  const chats = chatsQuery.data?.chats ?? [];

  useEffect(() => {
    if (!chats.length) {
      setSelectedChatId(null);
      return;
    }
    if (!selectedChatId || !chats.some((chat) => chat.id === selectedChatId)) {
      setSelectedChatId(chats[0].id);
    }
  }, [chats, selectedChatId]);

  // Ingat room terakhir yang dibuka agar refresh tidak melempar ke chat lain.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (selectedChatId) window.localStorage.setItem(LAST_CHAT_KEY, String(selectedChatId));
      else window.localStorage.removeItem(LAST_CHAT_KEY);
    } catch {
      /* localStorage tidak tersedia (mode privat) */
    }
  }, [selectedChatId]);

  const messagesUrl = selectedChatId ? `/whatsapp/chats/${selectedChatId}/messages?limit=200` : null;
  const messagesQuery = useApiQuery(messagesUrl);

  // Pesan baru via Socket.IO → sisipkan ke state dengan DEDUPLIKASI.
  useSocketEvent('whatsapp:message', (payload) => {
    const chatId = payload?.chatId;
    const incoming = payload?.message;
    if (!chatId || !incoming) return;

    // 1) Daftar "Chat Masuk": last_message + urutan ikut diperbarui.
    if (payload.chat) {
      chatsQuery.setData((prev) => ({
        ...(prev || {}),
        chats: upsertChatInto(prev?.chats ?? [], payload.chat),
      }));
    }

    // 2) Isi room aktif: tambahkan pesan tanpa duplikat (cek id & waMessageId).
    if (chatId === selectedChatId) {
      messagesQuery.setData((prev) => {
        if (!prev?.messages || prev.chat?.id !== chatId) return prev; // biarkan fetch awal yang mengisi
        return { ...prev, messages: mergeMessages(prev.messages, [incoming]) };
      });
    }
  });

  useSocketEvent('whatsapp:message:updated', (payload) => {
    if (payload?.chatId === selectedChatId) messagesQuery.refresh({ silent: true });
  });

  const selectedChat = chats.find((chat) => chat.id === selectedChatId) || null;
  const messages = messagesQuery.data?.messages ?? [];
  const loadedChatId = messagesQuery.data?.chat?.id ?? null;

  // Room sudah dibuka → server menandai terbaca; samakan state lokal.
  useEffect(() => {
    if (!loadedChatId) return;
    chatsQuery.setData((prev) => {
      const list = prev?.chats ?? [];
      if (!list.some((chat) => chat.id === loadedChatId && chat.unreadCount > 0)) return prev;
      return {
        ...(prev || {}),
        chats: list.map((chat) => (chat.id === loadedChatId ? { ...chat, unreadCount: 0 } : chat)),
      };
    });
  }, [loadedChatId]);

  const jumpToBottom = (behavior = 'auto') => {
    const element = scrollRef.current;
    if (!element) return;
    if (behavior === 'smooth') {
      element.scrollTo({ top: element.scrollHeight, behavior: 'smooth' });
    } else {
      element.scrollTop = element.scrollHeight;
    }
    nearBottomRef.current = true;
    setHasNewMessages(false);
  };

  // Pindah percakapan → siapkan lompatan otomatis ke pesan terakhir.
  useEffect(() => {
    pendingScrollRef.current = true;
    prevCountRef.current = 0;
    nearBottomRef.current = true;
    setHasNewMessages(false);
  }, [selectedChatId]);

  // Auto-scroll: muat pertama, refresh, chat baru, dan pesan masuk realtime.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !selectedChatId || loadedChatId !== selectedChatId) return;
    if (!messages.length) return;

    const total = messages.length;
    const previous = prevCountRef.current;
    prevCountRef.current = total;

    if (pendingScrollRef.current) {
      pendingScrollRef.current = false;
      requestAnimationFrame(() => jumpToBottom('auto'));
      return;
    }
    if (total > previous) {
      if (nearBottomRef.current) requestAnimationFrame(() => jumpToBottom('smooth'));
      else setHasNewMessages(true);
    }
  }, [messages, selectedChatId, loadedChatId]);

  // Jaga posisi tetap di bawah saat tinggi konten berubah (gambar/thumbnail selesai dimuat).
  useEffect(() => {
    const element = scrollRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    let raf = null;
    const observer = new ResizeObserver(() => {
      if (!nearBottomRef.current || pendingScrollRef.current) return;
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        element.scrollTop = element.scrollHeight;
      });
    });
    observer.observe(element);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [selectedChatId]);

  const handleScroll = () => {
    const element = scrollRef.current;
    if (!element) return;
    const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
    const near = distance <= NEAR_BOTTOM_PX;
    nearBottomRef.current = near;
    if (near && hasNewMessages) setHasNewMessages(false);
  };

  const statusMeta = WHATSAPP_STATUS_META[whatsapp.status] || WHATSAPP_STATUS_META.disconnected;

  return (
    <>
      <section className="flex h-full min-h-0 overflow-hidden rounded-card border border-line bg-surface shadow-soft">
        <div
          className={cn(
            'flex min-h-0 w-full flex-col border-line sm:w-[292px] sm:shrink-0 sm:border-r',
            selectedChatId ? 'hidden sm:flex' : 'flex',
          )}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-3.5">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Chat masuk</p>
              <h2 className="mt-0.5 text-sm font-semibold text-ink">Percakapan bot</h2>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-line bg-surface-muted px-2 py-0.5 font-mono text-[9px] text-faint">
                {chats.length}
              </span>
              <button
                type="button"
                onClick={() => chatsQuery.refresh({ silent: true })}
                className="rounded-md p-1.5 text-faint transition-colors hover:bg-surface-muted hover:text-ink"
                aria-label="Muat ulang chat"
              >
                <RefreshCw size={13} className={chatsQuery.loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {chatsQuery.loading && !chatsQuery.data ? (
              <SkeletonList rows={5} className="px-4 py-4" />
            ) : chats.length === 0 ? (
              <EmptyState
                compact
                icon={Inbox}
                title="Belum ada chat"
                description={
                  whatsapp.status === 'connected'
                    ? 'Kirim file ke nomor bot untuk memulai percakapan.'
                    : 'Hubungkan WhatsApp lalu kirim file ke bot untuk melihat chat di sini.'
                }
                className="m-3 rounded-field border-0 bg-surface-muted/40"
              />
            ) : (
              <ul className="divide-y divide-line/60">
                {chats.map((chat) => (
                  <li key={chat.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedChatId(chat.id)}
                      className={cn(
                        'flex w-full items-start gap-3 px-4 py-3 text-left transition-colors',
                        chat.id === selectedChatId ? 'bg-accent-soft/70' : 'hover:bg-surface-muted/60',
                      )}
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-[11px] font-semibold text-ink-soft">
                        {initials(chat.name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-semibold text-ink">{chat.name}</p>
                          <span className="flex shrink-0 items-center gap-1.5">
                            {chat.unreadCount > 0 ? (
                              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 font-mono text-[9px] font-semibold text-accent-ink">
                                {chat.unreadCount}
                              </span>
                            ) : null}
                            <span className="font-mono text-[9px] text-faint">
                              {formatRelative(chat.lastMessageAt)}
                            </span>
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-1 text-[11px] text-muted">
                          {chat.lastMessage || 'Belum ada pesan'}
                        </p>
                        {chat.phone ? <p className="mt-0.5 font-mono text-[9px] text-faint">+{chat.phone}</p> : null}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className={cn('min-h-0 min-w-0 flex-1 flex-col', selectedChatId ? 'flex' : 'hidden sm:flex')}>
          {selectedChat ? (
            <>
              <div className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3">
                <button
                  type="button"
                  onClick={() => setSelectedChatId(null)}
                  className="rounded-md p-1.5 text-faint transition-colors hover:bg-surface-muted hover:text-ink sm:hidden"
                  aria-label="Kembali ke daftar chat"
                >
                  <ArrowLeft size={16} />
                </button>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface-muted text-[11px] font-semibold text-ink-soft">
                  {initials(selectedChat.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{selectedChat.name}</p>
                  <p className="truncate font-mono text-[10px] text-faint">
                    {selectedChat.phone ? `+${selectedChat.phone}` : selectedChat.jid}
                  </p>
                </div>
                <Badge tone={whatsappTone(whatsapp.status)} dot>
                  {statusMeta.label}
                </Badge>
              </div>

              <div className="relative min-h-0 flex-1">
                <div
                  ref={scrollRef}
                  onScroll={handleScroll}
                  className="h-full min-h-0 space-y-3 overflow-y-auto overscroll-contain bg-surface-muted/20 px-4 py-4 pb-6"
                >
                  {messagesQuery.error ? (
                    <p className="rounded-field border border-danger/25 bg-danger-soft px-3 py-2 text-[11px] text-danger">
                      {messagesQuery.error}
                    </p>
                  ) : null}
                  {messagesQuery.loading && !messagesQuery.data ? (
                    <SkeletonList rows={5} />
                  ) : messages.length === 0 ? (
                    <EmptyState
                      compact
                      icon={Inbox}
                      title="Belum ada pesan"
                      description="Balasan bot dan pesan masuk akan tampil di sini secara real-time."
                      className="rounded-field border-0 bg-surface-muted/40"
                    />
                  ) : (
                    messages.map((message) => (
                      <MessageBubble key={message.id} message={message} onArchive={setArchiveMessage} />
                    ))
                  )}
                </div>

                {hasNewMessages ? (
                  <button
                    type="button"
                    onClick={() => jumpToBottom('smooth')}
                    className="animate-rise absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[11px] font-medium text-ink shadow-lift transition-colors hover:bg-surface-muted"
                  >
                    <ArrowDown size={12} />
                    Pesan baru
                  </button>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center gap-2 border-t border-line px-4 py-2.5">
                <span className="flex h-8 flex-1 items-center rounded-full border border-dashed border-line bg-surface px-3 font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
                  Bot membalas otomatis · dashboard hanya memantau
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-line text-faint">
                  <Send size={12} />
                </span>
              </div>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState
                icon={Inbox}
                title="Pilih percakapan"
                description="Pilih chat di samping untuk melihat pesan, media, dan tombol arsip ulang."
                className="border-0 bg-transparent"
              />
            </div>
          )}
        </div>
      </section>

      <ArchiveMediaDialog
        message={archiveMessage}
        open={Boolean(archiveMessage)}
        onClose={() => setArchiveMessage(null)}
        onSaved={() => {
          messagesQuery.refresh({ silent: true });
          chatsQuery.refresh({ silent: true });
        }}
      />
    </>
  );
}
