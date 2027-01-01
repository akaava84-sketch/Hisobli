import { and, asc, desc, eq } from 'drizzle-orm';
import crypto from 'node:crypto';
import { db, isSqlConfigured } from './index.ts';
import { chatAttachments, chatMessages, workspaceSnapshots } from './schema.ts';
import { getMemDb } from './users.ts';

export type ChatSenderRole = 'owner' | 'worker';
export type ChatMsgType = 'text' | 'voice' | 'image' | 'video' | 'video_note' | 'file';

export interface ChatThreadSummary {
  workerRecordId: string;
  workerName: string;
  lastMessageText: string;
  lastMessageType: ChatMsgType | null;
  lastMessageSenderRole: ChatSenderRole | null;
  lastMessageAt: string | null;
  unreadCount: number;
  totalCount: number;
}

export interface ChatMessageRow {
  id: string;
  workspaceId: string;
  workerRecordId: string;
  senderRole: ChatSenderRole;
  senderName: string;
  msgType: ChatMsgType;
  text: string;
  attachmentId: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  attachmentSize: number | null;
  durationSec: number | null;
  readByOwner: boolean;
  readByWorker: boolean;
  replyToId: string | null;
  replyPreview: string | null;
  createdAt: string;
}

interface MemChatMessage {
  id: string;
  workspaceId: string;
  workerRecordId: string;
  senderRole: string;
  senderName: string;
  msgType: string;
  text: string;
  attachmentId: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  attachmentSize: number | null;
  durationSec: number | null;
  readByOwner: boolean;
  readByWorker: boolean;
  replyToId: string | null;
  replyPreview: string | null;
  createdAt: Date;
}

interface MemChatAttachment {
  id: string;
  workspaceId: string;
  workerRecordId: string;
  mimeType: string;
  fileName: string;
  size: number;
  dataBase64: string;
  createdAt: Date;
}

interface MemChatState {
  messages: Map<string, MemChatMessage>;
  attachments: Map<string, MemChatAttachment>;
}

declare global {
  var _daftarimMemChat: MemChatState | undefined;
}

const getMemChat = (): MemChatState => {
  if (!global._daftarimMemChat) {
    global._daftarimMemChat = {
      messages: new Map(),
      attachments: new Map(),
    };
  }
  return global._daftarimMemChat;
};

const mapMsgRow = (r: MemChatMessage): ChatMessageRow => ({
  id: r.id,
  workspaceId: r.workspaceId,
  workerRecordId: r.workerRecordId,
  senderRole: r.senderRole === 'owner' ? 'owner' : 'worker',
  senderName: r.senderName,
  msgType: (['text', 'voice', 'image', 'video', 'video_note', 'file'].includes(r.msgType)
    ? r.msgType
    : 'text') as ChatMsgType,
  text: r.text,
  attachmentId: r.attachmentId,
  attachmentName: r.attachmentName,
  attachmentMime: r.attachmentMime,
  attachmentSize: r.attachmentSize,
  durationSec: r.durationSec,
  readByOwner: r.readByOwner,
  readByWorker: r.readByWorker,
  replyToId: r.replyToId,
  replyPreview: r.replyPreview,
  createdAt: r.createdAt.toISOString(),
});

const previewForMessage = (msg: MemChatMessage): string => {
  if (msg.text && msg.text.trim()) return msg.text.trim().slice(0, 90);
  if (msg.msgType === 'voice') return '🎤 Ovozli xabar';
  if (msg.msgType === 'image') return '📷 Rasm';
  if (msg.msgType === 'video') return '🎬 Video';
  if (msg.msgType === 'video_note') return '⭕ Video-xabar';
  if (msg.msgType === 'file') return `📎 ${msg.attachmentName || 'Fayl'}`;
  return '';
};

