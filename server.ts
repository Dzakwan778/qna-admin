import 'dotenv/config';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createServer as createViteServer } from 'vite';

const PORT = 3000;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOGIN_WINDOW_MS = 5 * 60_000;
const LOGIN_MAX_ATTEMPTS = 12;

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const loginAttempts = new Map<string, RateLimitEntry>();

setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of loginAttempts.entries()) {
    if (now > entry.resetAt) {
      loginAttempts.delete(ip);
    }
  }
}, LOGIN_WINDOW_MS).unref();

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function isLoginRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return false;
  }
  if (entry.count >= LOGIN_MAX_ATTEMPTS) {
    return true;
  }
  entry.count += 1;
  return false;
}

function getSupabaseCredentials(): { url: string; anonKey: string } | null {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  ).trim();
  const anonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!url || !anonKey) {
    return null;
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
  } catch {
    return null;
  }

  return { url, anonKey };
}

function isAllowedAdminEmail(email: string | undefined): boolean {
  const configuredAdmin = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (!configuredAdmin) {
    return true;
  }
  return (email || '').trim().toLowerCase() === configuredAdmin;
}

interface AuthenticatedRequest extends Request {
  supabaseClient?: SupabaseClient;
  authUser?: { id: string; email: string };
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const creds = getSupabaseCredentials();
  if (!creds) {
    res.status(503).json({
      error:
        'Konfigurasi Supabase belum tersedia. Tambahkan SUPABASE_URL dan SUPABASE_ANON_KEY di Secrets / .env.',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan login terlebih dahulu.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Token sesi tidak valid.' });
    return;
  }

  const verifier = createClient(creds.url, creds.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await verifier.auth.getUser(token);
  if (error || !data.user) {
    res.status(401).json({ error: 'Sesi sudah berakhir. Silakan login ulang.' });
    return;
  }

  if (!isAllowedAdminEmail(data.user.email)) {
    res.status(403).json({ error: 'Akun ini tidak memiliki akses ke kotak masuk admin.' });
    return;
  }

  // Create per-request Supabase client bound to the authenticated user's JWT so RLS is enforced
  req.supabaseClient = createClient(creds.url, creds.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
  req.authUser = {
    id: data.user.id,
    email: data.user.email || '',
  };

  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/config', (_req: Request, res: Response) => {
    const watermarkLabel =
      (process.env.WATERMARK_LABEL || process.env.OWNER_DISPLAY_NAME || '').trim() ||
      'tanya.anonim';
    res.json({ watermarkLabel });
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (isLoginRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan login. Silakan tunggu beberapa menit.',
      });
      return;
    }

    const creds = getSupabaseCredentials();
    if (!creds) {
      res.status(503).json({
        error:
          'Konfigurasi Supabase belum tersedia. Tambahkan SUPABASE_URL dan SUPABASE_ANON_KEY terlebih dahulu.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const email = typeof body?.email === 'string' ? body.email.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email dan password wajib diisi.' });
      return;
    }

    if (!isAllowedAdminEmail(email)) {
      res.status(403).json({ error: 'Email ini tidak terdaftar sebagai pemilik admin.' });
      return;
    }

    const supabase = createClient(creds.url, creds.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.session || !data.user) {
      res.status(401).json({ error: 'Email atau password salah.' });
      return;
    }

    res.json({
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: (data.session.expires_at ?? Math.floor(Date.now() / 1000) + 3600) * 1000,
      user: {
        id: data.user.id,
        email: data.user.email || email,
      },
    });
  });

  app.post('/api/auth/refresh', async (req: Request, res: Response) => {
    const creds = getSupabaseCredentials();
    if (!creds) {
      res.status(503).json({ error: 'Konfigurasi Supabase belum tersedia.' });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const refreshToken = typeof body?.refreshToken === 'string' ? body.refreshToken.trim() : '';
    if (!refreshToken) {
      res.status(400).json({ error: 'Refresh token wajib disertakan.' });
      return;
    }

    const supabase = createClient(creds.url, creds.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data.session || !data.user) {
      res.status(401).json({ error: 'Sesi tidak dapat diperbarui. Silakan login ulang.' });
      return;
    }

    if (!isAllowedAdminEmail(data.user.email)) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }

    res.json({
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: (data.session.expires_at ?? Math.floor(Date.now() / 1000) + 3600) * 1000,
      user: {
        id: data.user.id,
        email: data.user.email || '',
      },
    });
  });

  app.get('/api/messages', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const supabase = req.supabaseClient!;
    const { data, error } = await supabase
      .from('messages')
      .select('id, sender_name, message, is_read, is_archived, created_at')
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) {
      console.error('Supabase select error:', error.code || error.message);
      res.status(500).json({ error: 'Gagal memuat daftar pesan dari database.' });
      return;
    }

    res.json({ messages: data || [] });
  });

  app.patch('/api/messages/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const id = req.params.id;
    if (!UUID_REGEX.test(id)) {
      res.status(400).json({ error: 'ID pesan tidak valid.' });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ error: 'Format pembaruan tidak valid.' });
      return;
    }

    const updates: { is_read?: boolean; is_archived?: boolean } = {};
    if (typeof body.is_read === 'boolean') {
      updates.is_read = body.is_read;
    }
    if (typeof body.is_archived === 'boolean') {
      updates.is_archived = body.is_archived;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: 'Tidak ada perubahan status yang valid.' });
      return;
    }

    const supabase = req.supabaseClient!;
    const { data, error } = await supabase
      .from('messages')
      .update(updates)
      .eq('id', id)
      .select('id, sender_name, message, is_read, is_archived, created_at')
      .single();

    if (error) {
      console.error('Supabase update error:', error.code || error.message);
      res.status(500).json({ error: 'Gagal memperbarui status pesan.' });
      return;
    }

    res.json({ message: data });
  });

  app.delete('/api/messages/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const id = req.params.id;
    if (!UUID_REGEX.test(id)) {
      res.status(400).json({ error: 'ID pesan tidak valid.' });
      return;
    }

    const supabase = req.supabaseClient!;
    const { error } = await supabase.from('messages').delete().eq('id', id);

    if (error) {
      console.error('Supabase delete error:', error.code || error.message);
      res.status(500).json({ error: 'Gagal menghapus pesan.' });
      return;
    }

    res.json({ ok: true, id });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
