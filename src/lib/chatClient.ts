import { auth } from './firebase';

export type ChatSenderRole = 'owner' | 'worker';
export type ChatMsgType = 'text' | 'voice' | 'image' | 'video' | 'video_note' | 'file';
export type UiCommand = 'open_quick_sale' | 'open_new_order' | 'open_scanner' | 'open_assets' | 'open_chat';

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

export interface ChatAuthContext {
  workspaceId: string;
  workerToken?: string | null;
}

export type AgentKind = 'boss' | 'ops' | 'stats' | 'tasks';
export type RoundtableSpeaker = 'ops' | 'stats' | 'tasks';

export interface OrderLineInput {
  name: string;
  qty: number;
  unitPrice: number;
  cost?: number;
}

export interface PendingFinanceAction {
  id: string;
  type: 'cash_in' | 'cash_out' | 'order';
  summary: string;
  amount: number;
  currency: 'UZS' | 'USD';
  category: string;
  note: string;
  date: string;
  customer?: string;
  phone?: string;
  addr?: string;
  itemName?: string;
  qty?: number;
  unitPrice?: number;
  items?: OrderLineInput[];
  when?: string;
}

export interface PendingDebtAction {
  id: string;
  /** 'm' = mijoz, 't' = ta'minotchi, 'x' = xodim */
  targetKind?: 'm' | 't' | 'x';
  customerId?: string;
  customerName: string;
  /** 'debt_add' = qarzga olindi / hisobiga qo‘shildi, 'debt_pay' = to‘lov qilindi */
  direction: 'debt_add' | 'debt_pay';
  amount: number;
  currency: 'UZS' | 'USD';
  note: string;
  date: string;
  allowDuplicate?: boolean;
}

export interface PendingWorkerEntryAction {
  id: string;
  workerId?: string;
  workerName: string;
  entryType: 'advance_give' | 'advance_repay' | 'fine_add' | 'fine_pay' | 'earn' | 'pay';
  amount: number;
  currency: 'UZS' | 'USD';
  note: string;
  date: string;
}

export interface PendingBrakAction {
  id: string;
  productName: string;
  qty: number;
  unitPrice?: number;
  currency: 'UZS' | 'USD';
  unit?: string;
  reason: string;
  fromWarehouse?: boolean;
  date: string;
}

export interface PendingSaleAction {
  id: string;
  customerId?: string;
  customerName?: string;
  items: OrderLineInput[];
  currency: 'UZS' | 'USD';
  payMethod?: 'Naqd' | 'Karta' | 'O‘tkazma' | 'Nasiya';
  paidAmount?: number;
  discount?: number;
  note?: string;
  date: string;
}

export interface PendingInventoryAction {
  id: string;
  targetKind: 'p' | 'as' | 'ak';
  operation: 'add' | 'subtract' | 'set' | 'update' | 'rename' | 'delete';
  name: string;
  newName?: string;
  barcode?: string;
  qty: number;
  price?: number;
  sellPrice?: number;
  currency?: 'UZS' | 'USD';
  location?: string;
  ownerName?: string;
  note?: string;
}

export interface PendingManageSaleAction {
  id: string;
  action: 'append_items' | 'remove_item' | 'update' | 'delete';
  saleNo?: number | string;
  customerName?: string;
  items?: OrderLineInput[];
  itemName?: string;
  discount?: number;
  paidAmount?: number;
  payMethod?: 'Naqd' | 'Karta' | 'O‘tkazma' | 'Nasiya';
  note?: string;
  date?: string;
}

export interface PendingManageOrderAction {
  id: string;
  action: 'append_items' | 'remove_item' | 'update' | 'delete';
  orderId?: string;
  customerName?: string;
  phone?: string;
  addr?: string;
  when?: string;
  status?: number;
  items?: OrderLineInput[];
  itemName?: string;
  note?: string;
  date?: string;
}

export interface PendingInternalChatAction {
  id: string;
  workerId?: string;
  workerName: string;
  text: string;
}

