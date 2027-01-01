import express, { type Request, type Response } from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { WebSocketServer } from 'ws';
import {
  InteractionStatus,
  Modality,
  ThinkingLevel,
  type LiveServerMessage,
} from '@google/genai';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  deleteChatMessage,
  getChatAttachment,
  getChatMessageById,
  getWorkspaceMedia,
  insertChatMessage,
  insertWorkspaceMedia,
  listChatMessages,
  listChatThreads,
  markChatThreadRead,
  type ChatMsgType,
  type ChatSenderRole,
} from './src/db/chat.ts';
import {
  buildLiveConferenceInstruction,
  classifyItemFromImage,
  GeminiConfigError,
  getLiveClient,
  LIVE_AGENT_TOOLS,
  runAutonomousBriefing,
  runDaftarAgent,
  runLiveRoundtable,
  synthesizeRoundtableSpeech,
  type AgentHistoryItem,
  type AgentKind,
} from './src/lib/geminiServer.ts';
import { isSqlConfigured } from './src/db/index.ts';
import {
  ensureWorkspaceMembership,
  findWorkerCodeConflict,
  findWorkersByCode,
  getOrCreateUser,
  getWorkspaceSnapshot,
  isWorkspaceMember,
  listRegisteredMembers,
  listWorkspaceSnapshots,
  upsertWorkspaceSnapshot,
  upsertWorkspaceSnapshotsBatch,
} from './src/db/users.ts';

async function checkWorkspaceAccess(
  workspaceId: string,
  uid: string,
  userId: number,
  displayName: string,
): Promise<boolean> {
  if (await isWorkspaceMember(workspaceId, userId)) return true;
  // In ephemeral in-memory mode (no SQL_* env vars), restore the verified owner's
  // access to their own UID-keyed workspace after server restarts.
  if (!isSqlConfigured && workspaceId === uid) {
    await ensureWorkspaceMembership(workspaceId, displayName || 'Daftarim Business', uid, userId, 'owner');
    return true;
  }
  return false;
}

dotenv.config({ path: ['.env.local', '.env.development.local', '.env'], quiet: true });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '14mb' }));

// Worker session signing key (reads SESSION_SECRET env var, falls back to per-process CSPRNG)
const WORKER_SESSION_SECRET =
  process.env['SESSION_SECRET'] || crypto.randomBytes(32).toString('hex');
const WORKER_COOKIE = 'daftarim_ws';
const WORKER_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface WorkerSessionPayload {
  wid: string;
  wname: string;
  rid: string;
  rname: string;
  codeHash: string;
  exp: number;
}

const DEFAULT_WORKER_PERMS = {
  a: false,
  b: false,
  k: false,
  v: false,
  p: false,
  s: false,
  y: true,
  yCost: false,
  ySell: false,
  yExp: false,
  yStat: false,
  yAccept: false,
};

type WorkerPerms = typeof DEFAULT_WORKER_PERMS;

const extractWorkerPerms = (payload: Record<string, unknown> | undefined): WorkerPerms => {
  const offObj =
    payload?.off && typeof payload.off === 'object'
      ? (payload.off as Record<string, unknown>)
      : undefined;
  const raw = (
    offObj?.perms && typeof offObj.perms === 'object'
      ? offObj.perms
      : payload?.perms && typeof payload.perms === 'object'
        ? payload.perms
        : {}
  ) as Record<string, unknown>;
  return {
    a: Boolean(raw.a),
    b: Boolean(raw.b),
    k: Boolean(raw.k),
    v: Boolean(raw.v),
    p: Boolean(raw.p),
    s: Boolean(raw.s),
    y: raw.y !== false,
    yCost: Boolean(raw.yCost),
    ySell: Boolean(raw.ySell),
    yExp: Boolean(raw.yExp),
    yStat: Boolean(raw.yStat),
    yAccept: Boolean(raw.yAccept),
  };
};

const hashCode = (raw: string) =>
  crypto.createHash('sha256').update(raw.toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex').slice(0, 24);

const signWorkerToken = (payload: WorkerSessionPayload): string => {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', WORKER_SESSION_SECRET)
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
};

const verifyWorkerToken = (token: string): WorkerSessionPayload | null => {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  if (!data || !sig) return null;
  const expected = crypto
    .createHmac('sha256', WORKER_SESSION_SECRET)
    .update(data)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as WorkerSessionPayload;
    if (!parsed.wid || !parsed.rid || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

const parseCookieToken = (req: Request): string => {
  const header = req.headers.cookie || '';
  const match = header
    .split(';')
    .map((p) => p.trim())
    .find((p) => p.startsWith(`${WORKER_COOKIE}=`));
  if (!match) return '';
  return decodeURIComponent(match.slice(WORKER_COOKIE.length + 1));
};

const getWorkerTokenFromReq = (req: Request): { token: string; fromCookie: boolean } => {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer && bearer.split('.').length === 2) {
      return { token: bearer, fromCookie: false };
    }
  }
  const cookieToken = parseCookieToken(req);
  if (cookieToken) {
    return { token: cookieToken, fromCookie: true };
  }
  return { token: '', fromCookie: false };
};

const checkCookieCsrf = (req: Request): boolean => {
  if (req.headers['x-requested-with'] === 'Daftarim') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  if (origin && host) {
    try {
      return new URL(origin).host === host.split(',')[0].trim();
    } catch {
      return false;
    }
  }
  return false;
};

const isHttpsRequest = (req: Request): boolean => {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || xfProto === 'https';
};

const setWorkerCookie = (req: Request, res: Response, token: string) => {
  const base = `${WORKER_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; Max-Age=${Math.floor(WORKER_TTL_MS / 1000)}`;
  res.setHeader(
    'Set-Cookie',
    isHttpsRequest(req) ? `${base}; Secure; SameSite=None; Partitioned` : `${base}; SameSite=Lax`,
  );
};

const clearWorkerCookie = (req: Request, res: Response) => {
  const base = `${WORKER_COOKIE}=; HttpOnly; Path=/; Max-Age=0`;
  res.setHeader(
    'Set-Cookie',
    isHttpsRequest(req) ? `${base}; Secure; SameSite=None; Partitioned` : `${base}; SameSite=Lax`,
  );
};

const resolveAuthenticatedWorker = async (req: Request) => {
  const { token, fromCookie } = getWorkerTokenFromReq(req);
  if (!token) return null;
  const session = verifyWorkerToken(token);
  if (!session) return null;
  const workerSnap = await getWorkspaceSnapshot(session.wid, session.rid);
  if (!workerSnap) return null;
  const payload = (workerSnap.payload || {}) as Record<string, unknown>;
  if (workerSnap.kind !== 'x' && payload.k !== 'x') return null;
  const currentCode = typeof payload.code === 'string' ? payload.code : '';
  if (!currentCode || hashCode(currentCode) !== session.codeHash) return null;
  const perms = extractWorkerPerms(payload);
  return {
    token,
    fromCookie,
    session,
    workerName: String(payload.n || session.rname || 'Xodim'),
    perms,
  };
};

// Health check (does not eagerly probe database)
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Worker ultra-easy login by code (optional business name) — independent of Firestore rules
app.post('/api/worker/login', async (req, res) => {
  try {
    const body = req.body as { code?: unknown; bizName?: unknown };
    const code = typeof body.code === 'string' ? body.code.trim().slice(0, 64) : '';
    const bizName = typeof body.bizName === 'string' ? body.bizName.trim().slice(0, 120) : '';

    if (!bizName) {
      res.status(400).json({ error: 'Kompaniya (Business) nomini kiriting.' });
      return;
    }
    if (code.replace(/[^A-Za-z0-9]/g, '').length < 4) {
      res.status(400).json({ error: 'Xodim kodini kiriting (kamida 4 belgi).' });
      return;
    }

    const matches = await findWorkersByCode(code, bizName);
    if (matches.length === 0) {
      res.status(404).json({
        error: 'Kompaniya nomi yoki xodim kodi noto‘g‘ri. Rahbardan aniq nom va kodni tekshiring.',
      });
      return;
    }
    if (matches.length > 1) {
      res.status(409).json({
        error: 'Bu kod bir nechta xodimga biriktirilgan. Rahbar har bir xodimga alohida kod berishi kerak.',
      });
      return;
    }

    const match = matches[0];
    const perms = extractWorkerPerms(match.payload);
    const workerName = String(match.payload.n || 'Xodim');
    const token = signWorkerToken({
      wid: match.workspaceId,
      wname: match.workspaceName || bizName || 'Daftarim Business',
      rid: match.recordId,
      rname: workerName,
      codeHash: hashCode(code),
      exp: Date.now() + WORKER_TTL_MS,
    });
    setWorkerCookie(req, res, token);
    res.json({
      token,
      workspaceId: match.workspaceId,
      workspaceName: match.workspaceName || bizName || 'Daftarim Business',
      workerRecordId: match.recordId,
      workerName,
      perms,
    });
  } catch (error) {
    console.error('Worker login failed:', error);
    res.status(500).json({ error: 'Kirishda xatolik yuz berdi. Qayta urinib ko‘ring.' });
  }
});

// Restore worker session from HttpOnly cookie or Bearer token
app.get('/api/worker/session', async (req, res) => {
  try {
    const authW = await resolveAuthenticatedWorker(req);
    if (!authW) {
      res.status(401).json({ error: 'No active worker session' });
      return;
    }
    res.json({
      token: authW.token,
      workspaceId: authW.session.wid,
      workspaceName: authW.session.wname,
      workerRecordId: authW.session.rid,
      workerName: authW.workerName,
      perms: authW.perms,
    });
  } catch (error) {
    console.error('Worker session check failed:', error);
    res.status(500).json({ error: 'Session check failed' });
  }
});

app.post('/api/worker/logout', (req, res) => {
  clearWorkerCookie(req, res);
  res.json({ ok: true });
});

// Read workspace snapshots for an authenticated worker (redacts other workers' codes)
app.get('/api/worker/records', async (req, res) => {
  try {
    const authW = await resolveAuthenticatedWorker(req);
    if (!authW) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const allSnaps = await listWorkspaceSnapshots(authW.session.wid);
    const filtered = allSnaps
      .filter((s) => {
        if (s.kind === 'x') {
          return s.recordId === authW.session.rid || authW.perms.b;
        }
        return true;
      })
      .map((s) => {
        if (s.kind === 'x' && s.recordId !== authW.session.rid) {
          const safePayload = { ...(s.payload as Record<string, unknown>) };
          delete safePayload.code;
          return { ...s, payload: safePayload };
        }
        return s;
      });
    res.json({
      snapshots: filtered,
      workerName: authW.workerName,
      perms: authW.perms,
    });
  } catch (error) {
    console.error('Worker records read failed:', error);
    res.status(500).json({ error: 'Failed to load records' });
  }
});

// Persist a permitted record written by an authenticated worker
app.post('/api/worker/record', async (req, res) => {
  try {
    const authW = await resolveAuthenticatedWorker(req);
    if (!authW) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (authW.fromCookie && !checkCookieCsrf(req)) {
      res.status(403).json({ error: 'CSRF check failed' });
      return;
    }

    const body = req.body as {
      recordId?: unknown;
      kind?: unknown;
      payload?: unknown;
      clientAt?: unknown;
    };
    const recordId = typeof body.recordId === 'string' ? body.recordId.trim().slice(0, 128) : '';
    const kind = typeof body.kind === 'string' ? body.kind.trim().slice(0, 16) : 'c';
    const clientAt =
      typeof body.clientAt === 'number' && Number.isFinite(body.clientAt)
        ? Math.floor(body.clientAt)
        : Date.now();

    if (
      !recordId ||
      !/^[A-Za-z0-9_-]+$/.test(recordId) ||
      !body.payload ||
      typeof body.payload !== 'object' ||
      Array.isArray(body.payload)
    ) {
      res.status(400).json({ error: 'Invalid record payload' });
      return;
    }

    const p = authW.perms;

    // Special strict path: workers may ONLY append positive earned work to their OWN record
    if (kind === 'x') {
      if (recordId !== authW.session.rid) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const existing = await getWorkspaceSnapshot(authW.session.wid, authW.session.rid);
      if (!existing || existing.kind !== 'x') {
        res.status(403).json({ error: 'Worker record not found' });
        return;
      }
      const oldPayload = (existing.payload || {}) as Record<string, unknown>;
      const prevOps = Array.isArray(oldPayload.ops)
        ? (oldPayload.ops as Array<Record<string, unknown>>)
        : [];
      const incoming = body.payload as Record<string, unknown>;
      const nextOpsRaw = Array.isArray(incoming.ops)
        ? (incoming.ops as Array<Record<string, unknown>>)
        : [];
      if (nextOpsRaw.length <= prevOps.length) {
        res.status(403).json({ error: 'Faqat yangi bajarilgan ish qo‘shish mumkin' });
        return;
      }
      const addedRaw = nextOpsRaw.slice(prevOps.length);
      const addedSafe: Array<Record<string, unknown>> = [];
      for (const op of addedRaw) {
        const a = Number(op?.a);
        if (
          !op ||
          typeof op !== 'object' ||
          !Number.isFinite(a) ||
          a <= 0 ||
          op.av ||
          op.avq ||
          op.fp ||
          op.fine ||
          op.x
        ) {
          res.status(403).json({ error: 'Faqat ijobiy ish haqi yozish mumkin' });
          return;
        }
        addedSafe.push({
          a: Math.round(a * 100) / 100,
          u: op.u === 'USD' ? 'USD' : 'UZS',
          c: typeof op.c === 'string' ? op.c.trim().slice(0, 200) : '',
          d: typeof op.d === 'string' ? op.d.trim().slice(0, 32) : '',
          m: 'Naqd',
        });
      }
      const mergedSelfPayload: Record<string, unknown> = {
        ...oldPayload,
        ops: [...prevOps, ...addedSafe],
        at: clientAt,
      };
      await upsertWorkspaceSnapshot(
        authW.session.wid,
        recordId,
        'x',
        mergedSelfPayload,
        `worker:${authW.session.rid}`,
        clientAt,
      );
      res.json({ ok: true });
      return;
    }

    const allowed =
      (recordId === 'yordamchi' && p.y) ||
      (recordId === 'rasxod-shablon' && (p.y || p.yExp)) ||
      (recordId.startsWith('kassa-') && p.k) ||
      ((recordId === 'brak' || recordId === 'sozlama' || recordId === 'kategoriyalar') && p.k) ||
      (recordId.startsWith('sotuv-') && p.v) ||
      ((recordId === 'mahsulot' ||
        recordId === 'aksessuar' ||
        recordId === 'aksesuar' ||
        recordId === 'asset' ||
        recordId.startsWith('buyurtma-')) &&
        (p.p || (recordId === 'mahsulot' && p.v))) ||
      ((kind === 'm' || kind === 't') && (p.b || (kind === 'm' && p.v)));

    if (!allowed) {
      res.status(403).json({ error: 'Bu bo‘limga ruxsat berilmagan' });
      return;
    }

    let finalPayload = body.payload as Record<string, unknown>;

    // For yordamchi reports, enforce sub-permissions (yAccept / yCost / ySell / yExp)
    if (recordId === 'yordamchi') {
      const existing = await getWorkspaceSnapshot(authW.session.wid, 'yordamchi');
      const prevOps = Array.isArray((existing?.payload as Record<string, unknown> | undefined)?.ops)
        ? (((existing!.payload as Record<string, unknown>).ops) as Array<Record<string, unknown>>)
        : [];
      const nextOpsRaw = Array.isArray(finalPayload.ops)
        ? (finalPayload.ops as Array<Record<string, unknown>>)
        : [];
      if (!p.yAccept) {
        const nextById = new Map(nextOpsRaw.map((o) => [String(o.id || ''), o]));
        const preserved = prevOps.map((oldOp) => {
          const id = String(oldOp.id || '');
          const candidate = nextById.get(id);
          if (!candidate) return oldOp;
          return {
            ...oldOp,
            ...(p.yCost ? { matPrices: candidate.matPrices } : {}),
            ...(p.ySell ? { sellPrices: candidate.sellPrices } : {}),
            ...(p.yExp ? { itemExpenses: candidate.itemExpenses } : {}),
          };
        });
        const prevIds = new Set(prevOps.map((o) => String(o.id || '')));
        const added = nextOpsRaw
          .filter((o) => !prevIds.has(String(o.id || '')))
          .map((o) => ({
            ...o,
            workerId: authW.session.rid,
            workerName: authW.workerName,
            accepted: false,
            matPrices: p.yCost ? o.matPrices || {} : {},
            sellPrices: p.ySell ? o.sellPrices || {} : {},
            itemExpenses: p.yExp ? o.itemExpenses || {} : {},
          }));
        finalPayload = { ...finalPayload, ops: [...preserved, ...added] };
      }
    }

    await upsertWorkspaceSnapshot(
      authW.session.wid,
      recordId,
      kind,
      finalPayload,
      `worker:${authW.session.rid}`,
      clientAt,
    );
    res.json({ ok: true });
  } catch (error) {
    console.error('Worker record write failed:', error);
    res.status(500).json({ error: 'Saqlashda xatolik yuz berdi' });
  }
});

// Sync authenticated user and workspace membership into durable PostgreSQL
app.post('/api/sync/bootstrap', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = String(req.user!.name || email.split('@')[0] || 'User').slice(0, 120);
    const body = req.body as { workspaceId?: unknown; workspaceName?: unknown; role?: unknown };
    const workspaceId = typeof body.workspaceId === 'string' ? body.workspaceId.trim().slice(0, 128) : '';
    const workspaceName = typeof body.workspaceName === 'string' ? body.workspaceName.trim().slice(0, 120) : 'Daftarim Business';
    const role = body.role === 'editor' ? 'editor' : 'owner';

    const userRow = await getOrCreateUser(uid, email, displayName);
    if (workspaceId && /^[A-Za-z0-9_-]+$/.test(workspaceId)) {
      await ensureWorkspaceMembership(workspaceId, workspaceName, uid, userRow.id, role);
    }
    res.json({ ok: true, uid: userRow.uid });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Sync failed';
    if (message === 'Forbidden workspace access') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    console.error('Sync bootstrap failed:', error);
    res.status(500).json({ error: message });
  }
});

