import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, Download, Loader2, X } from 'lucide-react';
import type { CardThemeId, InboxMessage } from '../types/message';
import {
  exportMessageCardPngBlob,
  renderMessageCardToCanvas,
} from '../utils/exportCardPng';

interface ExportCardModalProps {
  message: InboxMessage | null;
  defaultWatermark: string;
  onClose: () => void;
}

const THEME_OPTIONS: Array<{ id: CardThemeId; label: string }> = [
  { id: 'clean-white', label: 'Putih Bersih' },
  { id: 'blue-focus', label: 'Biru Fokus' },
  { id: 'slate-dark', label: 'Gelap Minimal' },
];

export function ExportCardModal({
  message,
  defaultWatermark,
  onClose,
}: ExportCardModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [theme, setTheme] = useState<CardThemeId>('clean-white');
  const [watermark, setWatermark] = useState(defaultWatermark);
  const [isRendering, setIsRendering] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const canCopyImage =
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard?.write === 'function' &&
    typeof ClipboardItem !== 'undefined';

  useEffect(() => {
    setWatermark(defaultWatermark);
  }, [defaultWatermark]);

  useEffect(() => {
    if (!message) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [message, onClose]);

  useEffect(() => {
    if (!message) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    setIsRendering(true);
    setExportError(null);

    renderMessageCardToCanvas(canvas, {
      senderName: message.sender_name,
      message: message.message,
      watermark,
      theme,
    })
      .catch(() => {
        if (!cancelled) {
          setExportError('Gagal merender pratinjau kartu.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsRendering(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [message, theme, watermark]);

  async function handleDownload() {
    if (!message) return;
    setIsExporting(true);
    setExportError(null);

    try {
      const blob = await exportMessageCardPngBlob({
        senderName: message.sender_name,
        message: message.message,
        watermark,
        theme,
      });

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const safeSender = (message.sender_name || 'anonim')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 20);
      anchor.href = url;
      anchor.download = `qna-${safeSender || 'anonim'}-${message.id.slice(0, 6)}.png`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError('Gagal mengunduh gambar PNG.');
    } finally {
      setIsExporting(false);
    }
  }

  async function handleCopyImage() {
    if (!message || !canCopyImage) return;
    setIsExporting(true);
    setExportError(null);

    try {
      const blob = await exportMessageCardPngBlob({
        senderName: message.sender_name,
        message: message.message,
        watermark,
        theme,
      });
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setExportError('Browser tidak mengizinkan salin gambar langsung. Gunakan Unduh PNG.');
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <AnimatePresence>
      {message && (
        <motion.div
          key="export-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            key="export-modal-sheet"
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="max-h-[94vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-3xl sm:p-6"
          >
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2
                  id="export-modal-title"
                  className="font-display text-lg font-bold tracking-tight text-slate-900"
                >
                  Export Kartu 4:5
                </h2>
                <p className="text-xs text-slate-500">
                  PNG 1080 × 1350 px · Render langsung di browser
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup modal export"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-[#0066CC]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-12 md:items-start">
              <div className="md:col-span-6">
                <div className="relative mx-auto aspect-[4/5] w-full max-w-[260px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm">
                  <canvas
                    ref={canvasRef}
                    className={`h-full w-full object-contain transition-opacity duration-200 ${
                      isRendering ? 'opacity-0' : 'opacity-100'
                    }`}
                    aria-label="Pratinjau kartu pesan rasio 4:5"
                  />

                  <AnimatePresence>
                    {isRendering && (
                      <motion.div
                        key="canvas-skeleton"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.16 }}
                        className="absolute inset-0 flex flex-col justify-between bg-white p-5"
                      >
                        <div className="skeleton-shimmer h-10 w-full rounded-xl" />
                        <div className="space-y-2.5">
                          <div className="skeleton-shimmer h-4 w-5/6 rounded-md" />
                          <div className="skeleton-shimmer h-4 w-full rounded-md" />
                          <div className="skeleton-shimmer h-4 w-4/6 rounded-md" />
                        </div>
                        <div className="skeleton-shimmer h-4 w-28 rounded-md" />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              <div className="space-y-4 md:col-span-6">
                <div className="space-y-2">
                  <span className="block text-sm font-medium text-slate-800">Gaya Kartu</span>
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                    {THEME_OPTIONS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setTheme(option.id)}
                        className={`relative min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          theme === option.id
                            ? 'text-[#0066CC]'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {theme === option.id && (
                          <motion.span
                            layoutId="export-theme-indicator"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-lg bg-white shadow-xs"
                          />
                        )}
                        <span className="relative z-10">{option.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="watermark-input"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Watermark
                  </label>
                  <input
                    id="watermark-input"
                    type="text"
                    maxLength={40}
                    value={watermark}
                    onChange={(e) => setWatermark(e.target.value)}
                    placeholder="tanya.anonim"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0066CC] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#0066CC]/15"
                  />
                </div>

                {exportError && (
                  <p role="alert" className="text-xs font-medium text-red-600">
                    {exportError}
                  </p>
                )}

                <div className="space-y-2 pt-1">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.985 }}
                    onClick={handleDownload}
                    disabled={isExporting || isRendering}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0066CC] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0052A3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0066CC] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap"
                  >
                    {isExporting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Menyiapkan PNG...</span>
                      </>
                    ) : (
                      <>
                        <Download className="h-4 w-4" aria-hidden="true" />
                        <span>Unduh PNG (4:5)</span>
                      </>
                    )}
                  </motion.button>

                  {canCopyImage && (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.985 }}
                      onClick={handleCopyImage}
                      disabled={isExporting || isRendering}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#0066CC] disabled:opacity-50 whitespace-nowrap"
                    >
                      {copied ? (
                        <>
                          <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                          <span>Gambar tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" aria-hidden="true" />
                          <span>Salin Gambar</span>
                        </>
                      )}
                    </motion.button>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