export interface PendingManageOpAction {
  id: string;
  targetKind: 'm' | 't' | 'x' | 'c' | 'y' | 'h' | 'o' | 'p' | 'ak' | 'as' | 'l' | 'last';
  targetName?: string;
  targetId?: string;
  action: 'delete_duplicates' | 'delete_matching' | 'undo_last' | 'edit_matching';
  matchAmount?: number;
  matchNote?: string;
  matchDate?: string;
  opIndex?: number;
  newAmount?: number;
  newNote?: string;
  newDate?: string;
  reclassifyWorkerTo?: 'advance_give' | 'advance_repay' | 'fine_add' | 'fine_pay' | 'earn' | 'pay';
}

export interface StatHighlight {
  label: string;
  value: string;
  tone: 'good' | 'bad' | 'neutral';
}

export interface PendingTaskAction {
  id: string;
  title: string;
  workerName: string;
  due: string;
}

export interface PresentationSlide {
  heading: string;
  bullets: string[];
  metricLabel: string;
  metricValue: string;
  accent: string;
  narration: string;
}

export interface PresentationDeck {
  title: string;
  subtitle: string;
  slides: PresentationSlide[];
}

export interface PendingEmailDraft {
  id: string;
  to: string;
  recipientName?: string;
  subject: string;
  body: string;
}

export interface PendingSmsDraft {
  id: string;
  phone: string;
  recipientName: string;
  body: string;
}

export interface PendingTelegramDraft {
  id: string;
  handleOrPhone: string;
  recipientName: string;
  body: string;
}

export interface CodeChangeSuggestion {
  id: string;
  file: string;
  summary: string;
  code: string;
}

export interface TelegramBotDraft {
  id: string;
  text: string;
  chatId?: string;
}

export interface GmailContextItem {
  from: string;
  subject: string;
  date: string;
  snippet: string;
}

export interface PendingEntityAction {
  id: string;
  kind: 'm' | 't' | 'x' | 'p' | 'as' | 'ak';
  name: string;
  phone?: string;
  telegram?: string;
  birthday?: string;
  costPrice?: number;
  sellPrice?: number;
  qty?: number;
  currency?: 'UZS' | 'USD';
  location?: string;
  ownerName?: string;
  barcode?: string;
  itemImageId?: string;
}

export interface AgentRunResult {
  reply: string;
  transcript: string;
  pendingActions: PendingFinanceAction[];
  pendingDebtActions: PendingDebtAction[];
  pendingEntities: PendingEntityAction[];
  highlights: StatHighlight[];
  pendingTasks: PendingTaskAction[];
  presentation: PresentationDeck | null;
  emailDrafts: PendingEmailDraft[];
  emailQuery?: string;
  smsDrafts: PendingSmsDraft[];
  telegramDrafts: PendingTelegramDraft[];
  telegramBotMessages: TelegramBotDraft[];
  codeChanges: CodeChangeSuggestion[];
  aiStudioPrompt?: string;
  uiCommand?: UiCommand;
}

export interface ItemClassificationResult {
  itemType: 'yuk' | 'asset' | 'aksessuar';
  name: string;
  estimatedValue: number;
  currency: 'UZS' | 'USD';
  locationHint: string;
  confidence: number;
  needsBossConfirm: boolean;
  reason: string;
}

export interface TeamBriefingResult {
  generatedAt: number;
  headline: string;
  readySummary: string;
  dialogue: Array<{ speaker: AgentKind; name: string; text: string }>;
  highlights: StatHighlight[];
  recommendedActions: PendingFinanceAction[];
  recommendedEntities: PendingEntityAction[];
  recommendedTasks: PendingTaskAction[];
  recommendedSms: PendingSmsDraft[];
  recommendedBotText: string;
  presentation?: PresentationDeck | null;
}

async function buildChatHeaders(ctx: ChatAuthContext, extra?: Record<string, string>): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'Daftarim',
    ...(extra || {}),
  };
  if (ctx.workerToken) {
    headers.Authorization = `Bearer ${ctx.workerToken}`;
  } else {
    const user = auth.currentUser;
    if (user) {
      const token = await user.getIdToken();
      headers.Authorization = `Bearer ${token}`;
    }
  }
  return headers;
}