export async function listChatThreads(
  workspaceId: string,
  viewerRole: ChatSenderRole,
  onlyWorkerRecordId?: string,
): Promise<{ threads: ChatThreadSummary[]; totalUnread: number }> {
  let workerSnaps: Array<{ recordId: string; kind: string; payload: unknown }>;
  let msgs: MemChatMessage[];

  if (!isSqlConfigured) {
    workerSnaps = Array.from(getMemDb().snapshots.values()).filter((s) => {
      if (s.workspaceId !== workspaceId) return false;
      return onlyWorkerRecordId ? s.recordId === onlyWorkerRecordId : s.kind === 'x';
    });
    msgs = Array.from(getMemChat().messages.values())
      .filter((m) => {
        if (m.workspaceId !== workspaceId) return false;
        return onlyWorkerRecordId ? m.workerRecordId === onlyWorkerRecordId : true;
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  } else {
    [workerSnaps, msgs] = await Promise.all([
      db
        .select({
          recordId: workspaceSnapshots.recordId,
          kind: workspaceSnapshots.kind,
          payload: workspaceSnapshots.payload,
        })
        .from(workspaceSnapshots)
        .where(
          onlyWorkerRecordId
            ? and(
                eq(workspaceSnapshots.workspaceId, workspaceId),
                eq(workspaceSnapshots.recordId, onlyWorkerRecordId),
              )
            : and(
                eq(workspaceSnapshots.workspaceId, workspaceId),
                eq(workspaceSnapshots.kind, 'x'),
              ),
        ),
      db
        .select()
        .from(chatMessages)
        .where(
          onlyWorkerRecordId
            ? and(
                eq(chatMessages.workspaceId, workspaceId),
                eq(chatMessages.workerRecordId, onlyWorkerRecordId),
              )
            : eq(chatMessages.workspaceId, workspaceId),
        )
        .orderBy(desc(chatMessages.createdAt)),
    ]);
  }

  const map = new Map<string, ChatThreadSummary>();
  for (const w of workerSnaps) {
    const p = (w.payload || {}) as Record<string, unknown>;
    if (w.kind !== 'x' && p.k !== 'x') continue;
    map.set(w.recordId, {
      workerRecordId: w.recordId,
      workerName: String(p.n || 'Xodim'),
      lastMessageText: '',
      lastMessageType: null,
      lastMessageSenderRole: null,
      lastMessageAt: null,
      unreadCount: 0,
      totalCount: 0,
    });
  }

  let totalUnread = 0;
  for (const m of msgs) {
    let entry = map.get(m.workerRecordId);
    if (!entry) {
      entry = {
        workerRecordId: m.workerRecordId,
        workerName: m.senderRole === 'worker' ? m.senderName || 'Xodim' : 'Xodim',
        lastMessageText: '',
        lastMessageType: null,
        lastMessageSenderRole: null,
        lastMessageAt: null,
        unreadCount: 0,
        totalCount: 0,
      };
      map.set(m.workerRecordId, entry);
    }
    entry.totalCount += 1;
    if (!entry.lastMessageAt) {
      entry.lastMessageAt = m.createdAt.toISOString();
      entry.lastMessageText = previewForMessage(m);
      entry.lastMessageType = (['text', 'voice', 'image', 'video', 'video_note', 'file'].includes(m.msgType)
        ? m.msgType
        : 'text') as ChatMsgType;
      entry.lastMessageSenderRole = m.senderRole === 'owner' ? 'owner' : 'worker';
    }
    const isUnreadForViewer =
      viewerRole === 'owner'
        ? m.senderRole === 'worker' && !m.readByOwner
        : m.senderRole === 'owner' && !m.readByWorker;
    if (isUnreadForViewer) {
      entry.unreadCount += 1;
      totalUnread += 1;
    }
  }

  const threads = Array.from(map.values()).sort((a, b) => {
    if (a.unreadCount > 0 && b.unreadCount === 0) return -1;
    if (b.unreadCount > 0 && a.unreadCount === 0) return 1;
    if (a.lastMessageAt && b.lastMessageAt) {
      return b.lastMessageAt.localeCompare(a.lastMessageAt);
    }
    if (a.lastMessageAt) return -1;
    if (b.lastMessageAt) return 1;
    return a.workerName.localeCompare(b.workerName);
  });

  return { threads, totalUnread };
}

export async function listChatMessages(
  workspaceId: string,
  workerRecordId: string,
  limitCount = 200,
): Promise<ChatMessageRow[]> {
  const safeLimit = Math.max(1, Math.min(300, limitCount));
  if (!isSqlConfigured) {
    return Array.from(getMemChat().messages.values())
      .filter((m) => m.workspaceId === workspaceId && m.workerRecordId === workerRecordId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .slice(0, safeLimit)
      .map(mapMsgRow);
  }
  const rows = await db
    .select()
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.workspaceId, workspaceId),
        eq(chatMessages.workerRecordId, workerRecordId),
      ),
    )
    .orderBy(asc(chatMessages.createdAt))
    .limit(safeLimit);

  return rows.map(mapMsgRow);
}