// Persist a single record snapshot for cross-device durability & audit
app.post('/api/sync/record', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = String(req.user!.name || email.split('@')[0] || 'User').slice(0, 120);
    const body = req.body as {
      workspaceId?: unknown;
      recordId?: unknown;
      kind?: unknown;
      payload?: unknown;
      clientAt?: unknown;
    };

    const workspaceId = typeof body.workspaceId === 'string' ? body.workspaceId.trim().slice(0, 128) : '';
    const recordId = typeof body.recordId === 'string' ? body.recordId.trim().slice(0, 128) : '';
    const kind = typeof body.kind === 'string' ? body.kind.trim().slice(0, 16) : 'c';
    const clientAt = typeof body.clientAt === 'number' && Number.isFinite(body.clientAt) ? Math.floor(body.clientAt) : Date.now();

    if (
      !workspaceId ||
      !recordId ||
      !/^[A-Za-z0-9_-]+$/.test(workspaceId) ||
      !/^[A-Za-z0-9_-]+$/.test(recordId) ||
      !body.payload ||
      typeof body.payload !== 'object' ||
      Array.isArray(body.payload)
    ) {
      res.status(400).json({ error: 'Invalid record payload' });
      return;
    }

    const userRow = await getOrCreateUser(uid, email, displayName);
    const allowed = await checkWorkspaceAccess(workspaceId, uid, userRow.id, displayName);
    if (!allowed) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const recordPayload = body.payload as Record<string, unknown>;
    if (kind === 'x' && typeof recordPayload.code === 'string' && recordPayload.code.trim()) {
      const conflict = await findWorkerCodeConflict(workspaceId, recordId, recordPayload.code);
      if (conflict) {
        res.status(409).json({
          error: `Bu kod allaqachon «${conflict.name}» xodimga biriktirilgan. Boshqa kod tanlang.`,
        });
        return;
      }
    }

    await upsertWorkspaceSnapshot(
      workspaceId,
      recordId,
      kind,
      recordPayload,
      uid,
      clientAt,
    );
    res.json({ ok: true });
  } catch (error) {
    console.error('Sync record failed:', error);
    const message = error instanceof Error ? error.message : 'Sync failed';
    res.status(500).json({ error: message });
  }
});

// Persist multiple record snapshots in ONE single transaction (fast Android & web sync)
app.post('/api/sync/batch', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = String(req.user!.name || email.split('@')[0] || 'User').slice(0, 120);
    const body = req.body as {
      workspaceId?: unknown;
      items?: unknown;
    };

    const workspaceId = typeof body.workspaceId === 'string' ? body.workspaceId.trim().slice(0, 128) : '';
    if (!workspaceId || !/^[A-Za-z0-9_-]+$/.test(workspaceId) || !Array.isArray(body.items)) {
      res.status(400).json({ error: 'Invalid batch payload' });
      return;
    }

    const userRow = await getOrCreateUser(uid, email, displayName);
    const allowed = await checkWorkspaceAccess(workspaceId, uid, userRow.id, displayName);
    if (!allowed) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const validItems = body.items
      .slice(0, 200)
      .filter((raw): raw is Record<string, unknown> => Boolean(raw && typeof raw === 'object' && !Array.isArray(raw)))
      .map((raw) => {
        const recordId = typeof raw.recordId === 'string' ? raw.recordId.trim().slice(0, 128) : '';
        const kind = typeof raw.kind === 'string' ? raw.kind.trim().slice(0, 16) : 'c';
        const clientAt =
          typeof raw.clientAt === 'number' && Number.isFinite(raw.clientAt)
            ? Math.floor(raw.clientAt)
            : Date.now();
        const payload =
          raw.payload && typeof raw.payload === 'object' && !Array.isArray(raw.payload)
            ? (raw.payload as Record<string, unknown>)
            : null;
        if (!recordId || !/^[A-Za-z0-9_-]+$/.test(recordId) || !payload) return null;
        return { recordId, kind, payload, clientAt };
      })
      .filter((x): x is { recordId: string; kind: string; payload: Record<string, unknown>; clientAt: number } => x !== null);

    await upsertWorkspaceSnapshotsBatch(workspaceId, validItems, uid);
    res.json({ ok: true, count: validItems.length });
  } catch (error) {
    console.error('Sync batch failed:', error);
    const message = error instanceof Error ? error.message : 'Sync failed';
    res.status(500).json({ error: message });
  }
});

// Read durable snapshots for a workspace the user belongs to
app.get('/api/sync/workspace/:workspaceId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = String(req.user!.name || email.split('@')[0] || 'User').slice(0, 120);
    const workspaceId = String(req.params.workspaceId || '').trim();
    if (!workspaceId || !/^[A-Za-z0-9_-]+$/.test(workspaceId)) {
      res.status(400).json({ error: 'Invalid workspace ID' });
      return;
    }

    const userRow = await getOrCreateUser(uid, email, displayName);
    const allowed = await checkWorkspaceAccess(workspaceId, uid, userRow.id, displayName);
    if (!allowed) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const [snapshots, members] = await Promise.all([
      listWorkspaceSnapshots(workspaceId),
      listRegisteredMembers(workspaceId),
    ]);
    res.json({ snapshots, members });
  } catch (error) {
    console.error('Fetch workspace snapshots failed:', error);
    const message = error instanceof Error ? error.message : 'Sync failed';
    res.status(500).json({ error: message });
  }
});