const wsQuery = (ctx: ChatAuthContext) =>
  ctx.workerToken ? '' : `?workspaceId=${encodeURIComponent(ctx.workspaceId)}`;

export async function fetchChatThreads(
  ctx: ChatAuthContext,
): Promise<{ threads: ChatThreadSummary[]; totalUnread: number }> {
  try {
    const headers = await buildChatHeaders(ctx);
    const res = await fetch(`/api/chat/threads${wsQuery(ctx)}`, {
      method: 'GET',
      credentials: 'include',
      headers,
    });
    if (!res.ok) return { threads: [], totalUnread: 0 };
    const data = (await res.json()) as { threads?: ChatThreadSummary[]; totalUnread?: number };
    return {
      threads: Array.isArray(data.threads) ? data.threads : [],
      totalUnread: typeof data.totalUnread === 'number' ? data.totalUnread : 0,
    };
  } catch {
    return { threads: [], totalUnread: 0 };
  }
}

export async function fetchChatMessages(
  ctx: ChatAuthContext,
  workerRecordId: string,
): Promise<ChatMessageRow[]> {
  const headers = await buildChatHeaders(ctx);
  const res = await fetch(
    `/api/chat/messages/${encodeURIComponent(workerRecordId)}${wsQuery(ctx)}`,
    {
      method: 'GET',
      credentials: 'include',
      headers,
    },
  );
  if (!res.ok) return [];
  const data = (await res.json()) as { messages?: ChatMessageRow[] };
  return Array.isArray(data.messages) ? data.messages : [];
}

export async function sendChatMessage(
  ctx: ChatAuthContext,
  workerRecordId: string,
  payload: {
    msgType: ChatMsgType;
    text: string;
    durationSec?: number;
    replyToId?: string;
    replyPreview?: string;
    attachment?: {
      mimeType: string;
      fileName: string;
      dataBase64: string;
    };
  },
): Promise<ChatMessageRow> {
  const headers = await buildChatHeaders(ctx, { 'Content-Type': 'application/json' });
  const res = await fetch(
    `/api/chat/messages/${encodeURIComponent(workerRecordId)}${wsQuery(ctx)}`,
    {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ ...payload, workspaceId: ctx.workspaceId }),
    },
  );
  const data = (await res.json().catch(() => ({}))) as { message?: ChatMessageRow; error?: string };
  if (!res.ok || !data.message) {
    throw new Error(data.error || 'Xabar yuborilmadi');
  }
  return data.message;
}

export async function deleteChatMessageApi(
  ctx: ChatAuthContext,
  messageId: string,
): Promise<void> {
  const headers = await buildChatHeaders(ctx);
  const res = await fetch(
    `/api/chat/messages/${encodeURIComponent(messageId)}${wsQuery(ctx)}`,
    {
      method: 'DELETE',
      credentials: 'include',
      headers,
    },
  );
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Xabar o‘chirilmadi');
  }
}

export async function markChatReadApi(
  ctx: ChatAuthContext,
  workerRecordId: string,
): Promise<void> {
  try {
    const headers = await buildChatHeaders(ctx, { 'Content-Type': 'application/json' });
    await fetch(
      `/api/chat/read/${encodeURIComponent(workerRecordId)}${wsQuery(ctx)}`,
      {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ workspaceId: ctx.workspaceId }),
      },
    );
  } catch {
    // ignore
  }
}

const attachmentBlobCache = new Map<string, string>();

export async function fetchChatAttachmentObjectUrl(
  ctx: ChatAuthContext,
  attachmentId: string,
): Promise<string | null> {
  const key = `${ctx.workspaceId}:${attachmentId}`;
  const cached = attachmentBlobCache.get(key);
  if (cached) return cached;
  try {
    const headers = await buildChatHeaders(ctx);
    const res = await fetch(
      `/api/chat/attachment/${encodeURIComponent(attachmentId)}${wsQuery(ctx)}`,
      {
        method: 'GET',
        credentials: 'include',
        headers,
      },
    );
    if (!res.ok) return null;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    attachmentBlobCache.set(key, url);
    return url;
  } catch {
    return null;
  }
}