export async function insertChatMessage(input: {
  workspaceId: string;
  workerRecordId: string;
  senderRole: ChatSenderRole;
  senderName: string;
  msgType: ChatMsgType;
  text: string;
  durationSec?: number | null;
  replyToId?: string | null;
  replyPreview?: string | null;
  attachment?: {
    mimeType: string;
    fileName: string;
    size: number;
    dataBase64: string;
  } | null;
}): Promise<ChatMessageRow> {
  const msgId = `m_${crypto.randomUUID().replace(/-/g, '')}`;
  let attachmentId: string | null = null;
  let attachmentName: string | null = null;
  let attachmentMime: string | null = null;
  let attachmentSize: number | null = null;

  if (!isSqlConfigured) {
    const mem = getMemChat();
    const now = new Date();
    if (input.attachment) {
      attachmentId = `a_${crypto.randomUUID().replace(/-/g, '')}`;
      attachmentName = input.attachment.fileName;
      attachmentMime = input.attachment.mimeType;
      attachmentSize = input.attachment.size;
      mem.attachments.set(attachmentId, {
        id: attachmentId,
        workspaceId: input.workspaceId,
        workerRecordId: input.workerRecordId,
        mimeType: attachmentMime,
        fileName: attachmentName,
        size: attachmentSize,
        dataBase64: input.attachment.dataBase64,
        createdAt: now,
      });
    }
    const created: MemChatMessage = {
      id: msgId,
      workspaceId: input.workspaceId,
      workerRecordId: input.workerRecordId,
      senderRole: input.senderRole,
      senderName: input.senderName.slice(0, 120),
      msgType: input.msgType,
      text: input.text.slice(0, 4000),
      attachmentId,
      attachmentName,
      attachmentMime,
      attachmentSize,
      durationSec: input.durationSec ?? null,
      readByOwner: input.senderRole === 'owner',
      readByWorker: input.senderRole === 'worker',
      replyToId: input.replyToId ? input.replyToId.slice(0, 80) : null,
      replyPreview: input.replyPreview ? input.replyPreview.slice(0, 140) : null,
      createdAt: now,
    };
    mem.messages.set(msgId, created);
    return mapMsgRow(created);
  }

  if (input.attachment) {
    attachmentId = `a_${crypto.randomUUID().replace(/-/g, '')}`;
    attachmentName = input.attachment.fileName;
    attachmentMime = input.attachment.mimeType;
    attachmentSize = input.attachment.size;
    await db.insert(chatAttachments).values({
      id: attachmentId,
      workspaceId: input.workspaceId,
      workerRecordId: input.workerRecordId,
      mimeType: attachmentMime,
      fileName: attachmentName,
      size: attachmentSize,
      dataBase64: input.attachment.dataBase64,
    });
  }

  const [created] = await db
    .insert(chatMessages)
    .values({
      id: msgId,
      workspaceId: input.workspaceId,
      workerRecordId: input.workerRecordId,
      senderRole: input.senderRole,
      senderName: input.senderName.slice(0, 120),
      msgType: input.msgType,
      text: input.text.slice(0, 4000),
      attachmentId,
      attachmentName,
      attachmentMime,
      attachmentSize,
      durationSec: input.durationSec ?? null,
      readByOwner: input.senderRole === 'owner',
      readByWorker: input.senderRole === 'worker',
      replyToId: input.replyToId ? input.replyToId.slice(0, 80) : null,
      replyPreview: input.replyPreview ? input.replyPreview.slice(0, 140) : null,
    })
    .returning();

  return mapMsgRow(created);
}