// ---- Authenticated actor resolution for Telegram-style employee chat ----
interface ChatActor {
  role: ChatSenderRole;
  workspaceId: string;
  senderName: string;
  workerRecordId?: string;
  fromCookie: boolean;
}

const ALLOWED_CHAT_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-m4a',
  'audio/aac',
  'video/webm',
  'video/mp4',
  'video/quicktime',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
  'application/x-zip-compressed',
]);

const ALLOWED_AGENT_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-m4a',
  'audio/aac',
]);

const INLINE_SAFE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-m4a',
  'audio/aac',
  'video/webm',
  'video/mp4',
  'video/quicktime',
]);

const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
const MAX_AGENT_AUDIO_BYTES = 6 * 1024 * 1024;

const normalizeMime = (raw: string): string => raw.split(';')[0].trim().toLowerCase();

const sanitizeFileName = (raw: string): string => {
  const base = raw
    .replace(/[/\\]/g, '_')
    .replace(/[\r\n\0<>:"|?*]/g, '')
    .trim();
  return (base || 'file').slice(0, 120);
};

async function resolveChatActor(req: Request, explicitWorkspaceId?: string): Promise<ChatActor | null> {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    // 2-segment token => worker HMAC token; 3-segment JWT => Firebase ID token
    if (token && token.split('.').length === 3) {
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        const wsId = String(
          explicitWorkspaceId ||
            (req.query.workspaceId as string) ||
            (req.body as { workspaceId?: string } | undefined)?.workspaceId ||
            '',
        ).trim();
        if (!wsId || !/^[A-Za-z0-9_-]+$/.test(wsId)) return null;
        const email = decoded.email ?? '';
        const displayName = String(decoded.name || email.split('@')[0] || 'Rahbar').slice(0, 120);
        const userRow = await getOrCreateUser(decoded.uid, email, displayName);
        const member = await checkWorkspaceAccess(wsId, decoded.uid, userRow.id, displayName);
        if (!member) return null;
        return {
          role: 'owner',
          workspaceId: wsId,
          senderName: displayName,
          fromCookie: false,
        };
      } catch {
        return null;
      }
    }
  }

  const authW = await resolveAuthenticatedWorker(req);
  if (!authW) return null;
  return {
    role: 'worker',
    workspaceId: authW.session.wid,
    senderName: authW.workerName,
    workerRecordId: authW.session.rid,
    fromCookie: authW.fromCookie,
  };
}

// List chat threads (owner: all workers in workspace; worker: own thread only)
app.get('/api/chat/threads', async (req, res) => {
  try {
    const actor = await resolveChatActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const result = await listChatThreads(
      actor.workspaceId,
      actor.role,
      actor.role === 'worker' ? actor.workerRecordId : undefined,
    );
    res.json(result);
  } catch (error) {
    console.error('List chat threads failed:', error);
    res.status(500).json({ error: 'Xabarlar ro‘yxatini yuklab bo‘lmadi' });
  }
});

// Get messages in a specific worker thread
app.get('/api/chat/messages/:workerRecordId', async (req, res) => {
  try {
    const actor = await resolveChatActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const workerRecordId = String(req.params.workerRecordId || '').trim();
    if (!workerRecordId || !/^[A-Za-z0-9_-]+$/.test(workerRecordId)) {
      res.status(400).json({ error: 'Invalid worker ID' });
      return;
    }
    if (actor.role === 'worker' && actor.workerRecordId !== workerRecordId) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const messages = await listChatMessages(actor.workspaceId, workerRecordId, 250);
    res.json({ messages });
  } catch (error) {
    console.error('List chat messages failed:', error);
    res.status(500).json({ error: 'Xabarlarni yuklab bo‘lmadi' });
  }
});

// Send a Telegram-style message (text, voice, image, video, or file)
app.post('/api/chat/messages/:workerRecordId', async (req, res) => {
  try {
    const actor = await resolveChatActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (actor.fromCookie && !checkCookieCsrf(req)) {
      res.status(403).json({ error: 'CSRF check failed' });
      return;
    }
    const workerRecordId = String(req.params.workerRecordId || '').trim();
    if (!workerRecordId || !/^[A-Za-z0-9_-]+$/.test(workerRecordId)) {
      res.status(400).json({ error: 'Invalid worker ID' });
      return;
    }
    if (actor.role === 'worker' && actor.workerRecordId !== workerRecordId) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const body = req.body as {
      msgType?: unknown;
      text?: unknown;
      durationSec?: unknown;
      replyToId?: unknown;
      replyPreview?: unknown;
      attachment?: {
        mimeType?: unknown;
        fileName?: unknown;
        dataBase64?: unknown;
      };
    };

    const rawType = typeof body.msgType === 'string' ? body.msgType : 'text';
    const msgType: ChatMsgType = ['text', 'voice', 'image', 'video', 'video_note', 'file'].includes(rawType)
      ? (rawType as ChatMsgType)
      : 'text';
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 4000) : '';
    const durationSec =
      typeof body.durationSec === 'number' && Number.isFinite(body.durationSec) && body.durationSec >= 0
        ? Math.min(3600, Math.round(body.durationSec))
        : null;
    const replyToId = typeof body.replyToId === 'string' ? body.replyToId.trim().slice(0, 80) : null;
    const replyPreview = typeof body.replyPreview === 'string' ? body.replyPreview.trim().slice(0, 140) : null;

    let validatedAttachment: {
      mimeType: string;
      fileName: string;
      size: number;
      dataBase64: string;
    } | null = null;

    if (body.attachment && typeof body.attachment === 'object') {
      const mime = normalizeMime(String(body.attachment.mimeType || ''));
      if (!ALLOWED_CHAT_MIMES.has(mime)) {
        res.status(400).json({ error: 'Bu fayl turini yuborib bo‘lmaydi.' });
        return;
      }
      const rawB64 = String(body.attachment.dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
      if (!rawB64) {
        res.status(400).json({ error: 'Fayl ma’lumoti bo‘sh.' });
        return;
      }
      const estBytes = Math.floor((rawB64.length * 3) / 4);
      if (estBytes > MAX_ATTACHMENT_BYTES) {
        res.status(413).json({ error: 'Fayl hajmi 8 MB dan oshmasligi kerak.' });
        return;
      }
      validatedAttachment = {
        mimeType: mime,
        fileName: sanitizeFileName(String(body.attachment.fileName || 'file')),
        size: estBytes,
        dataBase64: rawB64,
      };
    }

    if (!text && !validatedAttachment) {
      res.status(400).json({ error: 'Xabar matni yoki fayl kiriting.' });
      return;
    }

    const message = await insertChatMessage({
      workspaceId: actor.workspaceId,
      workerRecordId,
      senderRole: actor.role,
      senderName: actor.senderName,
      msgType: validatedAttachment ? msgType : 'text',
      text,
      durationSec,
      replyToId,
      replyPreview,
      attachment: validatedAttachment,
    });
    res.status(201).json({ message });
  } catch (error) {
    console.error('Send chat message failed:', error);
    res.status(500).json({ error: 'Xabar yuborishda xatolik yuz berdi' });
  }
});

// Mark thread read for caller's role
app.post('/api/chat/read/:workerRecordId', async (req, res) => {
  try {
    const actor = await resolveChatActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (actor.fromCookie && !checkCookieCsrf(req)) {
      res.status(403).json({ error: 'CSRF check failed' });
      return;
    }
    const workerRecordId = String(req.params.workerRecordId || '').trim();
    if (!workerRecordId || !/^[A-Za-z0-9_-]+$/.test(workerRecordId)) {
      res.status(400).json({ error: 'Invalid worker ID' });
      return;
    }
    if (actor.role === 'worker' && actor.workerRecordId !== workerRecordId) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    await markChatThreadRead(actor.workspaceId, workerRecordId, actor.role);
    res.json({ ok: true });
  } catch (error) {
    console.error('Mark chat read failed:', error);
    res.status(500).json({ error: 'Failed to update read status' });
  }
});

// Delete a message (owner can delete any in workspace; worker can delete own only)
app.delete('/api/chat/messages/:messageId', async (req, res) => {
  try {
    const actor = await resolveChatActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (actor.fromCookie && !checkCookieCsrf(req)) {
      res.status(403).json({ error: 'CSRF check failed' });
      return;
    }
    const messageId = String(req.params.messageId || '').trim();
    if (!messageId || !/^[A-Za-z0-9_-]+$/.test(messageId)) {
      res.status(400).json({ error: 'Invalid message ID' });
      return;
    }
    const existing = await getChatMessageById(messageId);
    if (!existing || existing.workspaceId !== actor.workspaceId) {
      res.status(404).json({ error: 'Xabar topilmadi' });
      return;
    }
    if (
      actor.role === 'worker' &&
      (existing.workerRecordId !== actor.workerRecordId || existing.senderRole !== 'worker')
    ) {
      res.status(403).json({ error: 'Faqat o‘z xabaringizni o‘chirish mumkin' });
      return;
    }
    await deleteChatMessage(messageId, actor.workspaceId);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete chat message failed:', error);
    res.status(500).json({ error: 'Xabarni o‘chirib bo‘lmadi' });
  }
});

// Serve authorized chat attachments safely
app.get('/api/chat/attachment/:attachmentId', async (req, res) => {
  try {
    const actor = await resolveChatActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const attachmentId = String(req.params.attachmentId || '').trim();
    if (!attachmentId || !/^[A-Za-z0-9_-]+$/.test(attachmentId)) {
      res.status(400).json({ error: 'Invalid attachment ID' });
      return;
    }
    const row = await getChatAttachment(attachmentId, actor.workspaceId);
    if (!row || row.workerRecordId === '__media__') {
      res.status(404).json({ error: 'Attachment not found' });
      return;
    }
    if (actor.role === 'worker' && row.workerRecordId !== actor.workerRecordId) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const safeMime = ALLOWED_CHAT_MIMES.has(row.mimeType) ? row.mimeType : 'application/octet-stream';
    const isInline = INLINE_SAFE_MIMES.has(safeMime);
    const buf = Buffer.from(row.dataBase64, 'base64');
    res.setHeader('Content-Type', safeMime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader(
      'Content-Disposition',
      `${isInline ? 'inline' : 'attachment'}; filename="${sanitizeFileName(row.fileName)}"`,
    );
    res.send(buf);
  } catch (error) {
    console.error('Serve chat attachment failed:', error);
    res.status(500).json({ error: 'Faylni yuklab bo‘lmadi' });
  }
});

// ---- Authenticated Workspace Media Endpoints (receipts, asset/item photos) ----
const ALLOWED_MEDIA_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);
const MAX_MEDIA_BYTES = 4 * 1024 * 1024;