export interface RoundtableTurn {
  speaker: RoundtableSpeaker;
  name: string;
  text: string;
  replyingTo?: string;
}

export interface RoundtableResult {
  transcript: string;
  turns: RoundtableTurn[];
  pendingActions: PendingFinanceAction[];
  pendingEntities: PendingEntityAction[];
  pendingDebtActions?: PendingDebtAction[];
  highlights: StatHighlight[];
  pendingTasks: PendingTaskAction[];
  presentation: PresentationDeck | null;
}

export async function fetchAgentStatusApi(): Promise<{
  geminiConfigured: boolean;
  liveSocket: boolean;
  serverReachable: boolean;
}> {
  try {
    const res = await fetch('/api/agents/status', {
      method: 'GET',
      headers: { 'X-Requested-With': 'Daftarim' },
    });
    const isJson = (res.headers.get('content-type') || '').includes('application/json');
    if (!res.ok || !isJson) {
      return { geminiConfigured: false, liveSocket: false, serverReachable: false };
    }
    const data = (await res.json()) as { geminiConfigured?: boolean; liveSocket?: boolean };
    return {
      geminiConfigured: Boolean(data.geminiConfigured),
      liveSocket: data.liveSocket !== false,
      serverReachable: true,
    };
  } catch {
    return { geminiConfigured: false, liveSocket: false, serverReachable: false };
  }
}

export async function callLiveRoundtableApi(payload: {
  workspaceId: string;
  message: string;
  audioBase64?: string;
  audioMime?: string;
  continueDiscussion?: boolean;
  history: Array<{ speaker: string; text: string }>;
  contextSnapshot: Record<string, unknown>;
}): Promise<RoundtableResult> {
  const user = auth.currentUser;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'Daftarim',
  };
  if (user) {
    headers.Authorization = `Bearer ${await user.getIdToken()}`;
  }
  const res = await fetch('/api/agents/live-roundtable', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<RoundtableResult> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Jonli agentlar javob bera olmadi');
  }
  return {
    transcript: data.transcript || '',
    turns: Array.isArray(data.turns) ? data.turns : [],
    pendingActions: Array.isArray(data.pendingActions) ? data.pendingActions : [],
    pendingEntities: Array.isArray(data.pendingEntities) ? data.pendingEntities : [],
    pendingDebtActions: Array.isArray(data.pendingDebtActions) ? data.pendingDebtActions : [],
    highlights: Array.isArray(data.highlights) ? data.highlights : [],
    pendingTasks: Array.isArray(data.pendingTasks) ? data.pendingTasks : [],
    presentation: data.presentation || null,
  };
}

export async function fetchTeamBriefingApi(payload: {
  workspaceId: string;
  contextSnapshot: Record<string, unknown>;
}): Promise<TeamBriefingResult> {
  const user = auth.currentUser;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'Daftarim',
  };
  if (user) {
    headers.Authorization = `Bearer ${await user.getIdToken()}`;
  }
  const res = await fetch('/api/agents/briefing', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<TeamBriefingResult> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Ichki majlis yuklanmadi');
  }
  return {
    generatedAt: typeof data.generatedAt === 'number' ? data.generatedAt : Date.now(),
    headline: data.headline || 'Jamoa tayyorlagan hisobot',
    readySummary: data.readySummary || '',
    dialogue: Array.isArray(data.dialogue) ? data.dialogue : [],
    highlights: Array.isArray(data.highlights) ? data.highlights : [],
    recommendedActions: Array.isArray(data.recommendedActions) ? data.recommendedActions : [],
    recommendedEntities: Array.isArray(data.recommendedEntities) ? data.recommendedEntities : [],
    recommendedTasks: Array.isArray(data.recommendedTasks) ? data.recommendedTasks : [],
    recommendedSms: Array.isArray(data.recommendedSms) ? data.recommendedSms : [],
    recommendedBotText: data.recommendedBotText || '',
  };
}