export async function markChatThreadRead(
  workspaceId: string,
  workerRecordId: string,
  viewerRole: ChatSenderRole,
): Promise<void> {
  if (!isSqlConfigured) {
    for (const m of getMemChat().messages.values()) {
      if (m.workspaceId !== workspaceId || m.workerRecordId !== workerRecordId) continue;
      if (viewerRole === 'owner' && m.senderRole === 'worker' && !m.readByOwner) {
        m.readByOwner = true;
      } else if (viewerRole === 'worker' && m.senderRole === 'owner' && !m.readByWorker) {
        m.readByWorker = true;
      }
    }
    return;
  }
  if (viewerRole === 'owner') {
    await db
      .update(chatMessages)
      .set({ readByOwner: true })
      .where(
        and(
          eq(chatMessages.workspaceId, workspaceId),
          eq(chatMessages.workerRecordId, workerRecordId),
          eq(chatMessages.senderRole, 'worker'),
          eq(chatMessages.readByOwner, false),
        ),
      );
  } else {
    await db
      .update(chatMessages)
      .set({ readByWorker: true })
      .where(
        and(
          eq(chatMessages.workspaceId, workspaceId),
          eq(chatMessages.workerRecordId, workerRecordId),
          eq(chatMessages.senderRole, 'owner'),
          eq(chatMessages.readByWorker, false),
        ),
      );
  }
}

export async function getChatMessageById(messageId: string) {
  if (!isSqlConfigured) {
    return getMemChat().messages.get(messageId) ?? null;
  }
  const [row] = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.id, messageId))
    .limit(1);
  return row ?? null;
}

export async function deleteChatMessage(messageId: string, workspaceId: string) {
  if (!isSqlConfigured) {
    const mem = getMemChat();
    const existing = mem.messages.get(messageId);
    if (!existing || existing.workspaceId !== workspaceId) return null;
    mem.messages.delete(messageId);
    if (existing.attachmentId) {
      const att = mem.attachments.get(existing.attachmentId);
      if (att && att.workspaceId === workspaceId) {
        mem.attachments.delete(existing.attachmentId);
      }
    }
    return existing;
  }
  const [existing] = await db
    .select()
    .from(chatMessages)
    .where(and(eq(chatMessages.id, messageId), eq(chatMessages.workspaceId, workspaceId)))
    .limit(1);
  if (!existing) return null;

  await db
    .delete(chatMessages)
    .where(and(eq(chatMessages.id, messageId), eq(chatMessages.workspaceId, workspaceId)));

  if (existing.attachmentId) {
    await db
      .delete(chatAttachments)
      .where(
        and(
          eq(chatAttachments.id, existing.attachmentId),
          eq(chatAttachments.workspaceId, workspaceId),
        ),
      );
  }
  return existing;
}

export async function getChatAttachment(attachmentId: string, workspaceId: string) {
  if (!isSqlConfigured) {
    const row = getMemChat().attachments.get(attachmentId);
    if (!row || row.workspaceId !== workspaceId) return null;
    return row;
  }
  const [row] = await db
    .select()
    .from(chatAttachments)
    .where(
      and(
        eq(chatAttachments.id, attachmentId),
        eq(chatAttachments.workspaceId, workspaceId),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function insertWorkspaceMedia(input: {
  workspaceId: string;
  mimeType: string;
  fileName: string;
  size: number;
  dataBase64: string;
}): Promise<{ id: string; mimeType: string; fileName: string; size: number }> {
  const id = `med_${crypto.randomUUID().replace(/-/g, '')}`;
  if (!isSqlConfigured) {
    getMemChat().attachments.set(id, {
      id,
      workspaceId: input.workspaceId,
      workerRecordId: '__media__',
      mimeType: input.mimeType,
      fileName: input.fileName,
      size: input.size,
      dataBase64: input.dataBase64,
      createdAt: new Date(),
    });
    return { id, mimeType: input.mimeType, fileName: input.fileName, size: input.size };
  }
  await db.insert(chatAttachments).values({
    id,
    workspaceId: input.workspaceId,
    workerRecordId: '__media__',
    mimeType: input.mimeType,
    fileName: input.fileName,
    size: input.size,
    dataBase64: input.dataBase64,
  });
  return { id, mimeType: input.mimeType, fileName: input.fileName, size: input.size };
}

export async function getWorkspaceMedia(mediaId: string, workspaceId: string) {
  const row = await getChatAttachment(mediaId, workspaceId);
  if (!row || row.workerRecordId !== '__media__') return null;
  return row;
}

