import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  ArchiveRestore,
  ImageDown,
  Inbox,
  LogOut,
  Mail,
  MailOpen,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type { AuthSession, InboxMessage } from '../types/message';
import { ExportCardModal } from './ExportCardModal';

interface InboxDashboardProps {
  session: AuthSession;
  onSessionExpired: () => void;
  onLogout: () => void;
}

type SimpleFilter = 'all' | 'unread' | 'archived';

const FILTER_TABS: Array<{ id: SimpleFilter; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'unread', label: 'Belum Dibaca' },
  { id: 'archived', label: 'Arsip' },
];

function formatRelativeDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';

  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return 'Baru saja';
  if (diffMins < 60) return `${diffMins} mnt lalu`;

  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;

  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function InboxSkeletonList() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Memuat pesan masuk">
      {[0, 1, 2, 3].map((index) => (
        <motion.div
          key={index}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: index * 0.05, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-2xl border border-slate-200/80 bg-white p-5"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="skeleton-shimmer h-4 w-28 rounded-md" />
              <div className="skeleton-shimmer h-3.5 w-10 rounded-md" />
            </div>
            <div className="skeleton-shimmer h-3.5 w-16 rounded-md" />
          </div>

          <div className="mt-4 space-y-2.5">
            <div className="skeleton-shimmer h-4 w-full rounded-md" />
            <div className="skeleton-shimmer h-4 w-5/6 rounded-md" />
            <div className="skeleton-shimmer h-4 w-2/3 rounded-md" />
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
            <div className="skeleton-shimmer h-10 w-32 rounded-xl" />
            <div className="flex items-center gap-2">
              <div className="skeleton-shimmer h-10 w-10 rounded-xl" />
              <div className="skeleton-shimmer h-10 w-10 rounded-xl" />
              <div className="skeleton-shimmer h-10 w-10 rounded-xl" />
            </div>
          </div>
        </motion.div>
      ))}
    </div>
  );
}

