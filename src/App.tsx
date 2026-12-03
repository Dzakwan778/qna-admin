import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { InboxDashboard } from './components/InboxDashboard';
import { LoginView } from './components/LoginView';
import type { AuthSession } from './types/message';

export default function App() {
  // Hold bearer session exclusively in React memory (never persisted in localStorage/sessionStorage)
  const [session, setSession] = useState<AuthSession | null>(null);

  const handleLogout = useCallback(() => {
    setSession(null);
  }, []);

  useEffect(() => {
    if (!session?.refreshToken) return;

    const refreshBufferMs = 60_000;
    const delayMs = Math.max(10_000, session.expiresAt - Date.now() - refreshBufferMs);

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/auth/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: session.refreshToken }),
        });

        if (!res.ok) {
          setSession(null);
          return;
        }

        const data = (await res.json()) as AuthSession;
        if (data?.accessToken) {
          setSession(data);
        } else {
          setSession(null);
        }
      } catch {
        // Keep current session until server explicitly rejects
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [session]);

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait">
        {!session ? (
          <motion.div
            key="login-view"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            <LoginView onSuccess={setSession} />
          </motion.div>
        ) : (
          <motion.div
            key="inbox-view"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          >
            <InboxDashboard
              session={session}
              onSessionExpired={handleLogout}
              onLogout={handleLogout}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