export async function synthesizeRoundtableTtsApi(
  turns: Array<{ speaker: AgentKind; text: string }>,
): Promise<{ audioBase64: string; mimeType: string }> {
  const user = auth.currentUser;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'Daftarim',
  };
  if (user) {
    headers.Authorization = `Bearer ${await user.getIdToken()}`;
  }
  const res = await fetch('/api/agents/tts', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({ turns }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    audioBase64?: string;
    mimeType?: string;
    error?: string;
  };
  if (!res.ok || !data.audioBase64) {
    throw new Error(data.error || 'Ovoz yaratib bo‘lmadi');
  }
  return {
    audioBase64: data.audioBase64,
    mimeType: data.mimeType || 'audio/wav',
  };
}

export async function callAgentApi(payload: {
  workspaceId: string;
  agent: AgentKind;
  message: string;
  audioBase64?: string;
  audioMime?: string;
  mediaBase64?: string;
  mediaMime?: string;
  mediaName?: string;
  mediaType?: 'image' | 'video' | 'document';
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  contextSnapshot: Record<string, unknown>;
  gmailContext?: GmailContextItem[];
  codeFilePath?: string;
}): Promise<AgentRunResult> {
  const user = auth.currentUser;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'Daftarim',
  };
  if (user) {
    headers.Authorization = `Bearer ${await user.getIdToken()}`;
  }
  const res = await fetch('/api/agents/chat', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<AgentRunResult> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Agent javob bera olmadi');
  }
  return {
    reply: data.reply || '',
    transcript: data.transcript || '',
    pendingActions: Array.isArray(data.pendingActions) ? data.pendingActions : [],
    pendingDebtActions: Array.isArray(data.pendingDebtActions) ? data.pendingDebtActions : [],
    pendingEntities: Array.isArray(data.pendingEntities) ? data.pendingEntities : [],
    highlights: Array.isArray(data.highlights) ? data.highlights : [],
    pendingTasks: Array.isArray(data.pendingTasks) ? data.pendingTasks : [],
    presentation: data.presentation || null,
    emailDrafts: Array.isArray(data.emailDrafts) ? data.emailDrafts : [],
    emailQuery: typeof data.emailQuery === 'string' && data.emailQuery.trim() ? data.emailQuery.trim() : undefined,
    smsDrafts: Array.isArray(data.smsDrafts) ? data.smsDrafts : [],
    telegramDrafts: Array.isArray(data.telegramDrafts) ? data.telegramDrafts : [],
    telegramBotMessages: Array.isArray(data.telegramBotMessages) ? data.telegramBotMessages : [],
    codeChanges: Array.isArray(data.codeChanges) ? data.codeChanges : [],
    aiStudioPrompt: typeof data.aiStudioPrompt === 'string' && data.aiStudioPrompt.trim() ? data.aiStudioPrompt.trim() : undefined,
    uiCommand:
      data.uiCommand &&
      ['open_quick_sale', 'open_new_order', 'open_scanner', 'open_assets', 'open_chat'].includes(
        data.uiCommand,
      )
        ? data.uiCommand
        : undefined,
  };
}

export async function fetchTelegramStatusApi(): Promise<{
  configured: boolean;
  botUsername: string;
  chatId: string;
}> {
  const user = auth.currentUser;
  if (!user) return { configured: false, botUsername: '', chatId: '' };
  try {
    const res = await fetch('/api/telegram/status', {
      headers: { Authorization: `Bearer ${await user.getIdToken()}` },
    });
    if (!res.ok) return { configured: false, botUsername: '', chatId: '' };
    return (await res.json()) as { configured: boolean; botUsername: string; chatId: string };
  } catch {
    return { configured: false, botUsername: '', chatId: '' };
  }
}

