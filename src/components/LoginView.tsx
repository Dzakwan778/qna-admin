import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import type { AuthSession } from '../types/message';

interface LoginViewProps {
  onSuccess: (session: AuthSession) => void;
}

export function LoginView({ onSuccess }: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('Masukkan email dan password akun admin Anda.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail, password }),
      });

      const payload = (await response.json().catch(() => ({}))) as Partial<AuthSession> & {
        error?: string;
      };

      if (!response.ok || !payload.accessToken || !payload.user) {
        if (payload.error) {
          setErrorMessage(payload.error);
        } else if (response.status === 404 || response.status === 405) {
          setErrorMessage('Endpoint API login tidak ditemukan di deployment server.');
        } else if (response.status >= 500) {
          setErrorMessage(`Terjadi kendala pada server (${response.status}).`);
        } else {
          setErrorMessage('Email atau password tidak valid.');
        }
        return;
      }

      onSuccess({
        accessToken: payload.accessToken,
        refreshToken: payload.refreshToken || '',
        expiresAt: payload.expiresAt || Date.now() + 3600_000,
        user: payload.user,
      });
    } catch {
      setErrorMessage('Gagal terhubung ke server. Periksa koneksi internet Anda.');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-4 py-10 text-slate-900">
      <div className="w-full max-w-[400px]">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="mb-7 text-center"
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.32, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
            className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-white text-[#0066CC] shadow-[0_6px_20px_rgba(0,102,204,0.12)] ring-1 ring-slate-200/80"
          >
            <Lock className="h-6 w-6" aria-hidden="true" />
          </motion.div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 text-balance">
            Kotak Masuk Pribadi
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Masuk untuk membaca dan mengekspor pesan.
          </p>
        </motion.div>

        <motion.form
          onSubmit={handleSubmit}
          noValidate
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-[0_10px_30px_rgba(15,23,42,0.05)] sm:p-7"
        >
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="admin-email" className="block text-sm font-medium text-slate-800">
                Email
              </label>
              <input
                id="admin-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="nama@email.com"
                className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-[15px] text-slate-900 placeholder:text-slate-400 transition-colors duration-150 focus:border-[#0066CC] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#0066CC]/15"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="admin-password" className="block text-sm font-medium text-slate-800">
                Password
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="Masukkan password"
                  className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-12 pl-4 text-[15px] text-slate-900 placeholder:text-slate-400 transition-colors duration-150 focus:border-[#0066CC] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#0066CC]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  className="absolute top-1/2 right-1.5 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-[#0066CC]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <AnimatePresence mode="wait">
              {errorMessage && (
                <motion.div
                  key="login-error"
                  role="alert"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <motion.button
              type="submit"
              disabled={isLoading}
              whileTap={{ scale: 0.985 }}
              className="mt-1 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0066CC] px-6 py-3 text-[15px] font-semibold text-white transition-colors duration-150 hover:bg-[#0052A3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0066CC] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Memeriksa sesi...</span>
                </>
              ) : (
                <span>Masuk</span>
              )}
            </motion.button>
          </div>
        </motion.form>

        <p className="mt-5 text-center text-xs text-slate-500">
          Khusus pemilik · Tanpa pendaftaran publik
        </p>
      </div>
    </main>
  );
}