app.post('/api/media/upload', async (req, res) => {
  try {
    const actor = await resolveChatActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (actor.fromCookie && !checkCookieCsrf(req)) {
      res.status(403).json({ error: 'CSRF check failed' });
      return;
    }
    const body = req.body as {
      mimeType?: unknown;
      fileName?: unknown;
      dataBase64?: unknown;
    };
    const mime = normalizeMime(String(body.mimeType || 'image/jpeg'));
    if (!ALLOWED_MEDIA_IMAGE_MIMES.has(mime)) {
      res.status(400).json({ error: 'Faqat rasm fayllari (JPG, PNG, WEBP) qabul qilinadi.' });
      return;
    }
    const rawB64 = String(body.dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!rawB64) {
      res.status(400).json({ error: 'Rasm ma’lumoti bo‘sh.' });
      return;
    }
    const estBytes = Math.floor((rawB64.length * 3) / 4);
    if (estBytes > MAX_MEDIA_BYTES) {
      res.status(413).json({ error: 'Rasm hajmi 4 MB dan oshmasligi kerak.' });
      return;
    }
    const saved = await insertWorkspaceMedia({
      workspaceId: actor.workspaceId,
      mimeType: mime,
      fileName: sanitizeFileName(String(body.fileName || 'photo.jpg')),
      size: estBytes,
      dataBase64: rawB64,
    });
    res.status(201).json(saved);
  } catch (error) {
    console.error('Upload workspace media failed:', error);
    res.status(500).json({ error: 'Rasmni saqlab bo‘lmadi.' });
  }
});

app.get('/api/media/:mediaId', async (req, res) => {
  try {
    const actor = await resolveChatActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const mediaId = String(req.params.mediaId || '').trim();
    if (!mediaId || !/^[A-Za-z0-9_-]+$/.test(mediaId)) {
      res.status(400).json({ error: 'Invalid media ID' });
      return;
    }
    const row = await getWorkspaceMedia(mediaId, actor.workspaceId);
    if (!row) {
      res.status(404).json({ error: 'Rasm topilmadi' });
      return;
    }
    const safeMime = ALLOWED_MEDIA_IMAGE_MIMES.has(row.mimeType) ? row.mimeType : 'image/jpeg';
    const buf = Buffer.from(row.dataBase64, 'base64');
    res.setHeader('Content-Type', safeMime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Content-Disposition', `inline; filename="${sanitizeFileName(row.fileName)}"`);
    res.send(buf);
  } catch (error) {
    console.error('Serve workspace media failed:', error);
    res.status(500).json({ error: 'Rasmni yuklab bo‘lmadi' });
  }
});

// ---- AI agent readiness check (returns boolean only, never exposes secrets) ----
app.get('/api/agents/status', (_req, res) => {
  res.json({
    geminiConfigured: Boolean(process.env['GEMINI_API_KEY']?.trim()),
    micFrameReady: true,
    // Serverless functions cannot hold the /api/agents/live WebSocket open.
    liveSocket: !process.env['VERCEL'],
  });
});

// ---- Camera/Scanner AI Item Classifier (owner-only!) ----
app.post('/api/agents/classify-item', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = String(req.user!.name || email.split('@')[0] || 'Rahbar').slice(0, 120);
    const body = req.body as {
      workspaceId?: unknown;
      imageBase64?: unknown;
      imageMime?: unknown;
      hintText?: unknown;
    };
    const workspaceId = typeof body.workspaceId === 'string' ? body.workspaceId.trim().slice(0, 128) : '';
    if (!workspaceId || !/^[A-Za-z0-9_-]+$/.test(workspaceId)) {
      res.status(400).json({ error: 'Invalid workspace ID' });
      return;
    }
    const userRow = await getOrCreateUser(uid, email, displayName);
    const member = await checkWorkspaceAccess(workspaceId, uid, userRow.id, displayName);
    if (!member) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const mime = normalizeMime(String(body.imageMime || 'image/jpeg'));
    if (!ALLOWED_MEDIA_IMAGE_MIMES.has(mime)) {
      res.status(400).json({ error: 'Faqat rasm formati qo‘llab-quvvatlanadi.' });
      return;
    }
    const rawB64 = String(body.imageBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!rawB64) {
      res.status(400).json({ error: 'Rasm yuborilmadi.' });
      return;
    }
    if (Math.floor((rawB64.length * 3) / 4) > MAX_MEDIA_BYTES) {
      res.status(413).json({ error: 'Rasm hajmi 4 MB dan oshmasligi kerak.' });
      return;
    }
    const result = await classifyItemFromImage({
      imageBase64: rawB64,
      imageMime: mime,
      hintText: typeof body.hintText === 'string' ? body.hintText.slice(0, 200) : undefined,
    });
    res.json(result);
  } catch (error) {
    if (error instanceof GeminiConfigError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error('Classify item error:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Buyumni aniqlab bo‘lmadi.',
    });
  }
});

// ---- Multilingual Business AI Agents (owner-authenticated, server-side Gemini) ----
app.post('/api/agents/chat', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = String(req.user!.name || email.split('@')[0] || 'Rahbar').slice(0, 120);
    const body = req.body as {
      workspaceId?: unknown;
      agent?: unknown;
      message?: unknown;
      audioBase64?: unknown;
      audioMime?: unknown;
      mediaBase64?: unknown;
      mediaMime?: unknown;
      mediaName?: unknown;
      mediaType?: unknown;
      history?: unknown;
      contextSnapshot?: unknown;
      gmailContext?: unknown;
      codeFilePath?: unknown;
    };

    const workspaceId = typeof body.workspaceId === 'string' ? body.workspaceId.trim().slice(0, 128) : '';
    if (!workspaceId || !/^[A-Za-z0-9_-]+$/.test(workspaceId)) {
      res.status(400).json({ error: 'Invalid workspace ID' });
      return;
    }
    const userRow = await getOrCreateUser(uid, email, displayName);
    const member = await checkWorkspaceAccess(workspaceId, uid, userRow.id, displayName);
    if (!member) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const rawAgent = String(body.agent || 'ops');
    const agent: AgentKind = ['boss', 'ops', 'stats', 'tasks'].includes(rawAgent)
      ? (rawAgent as AgentKind)
      : 'ops';
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 3000) : '';

    let audioBase64: string | undefined;
    let audioMime: string | undefined;
    if (typeof body.audioBase64 === 'string' && body.audioBase64.trim()) {
      const normalized = normalizeMime(String(body.audioMime || 'audio/webm'));
      if (!ALLOWED_AGENT_AUDIO_MIMES.has(normalized)) {
        res.status(400).json({ error: 'Audio formati qo‘llab-quvvatlanmaydi.' });
        return;
      }
      const cleanB64 = body.audioBase64.replace(/^data:[^;]+;base64,/, '').trim();
      if (Math.floor((cleanB64.length * 3) / 4) > MAX_AGENT_AUDIO_BYTES) {
        res.status(413).json({ error: 'Ovozli xabar juda katta (maks 6 MB).' });
        return;
      }
      audioBase64 = cleanB64;
      audioMime = normalized;
    }

    let mediaBase64: string | undefined;
    let mediaMime: string | undefined;
    let mediaName: string | undefined;
    let mediaType: 'image' | 'video' | 'document' | undefined;
    if (typeof body.mediaBase64 === 'string' && body.mediaBase64.trim()) {
      const normalized = normalizeMime(String(body.mediaMime || 'application/octet-stream'));
      const allowedMediaTypes = new Set([
        'image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif', 'image/gif',
        'video/mp4', 'video/mpeg', 'video/mov', 'video/avi', 'video/x-flv', 'video/webm',
        'video/quicktime',
        'application/pdf', 'text/plain',
      ]);
      if (!allowedMediaTypes.has(normalized)) {
        res.status(400).json({ error: 'Bu rasm, video yoki fayl formati qo‘llab-quvvatlanmaydi.' });
        return;
      }
      const cleanB64 = body.mediaBase64.replace(/^data:[^;]+;base64,/, '').trim();
      if (Math.floor((cleanB64.length * 3) / 4) > 12 * 1024 * 1024) {
        res.status(413).json({ error: 'Media fayl juda katta (maks 12 MB).' });
        return;
      }
      mediaBase64 = cleanB64;
      mediaMime = normalized;
      mediaName = typeof body.mediaName === 'string' ? body.mediaName.slice(0, 180) : 'Fayl';
      const rawType = body.mediaType;
      mediaType =
        rawType === 'image' || rawType === 'video' || rawType === 'document'
          ? rawType
          : normalized.startsWith('image/')
            ? 'image'
            : normalized.startsWith('video/')
              ? 'video'
              : 'document';
    }

    if (!message && !audioBase64 && !mediaBase64) {
      res.status(400).json({ error: 'Matn, ovoz, rasm, video yoki fayl yuboring.' });
      return;
    }

    const history: AgentHistoryItem[] = Array.isArray(body.history)
      ? body.history
          .slice(-8)
          .filter((h): h is { role: unknown; text: unknown } => Boolean(h && typeof h === 'object'))
          .map((h) => ({
            role: h.role === 'assistant' ? ('assistant' as const) : ('user' as const),
            text: String(h.text || '').slice(0, 600),
          }))
      : [];

    const contextSnapshot =
      body.contextSnapshot && typeof body.contextSnapshot === 'object' && !Array.isArray(body.contextSnapshot)
        ? (body.contextSnapshot as Record<string, unknown>)
        : {};

    const gmailContext = Array.isArray(body.gmailContext)
      ? body.gmailContext
          .slice(0, 10)
          .filter(
            (m): m is { from?: unknown; subject?: unknown; date?: unknown; snippet?: unknown } =>
              Boolean(m && typeof m === 'object'),
          )
          .map((m) => ({
            from: String(m.from || '').slice(0, 160),
            subject: String(m.subject || '').slice(0, 200),
            date: String(m.date || '').slice(0, 80),
            snippet: String(m.snippet || '').slice(0, 400),
          }))
      : undefined;

    let codeFileContext: { path: string; content: string } | undefined;
    if (agent === 'boss' && typeof body.codeFilePath === 'string' && body.codeFilePath.trim()) {
      const safeRel = validateSafeSrcPath(body.codeFilePath.trim());
      if (safeRel) {
        try {
          const full = path.join(APP_ROOT_DIR, safeRel);
          const content = fs.readFileSync(full, 'utf8').slice(0, 14000);
          codeFileContext = { path: safeRel, content };
        } catch {
          // ignore unreadable file
        }
      }
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const result = await runDaftarAgent({
      agent,
      message,
      audioBase64,
      audioMime,
      mediaBase64,
      mediaMime,
      mediaName,
      mediaType,
      history,
      contextSnapshot,
      gmailContext,
      codeFileContext,
      todayIso,
    });
    res.json(result);
  } catch (error) {
    if (error instanceof GeminiConfigError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error('AI agent error:', error);
    const msg = error instanceof Error ? error.message : 'AI agent bilan bog‘lanib bo‘lmadi';
    res.status(500).json({ error: msg });
  }
});