export async function detectTelegramChatApi(): Promise<{
  chatId: string;
  username: string;
  firstName: string;
}> {
  const user = auth.currentUser;
  if (!user) throw new Error('Avval tizimga kiring.');
  const res = await fetch('/api/telegram/detect-chat', {
    method: 'POST',
    headers: { Authorization: `Bearer ${await user.getIdToken()}` },
  });
  const data = (await res.json().catch(() => ({}))) as {
    chatId?: string;
    username?: string;
    firstName?: string;
    error?: string;
  };
  if (!res.ok || !data.chatId) {
    throw new Error(data.error || 'Telegram chat topilmadi.');
  }
  return {
    chatId: data.chatId,
    username: data.username || '',
    firstName: data.firstName || '',
  };
}

export async function sendTelegramBotApi(
  text: string,
  chatId?: string,
): Promise<{ ok: boolean; chatId: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Avval tizimga kiring.');
  const res = await fetch('/api/telegram/send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${await user.getIdToken()}`,
    },
    body: JSON.stringify({ text, chatId }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    chatId?: string;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Telegram xabar yuborilmadi.');
  }
  return { ok: true, chatId: data.chatId || '' };
}

export async function fetchCodeFilesApi(workspaceId: string): Promise<string[]> {
  const user = auth.currentUser;
  if (!user) return [];
  try {
    const res = await fetch(
      `/api/boss/code-files?workspaceId=${encodeURIComponent(workspaceId)}`,
      { headers: { Authorization: `Bearer ${await user.getIdToken()}` } },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { files?: string[] };
    return Array.isArray(data.files) ? data.files : [];
  } catch {
    return [];
  }
}

const mediaBlobCache = new Map<string, string>();

export async function uploadMediaApi(
  ctx: ChatAuthContext,
  payload: { dataBase64: string; mimeType: string; fileName: string },
): Promise<{ id: string; mimeType: string; fileName: string; size: number }> {
  const headers = await buildChatHeaders(ctx, { 'Content-Type': 'application/json' });
  const res = await fetch(`/api/media/upload${wsQuery(ctx)}`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({ ...payload, workspaceId: ctx.workspaceId }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    mimeType?: string;
    fileName?: string;
    size?: number;
    error?: string;
  };
  if (!res.ok || !data.id) {
    throw new Error(data.error || 'Rasmni saqlashda xatolik yuz berdi');
  }
  return {
    id: data.id,
    mimeType: data.mimeType || payload.mimeType,
    fileName: data.fileName || payload.fileName,
    size: data.size || 0,
  };
}

export async function fetchMediaObjectUrl(
  ctx: ChatAuthContext,
  mediaId: string,
): Promise<string | null> {
  if (!mediaId) return null;
  const key = `${ctx.workspaceId}:${mediaId}`;
  const cached = mediaBlobCache.get(key);
  if (cached) return cached;
  try {
    const headers = await buildChatHeaders(ctx);
    const res = await fetch(
      `/api/media/${encodeURIComponent(mediaId)}${wsQuery(ctx)}`,
      {
        method: 'GET',
        credentials: 'include',
        headers,
      },
    );
    if (!res.ok) return null;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    mediaBlobCache.set(key, url);
    return url;
  } catch {
    return null;
  }
}

export async function classifyItemWithCameraApi(payload: {
  workspaceId: string;
  imageBase64: string;
  imageMime: string;
  hintText?: string;
}): Promise<ItemClassificationResult> {
  const user = auth.currentUser;
  if (!user) throw new Error('Avval rahbar sifatida tizimga kiring.');
  const res = await fetch('/api/agents/classify-item', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Daftarim',
      Authorization: `Bearer ${await user.getIdToken()}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<ItemClassificationResult> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Buyumni aniqlab bo‘lmadi.');
  }
  return {
    itemType:
      data.itemType === 'asset' || data.itemType === 'aksessuar' ? data.itemType : 'yuk',
    name: String(data.name || '').trim(),
    estimatedValue: Math.max(0, Number(data.estimatedValue) || 0),
    currency: data.currency === 'USD' ? 'USD' : 'UZS',
    locationHint: String(data.locationHint || '').trim(),
    confidence: Math.max(0, Math.min(1, Number(data.confidence) || 0.5)),
    needsBossConfirm: data.needsBossConfirm !== false,
    reason: String(data.reason || '').trim(),
  };
}

