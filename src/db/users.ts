import { and, eq } from 'drizzle-orm';
import { db, isSqlConfigured } from './index.ts';
import { users, workspaceMembers, workspaces, workspaceSnapshots } from './schema.ts';

interface MemUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  createdAt: Date;
  updatedAt: Date;
}

interface MemWorkspace {
  id: string;
  ownerUid: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

interface MemMember {
  id: number;
  workspaceId: string;
  userId: number;
  role: string;
  createdAt: Date;
}

interface MemSnapshot {
  workspaceId: string;
  recordId: string;
  kind: string;
  payload: Record<string, unknown>;
  updatedBy: string;
  clientAt: number;
  updatedAt: Date;
}

export interface MemDbState {
  nextUserId: number;
  nextMemberId: number;
  usersByUid: Map<string, MemUser>;
  usersById: Map<number, MemUser>;
  workspaces: Map<string, MemWorkspace>;
  members: Map<string, MemMember>;
  snapshots: Map<string, MemSnapshot>;
}

declare global {
  var _daftarimMemDb: MemDbState | undefined;
}

export const getMemDb = (): MemDbState => {
  if (!global._daftarimMemDb) {
    global._daftarimMemDb = {
      nextUserId: 1,
      nextMemberId: 1,
      usersByUid: new Map(),
      usersById: new Map(),
      workspaces: new Map(),
      members: new Map(),
      snapshots: new Map(),
    };
  }
  return global._daftarimMemDb;
};

const memberKey = (workspaceId: string, userId: number) => `${workspaceId}::${userId}`;
const snapshotKey = (workspaceId: string, recordId: string) => `${workspaceId}::${recordId}`;

export async function getOrCreateUser(uid: string, email: string, displayName: string) {
  if (!isSqlConfigured) {
    const mem = getMemDb();
    const now = new Date();
    const existing = mem.usersByUid.get(uid);
    if (existing) {
      const updated: MemUser = { ...existing, email, displayName, updatedAt: now };
      mem.usersByUid.set(uid, updated);
      mem.usersById.set(updated.id, updated);
      return updated;
    }
    const created: MemUser = {
      id: mem.nextUserId++,
      uid,
      email,
      displayName,
      createdAt: now,
      updatedAt: now,
    };
    mem.usersByUid.set(uid, created);
    mem.usersById.set(created.id, created);
    return created;
  }
  try {
    const result = await db
      .insert(users)
      .values({ uid, email, displayName })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName, updatedAt: new Date() },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function ensureWorkspaceMembership(
  workspaceId: string,
  workspaceName: string,
  uid: string,
  userId: number,
  role: 'owner' | 'editor',
) {
  const incomingName = (workspaceName || '').trim();
  const isGenericIncoming =
    !incomingName ||
    incomingName.toLowerCase() === 'daftarim business' ||
    incomingName.toLowerCase() === 'asosiy daftar';

  if (!isSqlConfigured) {
    const mem = getMemDb();
    const now = new Date();
    const existingWs = mem.workspaces.get(workspaceId);
    if (!existingWs) {
      mem.workspaces.set(workspaceId, {
        id: workspaceId,
        ownerUid: uid,
        name: incomingName || 'Daftarim Business',
        createdAt: now,
        updatedAt: now,
      });
      const mk = memberKey(workspaceId, userId);
      if (!mem.members.has(mk)) {
        mem.members.set(mk, {
          id: mem.nextMemberId++,
          workspaceId,
          userId,
          role,
          createdAt: now,
        });
      }
      return;
    }
    const isOwner = existingWs.ownerUid === uid;
    const mk = memberKey(workspaceId, userId);
    if (!isOwner && !mem.members.has(mk)) {
      throw new Error('Forbidden workspace access');
    }
    if (isOwner && !isGenericIncoming && existingWs.name !== incomingName) {
      mem.workspaces.set(workspaceId, { ...existingWs, name: incomingName, updatedAt: now });
    }
    if (!mem.members.has(mk)) {
      mem.members.set(mk, {
        id: mem.nextMemberId++,
        workspaceId,
        userId,
        role,
        createdAt: now,
      });
    }
    return;
  }

  try {
    const existingWs = await db
      .select({ id: workspaces.id, name: workspaces.name, ownerUid: workspaces.ownerUid })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);

    if (existingWs.length === 0) {
      await db
        .insert(workspaces)
        .values({ id: workspaceId, ownerUid: uid, name: incomingName || 'Daftarim Business' });
      await db
        .insert(workspaceMembers)
        .values({ workspaceId, userId, role })
        .onConflictDoNothing();
      return;
    }

    const isOwner = existingWs[0].ownerUid === uid;
    const alreadyMember = isOwner ? true : await isWorkspaceMember(workspaceId, userId);
    if (!isOwner && !alreadyMember) {
      throw new Error('Forbidden workspace access');
    }

    if (isOwner && !isGenericIncoming && existingWs[0].name !== incomingName) {
      await db
        .update(workspaces)
        .set({ name: incomingName, updatedAt: new Date() })
        .where(eq(workspaces.id, workspaceId));
    }

    await db
      .insert(workspaceMembers)
      .values({ workspaceId, userId, role })
      .onConflictDoNothing();
  } catch (error) {
    if (error instanceof Error && error.message === 'Forbidden workspace access') {
      throw error;
    }
    console.error('Database workspace upsert failed:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function isWorkspaceMember(workspaceId: string, userId: number): Promise<boolean> {
  if (!isSqlConfigured) {
    return getMemDb().members.has(memberKey(workspaceId, userId));
  }
  try {
    const rows = await db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, userId),
        ),
      )
      .limit(1);
    return rows.length > 0;
  } catch (error) {
    console.error('Database membership check failed:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function upsertWorkspaceSnapshot(
  workspaceId: string,
  recordId: string,
  kind: string,
  payload: Record<string, unknown>,
  updatedBy: string,
  clientAt: number,
) {
  if (!isSqlConfigured) {
    const mem = getMemDb();
    mem.snapshots.set(snapshotKey(workspaceId, recordId), {
      workspaceId,
      recordId,
      kind,
      payload,
      updatedBy,
      clientAt,
      updatedAt: new Date(),
    });
    return;
  }
  try {
    await db
      .insert(workspaceSnapshots)
      .values({
        workspaceId,
        recordId,
        kind,
        payload,
        updatedBy,
        clientAt,
      })
      .onConflictDoUpdate({
        target: [workspaceSnapshots.workspaceId, workspaceSnapshots.recordId],
        set: {
          kind,
          payload,
          updatedBy,
          clientAt,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Database snapshot upsert failed:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function upsertWorkspaceSnapshotsBatch(
  workspaceId: string,
  items: Array<{
    recordId: string;
    kind: string;
    payload: Record<string, unknown>;
    clientAt: number;
  }>,
  updatedBy: string,
) {
  if (items.length === 0) return;
  if (!isSqlConfigured) {
    const mem = getMemDb();
    const now = new Date();
    for (const item of items) {
      mem.snapshots.set(snapshotKey(workspaceId, item.recordId), {
        workspaceId,
        recordId: item.recordId,
        kind: item.kind,
        payload: item.payload,
        updatedBy,
        clientAt: item.clientAt,
        updatedAt: now,
      });
    }
    return;
  }
  try {
    const now = new Date();
    await db.transaction(async (tx) => {
      for (const item of items) {
        await tx
          .insert(workspaceSnapshots)
          .values({
            workspaceId,
            recordId: item.recordId,
            kind: item.kind,
            payload: item.payload,
            updatedBy,
            clientAt: item.clientAt,
          })
          .onConflictDoUpdate({
            target: [workspaceSnapshots.workspaceId, workspaceSnapshots.recordId],
            set: {
              kind: item.kind,
              payload: item.payload,
              updatedBy,
              clientAt: item.clientAt,
              updatedAt: now,
            },
          });
      }
    });
  } catch (error) {
    console.error('Database batch snapshot upsert failed:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function listWorkspaceSnapshots(workspaceId: string) {
  if (!isSqlConfigured) {
    const out: Array<{
      recordId: string;
      kind: string;
      payload: unknown;
      updatedBy: string;
      clientAt: number;
      updatedAt: Date;
    }> = [];
    for (const s of getMemDb().snapshots.values()) {
      if (s.workspaceId === workspaceId) {
        out.push({
          recordId: s.recordId,
          kind: s.kind,
          payload: s.payload,
          updatedBy: s.updatedBy,
          clientAt: s.clientAt,
          updatedAt: s.updatedAt,
        });
      }
    }
    return out;
  }
  try {
    return await db
      .select({
        recordId: workspaceSnapshots.recordId,
        kind: workspaceSnapshots.kind,
        payload: workspaceSnapshots.payload,
        updatedBy: workspaceSnapshots.updatedBy,
        clientAt: workspaceSnapshots.clientAt,
        updatedAt: workspaceSnapshots.updatedAt,
      })
      .from(workspaceSnapshots)
      .where(eq(workspaceSnapshots.workspaceId, workspaceId));
  } catch (error) {
    console.error('Database snapshot list failed:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function listRegisteredMembers(workspaceId: string) {
  if (!isSqlConfigured) {
    const mem = getMemDb();
    const out: Array<{
      uid: string;
      email: string;
      displayName: string;
      role: string;
      createdAt: Date;
    }> = [];
    for (const m of mem.members.values()) {
      if (m.workspaceId !== workspaceId) continue;
      const u = mem.usersById.get(m.userId);
      if (!u) continue;
      out.push({
        uid: u.uid,
        email: u.email,
        displayName: u.displayName,
        role: m.role,
        createdAt: m.createdAt,
      });
    }
    return out;
  }
  try {
    return await db
      .select({
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
        role: workspaceMembers.role,
        createdAt: workspaceMembers.createdAt,
      })
      .from(workspaceMembers)
      .innerJoin(users, eq(workspaceMembers.userId, users.id))
      .where(eq(workspaceMembers.workspaceId, workspaceId));
  } catch (error) {
    console.error('Database members list failed:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export interface MatchedWorkerRow {
  workspaceId: string;
  workspaceName: string;
  recordId: string;
  payload: Record<string, unknown>;
}

const normalizeCode = (raw: string) =>
  raw.toUpperCase().replace(/[^A-Z0-9]/g, '');

const normalizeBizName = (raw: string) =>
  raw.trim().toLowerCase().replace(/\s+/g, ' ');

const normalizeBizSlug = (raw: string) =>
  raw.trim().toLowerCase().replace(/[^a-z0-9\u0400-\u04ff]+/g, '');

export async function findWorkerCodeConflict(
  workspaceId: string,
  excludeRecordId: string,
  code: string,
): Promise<{ recordId: string; name: string } | null> {
  const cleanCode = normalizeCode(code);
  if (cleanCode.length < 4) return null;
  if (!isSqlConfigured) {
    for (const r of getMemDb().snapshots.values()) {
      if (r.workspaceId !== workspaceId || r.recordId === excludeRecordId) continue;
      const p = (r.payload || {}) as Record<string, unknown>;
      if (r.kind !== 'x' && p.k !== 'x') continue;
      const rowCode = typeof p.code === 'string' ? normalizeCode(p.code) : '';
      if (rowCode && rowCode === cleanCode) {
        return { recordId: r.recordId, name: String(p.n || 'Xodim') };
      }
    }
    return null;
  }
  try {
    const rows = await db
      .select({
        recordId: workspaceSnapshots.recordId,
        kind: workspaceSnapshots.kind,
        payload: workspaceSnapshots.payload,
      })
      .from(workspaceSnapshots)
      .where(eq(workspaceSnapshots.workspaceId, workspaceId));

    for (const r of rows) {
      if (r.recordId === excludeRecordId) continue;
      const p = (r.payload || {}) as Record<string, unknown>;
      if (r.kind !== 'x' && p.k !== 'x') continue;
      const rowCode = typeof p.code === 'string' ? normalizeCode(p.code) : '';
      if (rowCode && rowCode === cleanCode) {
        return { recordId: r.recordId, name: String(p.n || 'Xodim') };
      }
    }
    return null;
  } catch (error) {
    console.error('Database worker code conflict check failed:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function findWorkersByCode(
  code: string,
  bizName?: string,
): Promise<MatchedWorkerRow[]> {
  try {
    const cleanCode = normalizeCode(code);
    if (cleanCode.length < 4) return [];

    let rows: Array<{
      workspaceId: string;
      workspaceName: string;
      ownerDisplayName: string | null;
      ownerEmail: string | null;
      recordId: string;
      kind: string;
      payload: unknown;
    }>;

    if (!isSqlConfigured) {
      const mem = getMemDb();
      rows = [];
      for (const s of mem.snapshots.values()) {
        const ws = mem.workspaces.get(s.workspaceId);
        if (!ws) continue;
        const owner = mem.usersByUid.get(ws.ownerUid);
        rows.push({
          workspaceId: ws.id,
          workspaceName: ws.name,
          ownerDisplayName: owner?.displayName ?? null,
          ownerEmail: owner?.email ?? null,
          recordId: s.recordId,
          kind: s.kind,
          payload: s.payload,
        });
      }
    } else {
      rows = await db
        .select({
          workspaceId: workspaces.id,
          workspaceName: workspaces.name,
          ownerDisplayName: users.displayName,
          ownerEmail: users.email,
          recordId: workspaceSnapshots.recordId,
          kind: workspaceSnapshots.kind,
          payload: workspaceSnapshots.payload,
        })
        .from(workspaceSnapshots)
        .innerJoin(workspaces, eq(workspaceSnapshots.workspaceId, workspaces.id))
        .leftJoin(users, eq(workspaces.ownerUid, users.uid));
    }

    const cleanBiz = bizName ? normalizeBizName(bizName) : '';
    const cleanBizSlug = bizName ? normalizeBizSlug(bizName) : '';
    const matchesCandidate = (candidateRaw: string | null | undefined) => {
      if (!candidateRaw) return false;
      const norm = normalizeBizName(candidateRaw);
      const slug = normalizeBizSlug(candidateRaw);
      if (!norm || norm === 'asosiy daftar' || norm === 'daftarim business') return false;
      return (
        norm === cleanBiz ||
        (cleanBizSlug.length >= 2 && slug.length >= 2 && slug === cleanBizSlug)
      );
    };

    return rows
      .filter((r) => {
        const p = (r.payload || {}) as Record<string, unknown>;
        const isWorker = r.kind === 'x' || p.k === 'x';
        if (!isWorker) return false;
        const rowCode = typeof p.code === 'string' ? normalizeCode(p.code) : '';
        if (!rowCode || rowCode !== cleanCode) return false;
        if (cleanBiz) {
          const emailPrefix =
            r.ownerEmail && r.ownerEmail.startsWith('biz.')
              ? r.ownerEmail.split('@')[0].slice(4)
              : '';
          return (
            matchesCandidate(r.workspaceName) ||
            matchesCandidate(r.ownerDisplayName) ||
            matchesCandidate(emailPrefix)
          );
        }
        return true;
      })
      .map((r) => {
        const wsName =
          r.workspaceName &&
          r.workspaceName.toLowerCase() !== 'asosiy daftar' &&
          r.workspaceName.toLowerCase() !== 'daftarim business'
            ? r.workspaceName
            : r.ownerDisplayName || r.workspaceName || 'Daftarim Business';
        return {
          workspaceId: r.workspaceId,
          workspaceName: wsName,
          recordId: r.recordId,
          payload: r.payload as Record<string, unknown>,
        };
      });
  } catch (error) {
    console.error('Database worker lookup failed:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function getWorkspaceSnapshot(
  workspaceId: string,
  recordId: string,
) {
  if (!isSqlConfigured) {
    const row = getMemDb().snapshots.get(snapshotKey(workspaceId, recordId));
    if (!row) return null;
    return {
      recordId: row.recordId,
      kind: row.kind,
      payload: row.payload as unknown,
      updatedBy: row.updatedBy,
      clientAt: row.clientAt,
      updatedAt: row.updatedAt,
    };
  }
  try {
    const rows = await db
      .select({
        recordId: workspaceSnapshots.recordId,
        kind: workspaceSnapshots.kind,
        payload: workspaceSnapshots.payload,
        updatedBy: workspaceSnapshots.updatedBy,
        clientAt: workspaceSnapshots.clientAt,
        updatedAt: workspaceSnapshots.updatedAt,
      })
      .from(workspaceSnapshots)
      .where(
        and(
          eq(workspaceSnapshots.workspaceId, workspaceId),
          eq(workspaceSnapshots.recordId, recordId),
        ),
      )
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Database snapshot read failed:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