export function InboxDashboard({
  session,
  onSessionExpired,
  onLogout,
}: InboxDashboardProps) {
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState<SimpleFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingActionId, setPendingActionId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [exportTarget, setExportTarget] = useState<InboxMessage | null>(null);
  const [defaultWatermark, setDefaultWatermark] = useState('tanya.anonim');

  const fetchMessages = useCallback(
    async (showSkeleton = false) => {
      if (showSkeleton) {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }
      setErrorMessage(null);

      try {
        const response = await fetch('/api/messages', {
          headers: {
            Authorization: `Bearer ${session.accessToken}`,
          },
        });

        if (response.status === 401 || response.status === 403) {
          onSessionExpired();
          return;
        }

        const payload = (await response.json().catch(() => ({}))) as {
          messages?: InboxMessage[];
          error?: string;
        };

        if (!response.ok) {
          setErrorMessage(payload.error || 'Gagal memuat pesan.');
          return;
        }

        setMessages(payload.messages || []);
      } catch {
        setErrorMessage('Tidak dapat terhubung ke server.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [onSessionExpired, session.accessToken],
  );

  useEffect(() => {
    void fetchMessages(true);
  }, [fetchMessages]);

  useEffect(() => {
    let active = true;
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { watermarkLabel?: string } | null) => {
        if (active && data?.watermarkLabel) {
          setDefaultWatermark(data.watermarkLabel);
        }
      })
      .catch(() => {
        // Keep default watermark silently
      });
    return () => {
      active = false;
    };
  }, []);

  const unreadCount = useMemo(
    () => messages.filter((m) => !m.is_archived && !m.is_read).length,
    [messages],
  );

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((item) => {
      if (filter === 'all' && item.is_archived) return false;
      if (filter === 'unread' && (item.is_archived || item.is_read)) return false;
      if (filter === 'archived' && !item.is_archived) return false;

      if (!q) return true;
      return (
        item.sender_name.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q)
      );
    });
  }, [filter, messages, searchQuery]);

  async function updateMessageStatus(
    id: string,
    patch: { is_read?: boolean; is_archived?: boolean },
  ) {
    setPendingActionId(id);
    try {
      const response = await fetch(`/api/messages/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.accessToken}`,
        },
        body: JSON.stringify(patch),
      });

      if (response.status === 401 || response.status === 403) {
        onSessionExpired();
        return;
      }

      const payload = (await response.json().catch(() => ({}))) as {
        message?: InboxMessage;
        error?: string;
      };

      if (!response.ok || !payload.message) {
        setErrorMessage(payload.error || 'Gagal memperbarui status pesan.');
        return;
      }

      setMessages((prev) =>
        prev.map((m) => (m.id === id ? payload.message! : m)),
      );
    } catch {
      setErrorMessage('Gagal memperbarui pesan.');
    } finally {
      setPendingActionId(null);
    }
  }

  async function handleDeleteMessage(id: string) {
    setPendingActionId(id);
    try {
      const response = await fetch(`/api/messages/${id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
        },
      });

      if (response.status === 401 || response.status === 403) {
        onSessionExpired();
        return;
      }

      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setErrorMessage(payload.error || 'Gagal menghapus pesan.');
        return;
      }

      setMessages((prev) => prev.filter((m) => m.id !== id));
      setConfirmDeleteId(null);
    } catch {
      setErrorMessage('Gagal menghapus pesan.');
    } finally {
      setPendingActionId(null);
    }
  }

  function handleOpenExport(item: InboxMessage) {
    setExportTarget(item);
    if (!item.is_read) {
      void updateMessageStatus(item.id, { is_read: true });
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* Compact Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0066CC] text-white">
              <Inbox className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="font-display text-base font-bold tracking-tight text-slate-900">
              Kotak Masuk
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => void fetchMessages(true)}
              disabled={isRefreshing || isLoading}
              aria-label="Muat ulang pesan"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-[#0066CC] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${isRefreshing || isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={onLogout}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-[#0066CC] whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Keluar</span>
            </motion.button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Simple Filter & Search Controls */}
        <section className="mb-6 space-y-3">
          <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
            <span className="truncate">{session.user.email}</span>
            <span className="font-mono-tabular shrink-0 font-medium text-[#0066CC]">
              {unreadCount} belum dibaca
            </span>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="tablist"
              aria-label="Filter pesan"
              className="grid grid-cols-3 rounded-xl bg-slate-200/70 p-1 sm:inline-flex"
            >
              {FILTER_TABS.map((tab) => {
                const isActive = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    aria-selected={isActive}
                    type="button"
                    onClick={() => {
                      setFilter(tab.id);
                      setConfirmDeleteId(null);
                    }}
                    className={`relative min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      isActive ? 'text-[#0066CC]' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="inbox-filter-indicator"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-white shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:max-w-[240px]">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari pesan..."
                aria-label="Cari pesan"
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#0066CC] focus:outline-none focus:ring-3 focus:ring-[#0066CC]/15"
              />
            </div>
          </div>
        </section>

        <AnimatePresence>
          {errorMessage && (
            <motion.div
              key="inbox-error"
              role="alert"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => void fetchMessages(true)}
                className="font-semibold underline whitespace-nowrap shrink-0"
              >
                Coba Lagi
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Stream of Message Cards */}
        <AnimatePresence mode="wait">
          {isLoading ? (
            <motion.div
              key="skeleton-state"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
            >
              <InboxSkeletonList />
            </motion.div>
          ) : filteredMessages.length === 0 ? (
            <motion.div
              key="empty-state"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-3xl border border-slate-200/90 bg-white px-6 py-16 text-center shadow-[0_6px_24px_rgba(15,23,42,0.03)]"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <Inbox className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 font-display text-base font-semibold text-slate-900">
                {searchQuery || filter !== 'all'
                  ? 'Tidak ada pesan ditemukan'
                  : 'Kotak masuk masih kosong'}
              </h2>
              <p className="mt-1.5 text-sm text-slate-500">
                {searchQuery || filter !== 'all'
                  ? 'Coba ubah tab filter atau kata kunci pencarian.'
                  : 'Pesan baru yang dikirim lewat Website 1 akan tampil di sini.'}
              </p>
              {(searchQuery || filter !== 'all') && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => {
                    setFilter('all');
                    setSearchQuery('');
                  }}
                  className="mt-5 inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Reset Filter
                </motion.button>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="message-list"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-3.5"
            >
              <AnimatePresence initial={false}>
                {filteredMessages.map((item, index) => {
                  const isBusy = pendingActionId === item.id;
                  const isConfirmingDelete = confirmDeleteId === item.id;

                  return (
                    <motion.article
                      key={item.id}
                      layout
                      initial={{ opacity: 0, y: 14, scale: 0.985 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.96, y: -8 }}
                      transition={{
                        duration: 0.24,
                        delay: Math.min(index * 0.035, 0.2),
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_4px_18px_rgba(15,23,42,0.03)] transition-shadow duration-200 hover:shadow-[0_8px_24px_rgba(15,23,42,0.06)]"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`truncate text-sm ${
                              item.is_read
                                ? 'font-semibold text-slate-700'
                                : 'font-bold text-slate-900'
                            }`}
                          >
                            {item.sender_name || 'Anonim'}
                          </span>
                          {!item.is_read && (
                            <span className="text-xs font-semibold text-[#0066CC] shrink-0">
                              · Baru
                            </span>
                          )}
                        </div>

                        <time
                          dateTime={item.created_at}
                          className="font-mono-tabular shrink-0 text-xs text-slate-400"
                        >
                          {formatRelativeDate(item.created_at)}
                        </time>
                      </div>

                      <p className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800">
                        {item.message}
                      </p>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          onClick={() => handleOpenExport(item)}
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#0066CC] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0052A3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0066CC] whitespace-nowrap shrink-0"
                        >
                          <ImageDown className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Export 4:5</span>
                        </motion.button>

                        <div className="flex items-center gap-1.5">
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.95 }}
                            disabled={isBusy}
                            onClick={() =>
                              void updateMessageStatus(item.id, {
                                is_read: !item.is_read,
                              })
                            }
                            aria-label={
                              item.is_read ? 'Tandai belum dibaca' : 'Tandai sudah dibaca'
                            }
                            title={
                              item.is_read ? 'Tandai belum dibaca' : 'Tandai sudah dibaca'
                            }
                            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
                          >
                            {item.is_read ? (
                              <Mail className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <MailOpen className="h-4 w-4 text-[#0066CC]" aria-hidden="true" />
                            )}
                          </motion.button>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.95 }}
                            disabled={isBusy}
                            onClick={() =>
                              void updateMessageStatus(item.id, {
                                is_archived: !item.is_archived,
                              })
                            }
                            aria-label={
                              item.is_archived ? 'Keluarkan dari arsip' : 'Arsipkan pesan'
                            }
                            title={
                              item.is_archived ? 'Keluarkan dari arsip' : 'Arsipkan pesan'
                            }
                            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
                          >
                            {item.is_archived ? (
                              <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Archive className="h-4 w-4" aria-hidden="true" />
                            )}
                          </motion.button>

                          <AnimatePresence mode="wait" initial={false}>
                            {isConfirmingDelete ? (
                              <motion.div
                                key="confirm-delete"
                                initial={{ opacity: 0, scale: 0.94 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.94 }}
                                transition={{ duration: 0.15 }}
                                className="flex items-center gap-1"
                              >
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteMessage(item.id)}
                                  className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 whitespace-nowrap"
                                >
                                  Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                                >
                                  Batal
                                </button>
                              </motion.div>
                            ) : (
                              <motion.button
                                key="delete-trigger"
                                type="button"
                                whileTap={{ scale: 0.95 }}
                                onClick={() => setConfirmDeleteId(item.id)}
                                aria-label="Hapus pesan"
                                title="Hapus pesan"
                                initial={{ opacity: 0, scale: 0.94 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.94 }}
                                transition={{ duration: 0.15 }}
                                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-red-200 bg-white text-red-600 transition-colors hover:bg-red-50"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </motion.button>
                            )}
                          </AnimatePresence>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <ExportCardModal
        message={exportTarget}
        defaultWatermark={defaultWatermark}
        onClose={() => setExportTarget(null)}
      />
    </div>
  );
}