// ---- Live 3-Agent Roundtable (Aziz + Malika + Javohir listening to each other) ----
app.post('/api/agents/live-roundtable', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = String(req.user!.name || email.split('@')[0] || 'Rahbar').slice(0, 120);
    const body = req.body as {
      workspaceId?: unknown;
      message?: unknown;
      audioBase64?: unknown;
      audioMime?: unknown;
      continueDiscussion?: unknown;
      history?: unknown;
      contextSnapshot?: unknown;
    };

    const workspaceId =
      typeof body.workspaceId === 'string' ? body.workspaceId.trim().slice(0, 128) : '';
    if (!workspaceId || !/^[A-Za-z0-9_-]+$/.test(workspaceId)) {
      res.status(400).json({ error: 'Invalid workspace ID' });
      return;
    }
    const userRow = await getOrCreateUser(uid, email, displayName);
    const member = await checkWorkspaceAccess(workspaceId, uid, userRow.id, displayName);
    if (!member) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 3000) : '';
    const continueDiscussion = Boolean(body.continueDiscussion);

    let audioBase64: string | undefined;
    let audioMime: string | undefined;
    if (typeof body.audioBase64 === 'string' && body.audioBase64.trim()) {
      const normalized = normalizeMime(String(body.audioMime || 'audio/webm'));
      if (!ALLOWED_AGENT_AUDIO_MIMES.has(normalized)) {
        res.status(400).json({ error: 'Audio formati qo‘llab-quvvatlanmaydi.' });
        return;
      }
      const cleanB64 = body.audioBase64.replace(/^data:[^;]+;base64,/, '').trim();
      if (Math.floor((cleanB64.length * 3) / 4) > MAX_AGENT_AUDIO_BYTES) {
        res.status(413).json({ error: 'Ovozli xabar juda katta (maks 6 MB).' });
        return;
      }
      audioBase64 = cleanB64;
      audioMime = normalized;
    }

    if (!message && !audioBase64 && !continueDiscussion) {
      res.status(400).json({ error: 'Matn yoki ovoz yuboring.' });
      return;
    }

    const history = Array.isArray(body.history)
      ? body.history
          .slice(-14)
          .filter((h): h is { speaker: unknown; text: unknown } => Boolean(h && typeof h === 'object'))
          .map((h) => ({
            speaker: String(h.speaker || 'Owner').slice(0, 40),
            text: String(h.text || '').slice(0, 500),
          }))
      : [];

    const contextSnapshot =
      body.contextSnapshot &&
      typeof body.contextSnapshot === 'object' &&
      !Array.isArray(body.contextSnapshot)
        ? (body.contextSnapshot as Record<string, unknown>)
        : {};

    const todayIso = new Date().toISOString().slice(0, 10);
    const result = await runLiveRoundtable({
      message,
      audioBase64,
      audioMime,
      continueDiscussion,
      history,
      contextSnapshot,
      todayIso,
    });
    res.json(result);
  } catch (error) {
    if (error instanceof GeminiConfigError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error('Live roundtable error:', error);
    const msg =
      error instanceof Error ? error.message : 'Jonli agentlar bilan bog‘lanib bo‘lmadi';
    res.status(500).json({ error: msg });
  }
});

// ---- Autonomous background team briefing (Aziz, Malika, Javohir & Boshliq) ----
app.post('/api/agents/briefing', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = String(req.user!.name || email.split('@')[0] || 'Rahbar').slice(0, 120);
    const body = req.body as {
      workspaceId?: unknown;
      contextSnapshot?: unknown;
    };
    const workspaceId = typeof body.workspaceId === 'string' ? body.workspaceId.trim() : '';
    if (!workspaceId || !/^[A-Za-z0-9_-]+$/.test(workspaceId)) {
      res.status(400).json({ error: 'Invalid workspace ID' });
      return;
    }
    const userRow = await getOrCreateUser(uid, email, displayName);
    const member = await checkWorkspaceAccess(workspaceId, uid, userRow.id, displayName);
    if (!member) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const contextSnapshot =
      body.contextSnapshot &&
      typeof body.contextSnapshot === 'object' &&
      !Array.isArray(body.contextSnapshot)
        ? (body.contextSnapshot as Record<string, unknown>)
        : {};
    const todayIso = new Date().toISOString().slice(0, 10);
    const briefing = await runAutonomousBriefing({ contextSnapshot, todayIso });
    res.json(briefing);
  } catch (error) {
    if (error instanceof GeminiConfigError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error('Briefing error:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Ichki majlis yaratib bo‘lmadi',
    });
  }
});

// ---- Multi-speaker natural human TTS for the 3-agent roundtable ----
app.post('/api/agents/tts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = req.body as { turns?: unknown };
    const rawTurns = Array.isArray(body.turns) ? body.turns : [];
    const turns = rawTurns
      .filter((t): t is { speaker: unknown; text: unknown } => Boolean(t && typeof t === 'object'))
      .map((t) => ({
        speaker: (['boss', 'ops', 'stats', 'tasks'].includes(String(t.speaker))
          ? String(t.speaker)
          : 'ops') as AgentKind,
        text: String(t.text || '').slice(0, 500),
      }))
      .filter((t) => t.text.trim().length > 0);

    if (turns.length === 0) {
      res.status(400).json({ error: 'Ovoz yaratish uchun matn yo‘q.' });
      return;
    }
    const result = await synthesizeRoundtableSpeech(turns);
    res.json(result);
  } catch (error) {
    if (error instanceof GeminiConfigError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error('TTS error:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Ovoz yaratib bo‘lmadi',
    });
  }
});

// ---- Safe Read-Only Source Code Inspector for Agentlar Boshlig'i ----
const APP_ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)));

function validateSafeSrcPath(rawPath: string): string | null {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!normalized.startsWith('src/')) return null;
  if (normalized.includes('..') || normalized.includes('\0')) return null;
  if (!/\.(ts|tsx|css|js|jsx)$/.test(normalized)) return null;
  const resolved = path.resolve(APP_ROOT_DIR, normalized);
  const srcRoot = path.resolve(APP_ROOT_DIR, 'src');
  if (!resolved.startsWith(`${srcRoot}${path.sep}`)) return null;
  return normalized;
}

function listSrcFiles(dir: string, relBase: string, out: string[]) {
  if (out.length >= 100) return;
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    if (out.length >= 100) return;
    if (ent.name.startsWith('.') || ent.name === 'node_modules') continue;
    const full = path.join(dir, ent.name);
    const rel = `${relBase}/${ent.name}`;
    if (ent.isDirectory()) {
      listSrcFiles(full, rel, out);
    } else if (/\.(ts|tsx|css)$/.test(ent.name)) {
      out.push(rel);
    }
  }
}

app.get('/api/boss/code-files', requireAuth, async (req: AuthRequest, res) => {
  const uid = req.user!.uid;
  const email = req.user!.email ?? '';
  const displayName = String(req.user!.name || email.split('@')[0] || 'Rahbar').slice(0, 120);
  const workspaceId = String(req.query.workspaceId || '').trim();
  if (!workspaceId || !/^[A-Za-z0-9_-]+$/.test(workspaceId)) {
    res.status(400).json({ error: 'Invalid workspace ID' });
    return;
  }
  const userRow = await getOrCreateUser(uid, email, displayName);
  const member = await checkWorkspaceAccess(workspaceId, uid, userRow.id, displayName);
  if (!member) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  const files: string[] = [];
  listSrcFiles(path.join(APP_ROOT_DIR, 'src'), 'src', files);
  res.json({ files: files.sort() });
});

app.get('/api/boss/code-file', requireAuth, async (req: AuthRequest, res) => {
  const uid = req.user!.uid;
  const email = req.user!.email ?? '';
  const displayName = String(req.user!.name || email.split('@')[0] || 'Rahbar').slice(0, 120);
  const workspaceId = String(req.query.workspaceId || '').trim();
  const safeRel = validateSafeSrcPath(String(req.query.path || ''));
  if (!workspaceId || !/^[A-Za-z0-9_-]+$/.test(workspaceId) || !safeRel) {
    res.status(400).json({ error: 'Invalid path or workspace' });
    return;
  }
  const userRow = await getOrCreateUser(uid, email, displayName);
  const member = await checkWorkspaceAccess(workspaceId, uid, userRow.id, displayName);
  if (!member) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  try {
    const content = fs.readFileSync(path.join(APP_ROOT_DIR, safeRel), 'utf8').slice(0, 20000);
    res.json({ path: safeRel, content });
  } catch {
    res.status(404).json({ error: 'Fayl topilmadi' });
  }
});

// ---- Real Telegram Bot Server-Side Proxy (token stays strictly in process.env) ----
const savedTelegramChatIds = new Map<string, string>();

const getTelegramToken = (): string => (process.env['TELEGRAM_BOT_TOKEN'] || '').trim();
const getDefaultTelegramChatId = (uid: string): string =>
  savedTelegramChatIds.get(uid) || (process.env['TELEGRAM_CHAT_ID'] || '').trim();

async function sendTelegramBotMessage(
  text: string,
  chatId: string,
): Promise<{ ok: boolean; error?: string }> {
  const token = getTelegramToken();
  if (!token) {
    return {
      ok: false,
      error: 'TELEGRAM_BOT_TOKEN ulanmagan. AI Studio Settings → Secrets bo‘limiga TELEGRAM_BOT_TOKEN qo‘shing.',
    };
  }
  const cleanChatId = (chatId || '').trim();
  if (!cleanChatId) {
    return {
      ok: false,
      error: 'Telegram chat_id topilmadi. Botingizga Start bosing va «Chatni aniqlash» tugmasini bosing.',
    };
  }
  try {
    const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: cleanChatId,
        text: text.slice(0, 4000),
      }),
    });
    const data = (await tgRes.json().catch(() => ({}))) as {
      ok?: boolean;
      description?: string;
    };
    if (!tgRes.ok || !data.ok) {
      return { ok: false, error: data.description || 'Telegram xabar yubormadi.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Telegram serveriga ulanib bo‘lmadi.' };
  }
}

app.get('/api/telegram/status', requireAuth, async (req: AuthRequest, res) => {
  const token = getTelegramToken();
  const chatId = getDefaultTelegramChatId(req.user!.uid);
  if (!token) {
    res.json({ configured: false, botUsername: '', chatId: '' });
    return;
  }
  try {
    const meRes = await fetch(`https://api.telegram.org/bot${token}/getMe`);
    const meData = (await meRes.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: { username?: string };
    };
    res.json({
      configured: Boolean(meData.ok),
      botUsername: meData.result?.username || '',
      chatId,
    });
  } catch {
    res.json({ configured: false, botUsername: '', chatId });
  }
});

app.post('/api/telegram/detect-chat', requireAuth, async (req: AuthRequest, res) => {
  const token = getTelegramToken();
  if (!token) {
    res.status(503).json({
      error: 'TELEGRAM_BOT_TOKEN ulanmagan. Settings → Secrets bo‘limiga qo‘shing.',
    });
    return;
  }
  try {
    const updRes = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=10`);
    const updData = (await updRes.json().catch(() => ({}))) as {
      ok?: boolean;
      description?: string;
      result?: Array<{
        message?: { chat?: { id?: number; username?: string; first_name?: string }; text?: string };
      }>;
    };
    if (!updData.ok) {
      res.status(400).json({ error: updData.description || 'Telegram getUpdates xatoligi' });
      return;
    }
    const last = [...(updData.result || [])].reverse().find((u) => u.message?.chat?.id);
    if (!last?.message?.chat?.id) {
      res.status(404).json({
        error: 'Botingizga hali xabar yuborilmagan. Telegram’da botingizni ochib Start (/start) bosing va qayta urinib ko‘ring.',
      });
      return;
    }
    const foundId = String(last.message.chat.id);
    savedTelegramChatIds.set(req.user!.uid, foundId);
    res.json({
      chatId: foundId,
      username: last.message.chat.username || '',
      firstName: last.message.chat.first_name || '',
    });
  } catch {
    res.status(500).json({ error: 'Telegram bilan bog‘lanib bo‘lmadi.' });
  }
});

app.post('/api/telegram/send', requireAuth, async (req: AuthRequest, res) => {
  const body = req.body as { text?: unknown; chatId?: unknown };
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 4000) : '';
  if (!text) {
    res.status(400).json({ error: 'Yuborish uchun matn bo‘sh.' });
    return;
  }
  const overrideChatId =
    typeof body.chatId === 'string' && /^-?\d+$/.test(body.chatId.trim())
      ? body.chatId.trim()
      : '';
  const targetChat = overrideChatId || getDefaultTelegramChatId(req.user!.uid);
  const result = await sendTelegramBotMessage(text, targetChat);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  if (overrideChatId) savedTelegramChatIds.set(req.user!.uid, overrideChatId);
  res.json({ ok: true, chatId: targetChat });
});

app.get('/api/telegram/updates', requireAuth, async (req: AuthRequest, res) => {
  const token = getTelegramToken();
  if (!token) {
    res.json({ messages: [] });
    return;
  }
  try {
    const updRes = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=10`);
    const updData = (await updRes.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: Array<{
        update_id?: number;
        message?: { text?: string; date?: number; chat?: { id?: number; first_name?: string } };
      }>;
    };
    const messages = (updData.result || [])
      .filter((u) => u.message?.text)
      .slice(-8)
      .map((u) => ({
        id: String(u.update_id || Date.now()),
        from: u.message?.chat?.first_name || 'Siz',
        chatId: String(u.message?.chat?.id || ''),
        text: String(u.message?.text || ''),
        date: u.message?.date ? new Date(u.message.date * 1000).toISOString() : '',
      }));
    res.json({ messages });
  } catch {
    res.json({ messages: [] });
  }
});

const port = Number(process.env['PORT'] || 3000);
const isProd = process.env['NODE_ENV'] === 'production';

function attachLiveAgentsWebSocket(server: http.Server) {
  const wss = new WebSocketServer({ server, path: '/api/agents/live' });

  wss.on('connection', (clientWs) => {
    let liveSession: Awaited<ReturnType<ReturnType<typeof getLiveClient>['live']['connect']>> | null = null;
    let closed = false;
    let initialized = false;
    let activeSpeaker: AgentKind = 'ops';

    const sendJson = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const cleanup = () => {
      closed = true;
      const pending = (clientWs as unknown as {
        __daftarPendingTools?: Map<string, { timer: ReturnType<typeof setTimeout> }>;
      }).__daftarPendingTools;
      if (pending) {
        pending.forEach((v) => clearTimeout(v.timer));
        pending.clear();
      }
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore close errors
        }
        liveSession = null;
      }
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);

    clientWs.on('message', async (raw) => {
      if (closed) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'init' && !initialized) {
        initialized = true;
        try {
          const idToken = typeof msg.idToken === 'string' ? msg.idToken.trim() : '';
          const workspaceId = typeof msg.workspaceId === 'string' ? msg.workspaceId.trim() : '';
          if (!idToken || !workspaceId || !/^[A-Za-z0-9_-]+$/.test(workspaceId)) {
            sendJson({ type: 'error', error: 'Avtorizatsiya ma’lumotlari noto‘g‘ri.' });
            clientWs.close();
            return;
          }
          const decoded = await adminAuth.verifyIdToken(idToken);
          const email = decoded.email ?? '';
          const displayName = String(decoded.name || email.split('@')[0] || 'Rahbar').slice(0, 120);
          const userRow = await getOrCreateUser(decoded.uid, email, displayName);
          const member = await checkWorkspaceAccess(workspaceId, decoded.uid, userRow.id, displayName);
          if (!member) {
            sendJson({ type: 'error', error: 'Bu daftarga kirish ruxsati yo‘q.' });
            clientWs.close();
            return;
          }

          let latestSnapshot: Record<string, unknown> =
            msg.contextSnapshot &&
            typeof msg.contextSnapshot === 'object' &&
            !Array.isArray(msg.contextSnapshot)
              ? (msg.contextSnapshot as Record<string, unknown>)
              : {};
          const pendingClientTools = new Map<
            string,
            { callId: string; callName: string; timer: ReturnType<typeof setTimeout> }
          >();
          const awaitClientTool = (actionId: string, callId: string, callName: string) => {
            const timer = setTimeout(() => {
              const entry = pendingClientTools.get(actionId);
              if (!entry) return;
              pendingClientTools.delete(actionId);
              liveSession?.sendToolResponse({
                functionResponses: [
                  {
                    id: entry.callId,
                    name: entry.callName,
                    response: {
                      ok: false,
                      verified: false,
                      error: 'Ilova javob bermadi (vaqt tugadi). Yozuv saqlanganini tekshiring.',
                    },
                  },
                ],
              });
            }, 9500);
            pendingClientTools.set(actionId, { callId, callName, timer });
          };
          (clientWs as unknown as { __daftarPendingTools?: typeof pendingClientTools; __daftarSetSnap?: (s: Record<string, unknown>) => void; __daftarLiveMode?: 'team' | 'boss' | 'ops' | 'stats' | 'tasks' }).__daftarPendingTools = pendingClientTools;
          (clientWs as unknown as { __daftarSetSnap?: (s: Record<string, unknown>) => void }).__daftarSetSnap = (s) => {
            latestSnapshot = s;
          };
          const todayIso = new Date().toISOString().slice(0, 10);
          const rawMode = String(msg.mode || 'team');
          const liveMode: 'team' | 'boss' | 'ops' | 'stats' | 'tasks' =
            rawMode === 'boss' || rawMode === 'ops' || rawMode === 'stats' || rawMode === 'tasks'
              ? rawMode
              : 'team';
          (clientWs as unknown as { __daftarLiveMode?: 'team' | 'boss' | 'ops' | 'stats' | 'tasks' }).__daftarLiveMode = liveMode;
          if (liveMode !== 'team') {
            activeSpeaker = liveMode;
          }
          const voiceByMode: Record<string, string> = {
            boss: 'Algenib',
            ops: 'Puck',
            stats: 'Zephyr',
            tasks: 'Enceladus',
          };
          const voiceName = voiceByMode[liveMode] || 'Puck';

          const liveAi = getLiveClient();
          liveSession = await liveAi.live.connect({
            model: 'gemini-4-live',
            config: {
              responseModalities: [Modality.AUDIO],
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName } },
              },
              tools: [{ functionDeclarations: LIVE_AGENT_TOOLS }],
              systemInstruction: buildLiveConferenceInstruction(
                latestSnapshot,
                todayIso,
                liveMode,
              ),
            },
            callbacks: {
              onmessage: (liveMsg: LiveServerMessage) => {
                if (closed) return;
                const sc = liveMsg.serverContent;
                if (sc?.inputTranscription?.text) {
                  sendJson({
                    type: 'inputTranscript',
                    text: sc.inputTranscription.text,
                  });
                }
                if (sc?.outputTranscription?.text) {
                  sendJson({
                    type: 'outputTranscript',
                    speaker: activeSpeaker,
                    text: sc.outputTranscription.text,
                  });
                }
                for (const part of sc?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendJson({
                      type: 'audio',
                      speaker: activeSpeaker,
                      data: part.inlineData.data,
                    });
                  }
                }
                if (sc?.interrupted) {
                  sendJson({ type: 'interrupted' });
                }
                if (sc?.interactionStatus === InteractionStatus.IN_PROGRESS) {
                  sendJson({ type: 'status', status: 'thinking' });
                } else if (sc?.interactionStatus === InteractionStatus.IDLE) {
                  sendJson({ type: 'status', status: 'listening' });
                }

                for (const call of liveMsg.toolCall?.functionCalls ?? []) {
                  const args = (call.args ?? {}) as Record<string, unknown>;
                  if (call.name === 'highlight_speaker') {
                    const sp = String(args.speaker || 'ops');
                    if (sp === 'boss' || sp === 'ops' || sp === 'stats' || sp === 'tasks') {
                      activeSpeaker = sp;
                      sendJson({ type: 'speaker', speaker: sp });
                    }
                    liveSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: { ok: true, activeSpeaker },
                        },
                      ],
                    });
                  } else if (call.name === 'record_cash_entry') {
                    const isOut = String(args.type) === 'cash_out';
                    const amount = Math.max(0, Number(args.amount) || 0);
                    const note = String(args.note || (isOut ? 'Chiqim' : 'Kirim')).slice(0, 240);
                    const actionId = `live_act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                    if (amount <= 0) {
                      liveSession?.sendToolResponse({
                        functionResponses: [
                          { id: call.id, name: call.name, response: { ok: false, verified: false, error: 'Summa 0 dan katta bo‘lishi kerak.' } },
                        ],
                      });
                    } else {
                      awaitClientTool(actionId, call.id ?? actionId, call.name ?? 'record_cash_entry');
                      sendJson({
                        type: 'action',
                        actionId,
                        action: {
                          id: actionId,
                          type: isOut ? 'cash_out' : 'cash_in',
                          summary: note,
                          amount,
                          currency: args.currency === 'USD' ? 'USD' : 'UZS',
                          category: String(args.category || (isOut ? 'Boshqa' : 'Umumiy kirimlar')).slice(0, 80),
                          note,
                          date: /^\d{4}-\d{2}-\d{2}$/.test(String(args.date || '')) ? String(args.date) : todayIso,
                        },
                      });
                    }
                  } else if (call.name === 'create_order') {
                    const rawItems = Array.isArray(args.items) ? (args.items as Array<Record<string, unknown>>) : [];
                    const parsedItems = rawItems
                      .filter((i) => i && String(i.name || '').trim())
                      .map((i) => ({
                        name: String(i.name).trim().slice(0, 140),
                        qty: Math.max(0.01, Number(i.qty) || 1),
                        unitPrice: Math.max(0, Number(i.unitPrice) || 0),
                      }));
                    const qty = Math.max(0.01, Number(args.qty) || 1);
                    const unitPrice = Math.max(0, Number(args.unitPrice) || 0);
                    const itemName = String(args.itemName || parsedItems[0]?.name || 'Buyurtma').slice(0, 140);
                    const customer = String(args.customer || 'Mijoz').slice(0, 120);
                    const totalAmt = parsedItems.length > 0
                      ? parsedItems.reduce((s, i) => s + i.qty * i.unitPrice, 0)
                      : qty * unitPrice;
                    const actionId = `live_ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                    awaitClientTool(actionId, call.id ?? actionId, call.name ?? 'create_order');
                    sendJson({
                      type: 'action',
                      actionId,
                      action: {
                        id: actionId,
                        type: 'order',
                        summary: parsedItems.length > 0
                          ? `${customer}: ${parsedItems.map((i) => `${i.name} ×${i.qty}`).join(', ')}`
                          : `${customer}: ${qty} ta ${itemName}`,
                        amount: totalAmt,
                        currency: args.currency === 'USD' ? 'USD' : 'UZS',
                        category: 'Buyurtma',
                        note: String(args.note || '').slice(0, 240),
                        date: todayIso,
                        customer,
                        phone: typeof args.phone === 'string' ? args.phone.slice(0, 40) : undefined,
                        addr: typeof args.addr === 'string' ? args.addr.slice(0, 160) : undefined,
                        itemName,
                        qty,
                        unitPrice,
                        items: parsedItems.length > 0 ? parsedItems : undefined,
                        when: /^\d{4}-\d{2}-\d{2}$/.test(String(args.when || '')) ? String(args.when) : todayIso,
                      },
                    });
                  } else if (call.name === 'record_sale') {
                    const rawItems = Array.isArray(args.items) ? (args.items as Array<Record<string, unknown>>) : [];
                    const items = rawItems
                      .filter((i) => i && String(i.name || '').trim() && Number(i.qty) > 0)
                      .map((i) => ({
                        name: String(i.name).trim().slice(0, 140),
                        qty: Math.max(0.01, Number(i.qty) || 1),
                        unitPrice: Math.max(0, Number(i.unitPrice) || 0),
                        cost: Number(i.cost) > 0 ? Number(i.cost) : undefined,
                      }));
                    if (!items.length) {
                      liveSession?.sendToolResponse({
                        functionResponses: [
                          { id: call.id, name: call.name, response: { ok: false, verified: false, error: 'Sotuv uchun kamida 1 ta tovar (name, qty) kerak.' } },
                        ],
                      });
                    } else {
                      const actionId = `live_sale_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                      awaitClientTool(actionId, call.id ?? actionId, call.name ?? 'record_sale');
                      const pmRaw = String(args.payMethod || 'Naqd');
                      const payMethod = pmRaw === 'Karta' || pmRaw === 'O‘tkazma' || pmRaw === 'Nasiya' ? pmRaw : 'Naqd';
                      sendJson({
                        type: 'saleAction',
                        actionId,
                        sale: {
                          id: actionId,
                          customerId: typeof args.customerId === 'string' ? args.customerId.trim() : undefined,
                          customerName: typeof args.customerName === 'string' ? args.customerName.trim() : undefined,
                          items,
                          currency: args.currency === 'USD' ? 'USD' : 'UZS',
                          payMethod,
                          paidAmount: args.paidAmount !== undefined && Number.isFinite(Number(args.paidAmount)) ? Number(args.paidAmount) : undefined,
                          discount: Number.isFinite(Number(args.discount)) ? Math.max(0, Number(args.discount)) : undefined,
                          note: typeof args.note === 'string' ? args.note.slice(0, 240) : undefined,
                          date: /^\d{4}-\d{2}-\d{2}$/.test(String(args.date || '')) ? String(args.date) : todayIso,
                        },
                      });
                    }
                  } else if (call.name === 'record_worker_entry') {
                    const workerName = String(args.workerName || '').trim().slice(0, 120);
                    const amount = Math.abs(Number(args.amount) || 0);
                    const etRaw = String(args.entryType || 'advance_give');
                    const validTypes = ['advance_give', 'advance_repay', 'fine_add', 'fine_pay', 'earn', 'pay'];
                    const entryType = validTypes.includes(etRaw) ? etRaw : 'advance_give';
                    if (!workerName || amount <= 0) {
                      liveSession?.sendToolResponse({
                        functionResponses: [
                          { id: call.id, name: call.name, response: { ok: false, verified: false, error: 'Xodim ismi va 0 dan katta summa kerak.' } },
                        ],
                      });
                    } else {
                      const actionId = `live_wrk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                      awaitClientTool(actionId, call.id ?? actionId, call.name ?? 'record_worker_entry');
                      sendJson({
                        type: 'workerEntry',
                        actionId,
                        entry: {
                          id: actionId,
                          workerId: typeof args.workerId === 'string' ? args.workerId.trim() : undefined,
                          workerName,
                          entryType,
                          amount,
                          currency: args.currency === 'USD' ? 'USD' : 'UZS',
                          note: String(args.note || '').slice(0, 240),
                          date: /^\d{4}-\d{2}-\d{2}$/.test(String(args.date || '')) ? String(args.date) : todayIso,
                        },
                      });
                    }
                  } else if (call.name === 'record_brak') {
                    const productName = String(args.productName || '').trim().slice(0, 140);
                    const qty = Math.max(0, Number(args.qty) || 0);
                    if (!productName || qty <= 0) {
                      liveSession?.sendToolResponse({
                        functionResponses: [
                          { id: call.id, name: call.name, response: { ok: false, verified: false, error: 'Brak mahsulot nomi va soni kerak.' } },
                        ],
                      });
                    } else {
                      const actionId = `live_brk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                      awaitClientTool(actionId, call.id ?? actionId, call.name ?? 'record_brak');
                      sendJson({
                        type: 'brakAction',
                        actionId,
                        brak: {
                          id: actionId,
                          productName,
                          qty,
                          unitPrice: Number.isFinite(Number(args.unitPrice)) && Number(args.unitPrice) > 0 ? Number(args.unitPrice) : undefined,
                          currency: args.currency === 'USD' ? 'USD' : 'UZS',
                          unit: typeof args.unit === 'string' && args.unit.trim() ? args.unit.trim().slice(0, 20) : undefined,
                          reason: String(args.reason || '').slice(0, 200),
                          fromWarehouse: args.fromWarehouse !== false,
                          date: /^\d{4}-\d{2}-\d{2}$/.test(String(args.date || '')) ? String(args.date) : todayIso,
                        },
                      });
                    }
                  } else if (call.name === 'adjust_inventory') {
                    const rawKind = String(args.targetKind || 'p').toLowerCase();
                    const targetKind = rawKind === 'as' || rawKind === 'ak' ? rawKind : 'p';
                    const rawOp = String(args.operation || 'add').toLowerCase();
                    const operation =
                      rawOp === 'subtract' ||
                      rawOp === 'set' ||
                      rawOp === 'update' ||
                      rawOp === 'rename' ||
                      rawOp === 'delete'
                        ? rawOp
                        : 'add';
                    const name = String(args.name || '').trim().slice(0, 140);
                    if (!name) {
                      liveSession?.sendToolResponse({
                        functionResponses: [
                          { id: call.id, name: call.name, response: { ok: false, verified: false, error: 'Nomi kiritilmagan.' } },
                        ],
                      });
                    } else {
                      const actionId = `live_inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                      awaitClientTool(actionId, call.id ?? actionId, call.name ?? 'adjust_inventory');
                      sendJson({
                        type: 'inventoryAction',
                        actionId,
                        inventory: {
                          id: actionId,
                          targetKind,
                          operation,
                          name,
                          newName: typeof args.newName === 'string' && args.newName.trim() ? args.newName.trim().slice(0, 140) : undefined,
                          barcode: typeof args.barcode === 'string' ? args.barcode.trim().slice(0, 80) : undefined,
                          qty: Number.isFinite(Number(args.qty)) ? Math.max(0, Number(args.qty)) : undefined,
                          price: Number.isFinite(Number(args.price)) && Number(args.price) >= 0 ? Number(args.price) : undefined,
                          sellPrice: Number.isFinite(Number(args.sellPrice)) && Number(args.sellPrice) >= 0 ? Number(args.sellPrice) : undefined,
                          currency: args.currency === 'USD' ? 'USD' : args.currency === 'UZS' ? 'UZS' : undefined,
                          location: typeof args.location === 'string' ? args.location.trim().slice(0, 120) : undefined,
                          ownerName: typeof args.ownerName === 'string' ? args.ownerName.trim().slice(0, 120) : undefined,
                          note: typeof args.note === 'string' ? args.note.trim().slice(0, 200) : undefined,
                        },
                      });
                    }
                  } else if (call.name === 'manage_sale') {
                    const rawAct = String(args.action || 'append_items').toLowerCase();
                    const action =
                      rawAct === 'remove_item' || rawAct === 'update' || rawAct === 'delete'
                        ? rawAct
                        : 'append_items';
                    const rawItems = Array.isArray(args.items) ? args.items : [];
                    const items = rawItems
                      .slice(0, 25)
                      .map((it) => {
                        const obj = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>;
                        return {
                          name: String(obj.name || '').trim().slice(0, 140),
                          qty: Math.max(0.01, Number(obj.qty) || 1),
                          unitPrice: Number.isFinite(Number(obj.unitPrice)) && Number(obj.unitPrice) >= 0 ? Number(obj.unitPrice) : undefined,
                          cost: Number.isFinite(Number(obj.cost)) && Number(obj.cost) >= 0 ? Number(obj.cost) : undefined,
                        };
                      })
                      .filter((it) => it.name.length > 0);
                    const actionId = `live_msl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                    awaitClientTool(actionId, call.id ?? actionId, call.name ?? 'manage_sale');
                    sendJson({
                      type: 'manageSaleAction',
                      actionId,
                      manageSale: {
                        id: actionId,
                        action,
                        saleNo: Number.isFinite(Number(args.saleNo)) && Number(args.saleNo) > 0 ? Number(args.saleNo) : undefined,
                        customerName: typeof args.customerName === 'string' && args.customerName.trim() ? args.customerName.trim().slice(0, 120) : undefined,
                        items: items.length > 0 ? items : undefined,
                        itemName: typeof args.itemName === 'string' && args.itemName.trim() ? args.itemName.trim().slice(0, 140) : undefined,
                        discount: Number.isFinite(Number(args.discount)) && Number(args.discount) >= 0 ? Number(args.discount) : undefined,
                        paidAmount: Number.isFinite(Number(args.paidAmount)) && Number(args.paidAmount) >= 0 ? Number(args.paidAmount) : undefined,
                        payMethod: typeof args.payMethod === 'string' && args.payMethod.trim() ? args.payMethod.trim().slice(0, 40) : undefined,
                        note: typeof args.note === 'string' ? args.note.trim().slice(0, 200) : undefined,
                      },
                    });
                  } else if (call.name === 'manage_order') {
                    const rawAct = String(args.action || 'append_items').toLowerCase();
                    const action =
                      rawAct === 'remove_item' || rawAct === 'update' || rawAct === 'delete'
                        ? rawAct
                        : 'append_items';
                    const rawItems = Array.isArray(args.items) ? args.items : [];
                    const items = rawItems
                      .slice(0, 25)
                      .map((it) => {
                        const obj = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>;
                        return {
                          name: String(obj.name || '').trim().slice(0, 140),
                          qty: Math.max(0.01, Number(obj.qty) || 1),
                          unitPrice: Number.isFinite(Number(obj.unitPrice)) && Number(obj.unitPrice) >= 0 ? Number(obj.unitPrice) : undefined,
                        };
                      })
                      .filter((it) => it.name.length > 0);
                    const actionId = `live_mor_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                    awaitClientTool(actionId, call.id ?? actionId, call.name ?? 'manage_order');
                    sendJson({
                      type: 'manageOrderAction',
                      actionId,
                      manageOrder: {
                        id: actionId,
                        action,
                        orderId: typeof args.orderId === 'string' && args.orderId.trim() ? args.orderId.trim().slice(0, 80) : undefined,
                        customerName: typeof args.customerName === 'string' && args.customerName.trim() ? args.customerName.trim().slice(0, 120) : undefined,
                        phone: typeof args.phone === 'string' && args.phone.trim() ? args.phone.trim().slice(0, 40) : undefined,
                        addr: typeof args.addr === 'string' && args.addr.trim() ? args.addr.trim().slice(0, 180) : undefined,
                        when: /^\d{4}-\d{2}-\d{2}$/.test(String(args.when || '')) ? String(args.when) : undefined,
                        status: typeof args.status === 'string' && args.status.trim() ? args.status.trim().slice(0, 40) : undefined,
                        items: items.length > 0 ? items : undefined,
                        itemName: typeof args.itemName === 'string' && args.itemName.trim() ? args.itemName.trim().slice(0, 140) : undefined,
                        note: typeof args.note === 'string' ? args.note.trim().slice(0, 200) : undefined,
                      },
                    });
                  } else if (call.name === 'send_internal_chat') {
                    const workerName = String(args.workerName || '').trim().slice(0, 120);
                    const text = String(args.text || '').trim().slice(0, 1500);
                    if (!workerName || !text) {
                      liveSession?.sendToolResponse({
                        functionResponses: [
                          { id: call.id, name: call.name, response: { ok: false, verified: false, error: 'Xodim ismi yoki xabar matni bo‘sh.' } },
                        ],
                      });
                    } else {
                      const actionId = `live_ich_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                      awaitClientTool(actionId, call.id ?? actionId, call.name ?? 'send_internal_chat');
                      sendJson({
                        type: 'internalChatAction',
                        actionId,
                        internalChat: {
                          id: actionId,
                          workerId: typeof args.workerId === 'string' && args.workerId.trim() ? args.workerId.trim().slice(0, 80) : undefined,
                          workerName,
                          text,
                        },
                      });
                    }
                  } else if (call.name === 'manage_record_op') {
                    const actionId = `live_mng_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                    const rawKind = String(args.targetKind || 'last').toLowerCase();
                    const validKinds = ['m', 't', 'x', 'c', 'y', 'h', 'o', 'p', 'ak', 'as', 'l', 'last'];
                    const targetKind = validKinds.includes(rawKind) ? rawKind : 'last';
                    const rawAct = String(args.action || 'delete_duplicates').toLowerCase();
                    const validActs = ['delete_duplicates', 'delete_matching', 'undo_last', 'edit_matching'];
                    const action = validActs.includes(rawAct) ? rawAct : 'delete_duplicates';
                    awaitClientTool(actionId, call.id ?? actionId, call.name ?? 'manage_record_op');
                    sendJson({
                      type: 'manageOp',
                      actionId,
                      manageOp: {
                        id: actionId,
                        targetKind,
                        targetName: typeof args.targetName === 'string' ? args.targetName.trim().slice(0, 120) : undefined,
                        targetId: typeof args.targetId === 'string' ? args.targetId.trim().slice(0, 80) : undefined,
                        action,
                        matchAmount: Number.isFinite(Number(args.matchAmount)) && Number(args.matchAmount) > 0 ? Number(args.matchAmount) : undefined,
                        matchNote: typeof args.matchNote === 'string' ? args.matchNote.trim().slice(0, 160) : undefined,
                        matchDate: /^\d{4}-\d{2}-\d{2}$/.test(String(args.matchDate || '')) ? String(args.matchDate) : undefined,
                        opIndex: Number.isInteger(Number(args.opIndex)) ? Number(args.opIndex) : undefined,
                        newAmount: Number.isFinite(Number(args.newAmount)) && Number(args.newAmount) > 0 ? Number(args.newAmount) : undefined,
                        newNote: typeof args.newNote === 'string' ? args.newNote.trim().slice(0, 200) : undefined,
                        newDate: /^\d{4}-\d{2}-\d{2}$/.test(String(args.newDate || '')) ? String(args.newDate) : undefined,
                        reclassifyWorkerTo: typeof args.reclassifyWorkerTo === 'string' ? args.reclassifyWorkerTo.trim() : undefined,
                      },
                    });
                  } else if (call.name === 'create_worker_task') {
                    const actionId = `live_tsk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                    awaitClientTool(actionId, call.id ?? actionId, call.name ?? 'create_worker_task');
                    sendJson({
                      type: 'task',
                      actionId,
                      task: {
                        id: actionId,
                        title: String(args.title || 'Yangi vazifa').slice(0, 200),
                        workerName: String(args.workerName || '').slice(0, 80),
                        due: String(args.due || '').slice(0, 40),
                      },
                    });
                  } else if (call.name === 'create_entity') {
                    const rawKind = String(args.kind || 'm').toLowerCase();
                    const kind =
                      rawKind === 't' || rawKind === 'x' || rawKind === 'p' || rawKind === 'as' || rawKind === 'ak'
                        ? rawKind
                        : 'm';
                    const name = String(args.name || '').trim().slice(0, 120);
                    if (!name) {
                      liveSession?.sendToolResponse({
                        functionResponses: [
                          { id: call.id, name: call.name, response: { ok: false, verified: false, error: 'Nomi kiritilmagan.' } },
                        ],
                      });
                    } else {
                      const actionId = `live_ent_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                      awaitClientTool(actionId, call.id ?? actionId, call.name ?? 'create_entity');
                      sendJson({
                        type: 'entity',
                        actionId,
                        entity: {
                          id: actionId,
                          kind,
                          name,
                          phone: typeof args.phone === 'string' && args.phone.trim() ? args.phone.trim().slice(0, 60) : undefined,
                          telegram: typeof args.telegram === 'string' && args.telegram.trim() ? args.telegram.trim().slice(0, 80) : undefined,
                          qty: Number.isFinite(Number(args.qty)) && Number(args.qty) >= 0 ? Number(args.qty) : undefined,
                          costPrice: Number.isFinite(Number(args.costPrice)) && Number(args.costPrice) >= 0 ? Number(args.costPrice) : undefined,
                          sellPrice: Number.isFinite(Number(args.sellPrice)) && Number(args.sellPrice) >= 0 ? Number(args.sellPrice) : undefined,
                          currency: args.currency === 'USD' ? 'USD' : args.currency === 'UZS' ? 'UZS' : undefined,
                          location: typeof args.location === 'string' && args.location.trim() ? args.location.trim().slice(0, 120) : undefined,
                          ownerName: typeof args.ownerName === 'string' && args.ownerName.trim() ? args.ownerName.trim().slice(0, 120) : undefined,
                          barcode: typeof args.barcode === 'string' && args.barcode.trim() ? args.barcode.trim().slice(0, 80) : undefined,
                        },
                      });
                    }
                  } else if (call.name === 'lookup_customer_balance') {
                    const actionId = `live_lkp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                    awaitClientTool(actionId, call.id ?? actionId, call.name ?? 'lookup_customer_balance');
                    sendJson({
                      type: 'lookupRequest',
                      actionId,
                      query: String(args.query || '').trim().slice(0, 120),
                      targetKind: typeof args.targetKind === 'string' ? args.targetKind.trim().toLowerCase() : '',
                    });
                  } else if (call.name === 'record_customer_debt') {
                    const customerName = String(args.customerName || '').trim().slice(0, 120);
                    const customerId = String(args.customerId || '').trim().slice(0, 80) || undefined;
                    const rawKind = String(args.targetKind || '').toLowerCase();
                    const targetKind = rawKind === 't' || rawKind === 'x' || rawKind === 'm' ? rawKind : undefined;
                    const direction = args.direction === 'debt_pay' ? 'debt_pay' : 'debt_add';
                    const amount = Math.abs(Number(args.amount) || 0);
                    const currency = args.currency === 'USD' ? 'USD' : 'UZS';
                    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(args.date || '')) ? String(args.date) : todayIso;
                    const note = String(args.note || '').trim().slice(0, 300);
                    if (!customerName || amount <= 0) {
                      liveSession?.sendToolResponse({
                        functionResponses: [
                          { id: call.id, name: call.name, response: { ok: false, verified: false, error: 'Ism yoki summa kiritilmagan.' } },
                        ],
                      });
                    } else {
                      const actionId = `live_debt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                      awaitClientTool(actionId, call.id ?? actionId, call.name ?? 'record_customer_debt');
                      sendJson({
                        type: 'debtAction',
                        actionId,
                        debtAction: {
                          id: actionId,
                          targetKind,
                          customerId,
                          customerName,
                          direction,
                          amount,
                          currency,
                          note,
                          date,
                        },
                      });
                    }
                  } else if (call.name === 'open_ui_command') {
                    const cmd = String(args.command || '').trim();
                    const valid = [
                      'open_quick_sale',
                      'open_new_order',
                      'open_scanner',
                      'open_assets',
                      'open_chat',
                    ].includes(cmd);
                    if (valid) {
                      sendJson({ type: 'uiCommand', command: cmd });
                    }
                    liveSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: valid
                            ? { ok: true, opened: cmd }
                            : { ok: false, error: 'unknown_command' },
                        },
                      ],
                    });
                  } else if (call.name === 'send_telegram_notification') {
                    const tgText = String(args.text || '').trim().slice(0, 3500);
                    const targetChat = getDefaultTelegramChatId(decoded.uid);
                    const callId = call.id;
                    const callName = call.name;
                    void sendTelegramBotMessage(tgText, targetChat)
                      .then((tgRes) => {
                        sendJson({
                          type: 'telegramResult',
                          ok: tgRes.ok,
                          text: tgText,
                          error: tgRes.error || '',
                        });
                        liveSession?.sendToolResponse({
                          functionResponses: [
                            {
                              id: callId,
                              name: callName,
                              response: tgRes.ok
                                ? { ok: true, status: 'sent_to_telegram' }
                                : { ok: false, error: tgRes.error || 'telegram_not_configured' },
                            },
                          ],
                        });
                      })
                      .catch((tgErr) => {
                        const errMsg =
                          tgErr instanceof Error ? tgErr.message : 'telegram_send_failed';
                        sendJson({
                          type: 'telegramResult',
                          ok: false,
                          text: tgText,
                          error: errMsg,
                        });
                        liveSession?.sendToolResponse({
                          functionResponses: [
                            {
                              id: callId,
                              name: callName,
                              response: { ok: false, error: errMsg },
                            },
                          ],
                        });
                      });
                  }
                }
              },
              onerror: (err: unknown) => {
                console.error('Gemini Live error:', err);
                sendJson({
                  type: 'error',
                  error: 'Jonli ovozli aloqada xatolik yuz berdi.',
                });
              },
              onclose: () => {
                sendJson({ type: 'closed' });
              },
            },
          });

          sendJson({ type: 'ready', status: 'listening' });
        } catch (err) {
          const message =
            err instanceof GeminiConfigError
              ? err.message
              : err instanceof Error
                ? err.message
                : 'Jonli AI aloqa ochilmadi.';
          sendJson({ type: 'error', error: message });
          clientWs.close();
        }
        return;
      }

      if (!liveSession) return;

      if (msg.type === 'clientToolResult' && typeof msg.actionId === 'string') {
        const map = (clientWs as unknown as {
          __daftarPendingTools?: Map<string, { callId: string; callName: string; timer: ReturnType<typeof setTimeout> }>;
          __daftarSetSnap?: (s: Record<string, unknown>) => void;
        }).__daftarPendingTools;
        const setSnap = (clientWs as unknown as { __daftarSetSnap?: (s: Record<string, unknown>) => void }).__daftarSetSnap;
        if (msg.afterSnapshot && typeof msg.afterSnapshot === 'object' && setSnap) {
          setSnap(msg.afterSnapshot as Record<string, unknown>);
        }
        const entry = map?.get(msg.actionId);
        if (entry) {
          clearTimeout(entry.timer);
          map?.delete(msg.actionId);
          liveSession.sendToolResponse({
            functionResponses: [
              {
                id: entry.callId,
                name: entry.callName,
                response: {
                  ok: Boolean(msg.ok),
                  verified: Boolean(msg.verified),
                  message: typeof msg.message === 'string' ? msg.message.slice(0, 300) : '',
                  error: typeof msg.error === 'string' ? msg.error.slice(0, 300) : '',
                },
              },
            ],
          });
        }
      } else if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data) {
        liveSession.sendRealtimeInput({
          audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
        });
      } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
        liveSession.sendRealtimeInput({ text: msg.text.trim().slice(0, 2000) });
      } else if (
        msg.type === 'context' &&
        msg.contextSnapshot &&
        typeof msg.contextSnapshot === 'object'
      ) {
        const setSnap = (clientWs as unknown as { __daftarSetSnap?: (s: Record<string, unknown>) => void }).__daftarSetSnap;
        if (setSnap) setSnap(msg.contextSnapshot as Record<string, unknown>);
        const keptMode =
          (clientWs as unknown as { __daftarLiveMode?: 'team' | 'boss' | 'ops' | 'stats' | 'tasks' }).__daftarLiveMode ||
          'team';
        const todayIso = new Date().toISOString().slice(0, 10);
        liveSession.sendContextUpdate({
          systemInstruction: buildLiveConferenceInstruction(
            msg.contextSnapshot as Record<string, unknown>,
            todayIso,
            keptMode,
          ),
        });
      }
    });
  });
}

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (
            filePath.endsWith('.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('service-worker.js') ||
            filePath.endsWith('manifest.webmanifest') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('version.json')
          ) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  attachLiveAgentsWebSocket(server);
  server.listen(port, '0.0.0.0', () => {
    console.log(`Daftarim server listening on http://0.0.0.0:${port}`);
  });
}

// On Vercel the app is served by the api/index.ts function instead of a long-lived listener.
if (!process.env['VERCEL']) {
  void startServer();
}

export default app;
