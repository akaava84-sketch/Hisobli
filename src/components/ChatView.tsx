import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCheck,
  Download,
  FileText,
  Film,
  ListTodo,
  Mic,
  Package,
  Paperclip,
  Play,
  Reply,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { akCalc, avatarHue, getAks, getAssets, getProds } from '../lib/daftarEngine';
import {
  deleteChatMessageApi,
  fetchChatAttachmentObjectUrl,
  fetchChatMessages,
  fetchChatThreads,
  markChatReadApi,
  sendChatMessage,
  type ChatAuthContext,
  type ChatMessageRow,
  type ChatMsgType,
  type ChatThreadSummary,
} from '../lib/chatClient';
import type { DaftarRecord } from '../lib/types';

interface ChatViewProps {
  workspaceId: string;
  businessName: string;
  isOwner: boolean;
  workerToken?: string | null;
  workers: DaftarRecord[];
  records?: DaftarRecord[];
  initialWorkerId?: string | null;
  onCreateTaskFromChat?: (workerId: string, workerName: string, text: string) => Promise<void>;
  onBack: () => void;
  onUnreadChange?: (count: number) => void;
  onNotify: (msg: string) => void;
}

const MAX_CLIENT_BYTES = 8 * 1024 * 1024;

function formatTime(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (sameDay) return `${hh}:${mm}`;
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mo} ${hh}:${mm}`;
}

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatSec(sec: number | null | undefined): string {
  const s = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Faylni o‘qib bo‘lmadi'));
    reader.readAsDataURL(blob);
  });
}

function AttachmentMedia({
  ctx,
  msg,
  onOpenImage,
  onConvertVoice,
  onConvertImage,
  convertingVoiceId,
}: {
  ctx: ChatAuthContext;
  msg: ChatMessageRow;
  onOpenImage: (url: string, name: string) => void;
  onConvertVoice?: (msg: ChatMessageRow, audioUrl: string) => void;
  onConvertImage?: (msg: ChatMessageRow, imageUrl: string) => void;
  convertingVoiceId?: string | null;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [vnPlaying, setVnPlaying] = useState(false);
  const vnVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!msg.attachmentId) return;
    let active = true;
    void fetchChatAttachmentObjectUrl(ctx, msg.attachmentId).then((res) => {
      if (!active) return;
      if (res) setUrl(res);
      else setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [ctx.workspaceId, ctx.workerToken, msg.attachmentId]);

  if (!msg.attachmentId) return null;
  if (failed) {
    return (
      <div className="text-[11.5px] opacity-75 italic py-1">
        Faylni yuklab bo‘lmadi
      </div>
    );
  }
  if (!url) {
    return (
      <div className="text-[11.5px] opacity-70 py-2 px-3 rounded-lg bg-black/15">
        Yuklanmoqda...
      </div>
    );
  }

  if (msg.msgType === 'image') {
    const converting = convertingVoiceId === msg.id;
    return (
      <div className="flex flex-col gap-1 max-w-[240px]">
        <button
          type="button"
          className="bare block overflow-hidden rounded-xl cursor-pointer"
          onClick={() => onOpenImage(url, msg.attachmentName || 'rasm')}
        >
          <img
            src={url}
            alt={msg.attachmentName || 'rasm'}
            className="w-full max-h-[260px] object-cover block"
          />
        </button>
        {onConvertImage && (
          <div className="flex justify-end">
            <button
              type="button"
              disabled={converting}
              onClick={() => onConvertImage(msg, url)}
              className="bare text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-inherit flex items-center gap-1"
              title="Rasm kadrini dumaloq video-xabarga aylantirib yuborish"
            >
              <Video className="w-3 h-3" />
              {converting ? 'Aylanmoqda...' : '⭕ Video-xabarga'}
            </button>
          </div>
        )}
      </div>
    );
  }

  if (msg.msgType === 'video_note') {
    const togglePlay = () => {
      const v = vnVideoRef.current;
      if (!v) return;
      if (v.paused) {
        void v.play().then(() => setVnPlaying(true)).catch(() => undefined);
      } else {
        v.pause();
        setVnPlaying(false);
      }
    };
    return (
      <button
        type="button"
        onClick={togglePlay}
        className="bare relative w-52 h-52 rounded-full overflow-hidden ring-2 ring-[#a78bfa]/80 shadow-lg bg-black block cursor-pointer"
        aria-label="Video-xabar"
      >
        <video
          ref={vnVideoRef}
          src={url}
          playsInline
          preload="metadata"
          onEnded={() => setVnPlaying(false)}
          onPause={() => setVnPlaying(false)}
          onPlay={() => setVnPlaying(true)}
          className="w-full h-full object-cover"
        />
        {!vnPlaying && (
          <span className="absolute inset-0 flex items-center justify-center bg-black/25">
            <span className="w-12 h-12 rounded-full bg-white/85 text-[#1e1b4b] flex items-center justify-center shadow">
              <Play className="w-5 h-5 fill-current ml-0.5" />
            </span>
          </span>
        )}
        <span className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-black/60 text-white text-[10px] font-mono">
          ⭕ {msg.durationSec ? formatSec(msg.durationSec) : 'Video'}
        </span>
      </button>
    );
  }

  if (msg.msgType === 'video') {
    return (
      <video
        src={url}
        controls
        playsInline
        preload="metadata"
        className="w-full max-w-[260px] max-h-[260px] rounded-xl bg-black block"
      />
    );
  }

  if (msg.msgType === 'voice') {
    const converting = convertingVoiceId === msg.id;
    return (
      <div className="flex flex-col gap-1 min-w-[215px] max-w-[265px]">
        <audio src={url} controls preload="metadata" className="w-full h-9" />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] opacity-75">
            🎤 Ovoz {msg.durationSec ? `· ${formatSec(msg.durationSec)}` : ''}
          </span>
          {onConvertVoice && (
            <button
              type="button"
              disabled={converting}
              onClick={() => onConvertVoice(msg, url)}
              className="bare text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-inherit flex items-center gap-1"
              title="Dumaloq video-xabarga aylantirib yuborish"
            >
              <Sparkles className="w-2.5 h-2.5" />
              {converting ? 'Aylanmoqda...' : 'Video-xabarga'}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <a
      href={url}
      download={msg.attachmentName || 'file'}
      className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-black/20 hover:bg-black/30 transition no-underline text-inherit max-w-[250px]"
    >
      <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
        <FileText className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-semibold truncate">{msg.attachmentName || 'Fayl'}</div>
        <div className="text-[10.5px] opacity-75">{formatBytes(msg.attachmentSize)}</div>
      </div>
      <Download className="w-4 h-4 shrink-0 opacity-80" />
    </a>
  );
}

export function ChatView({
  workspaceId,
  businessName,
  isOwner,
  workerToken,
  workers,
  records = [],
  initialWorkerId,
  onCreateTaskFromChat,
  onBack,
  onUnreadChange,
  onNotify,
}: ChatViewProps) {
  const ctx = useMemo<ChatAuthContext>(
    () => ({ workspaceId, workerToken: isOwner ? null : workerToken }),
    [workspaceId, workerToken, isOwner],
  );

  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(
    isOwner ? initialWorkerId || null : initialWorkerId || null,
  );
  const [threads, setThreads] = useState<ChatThreadSummary[]>([]);
  const [search, setSearch] = useState('');
  const [messages, setMessages] = useState<ChatMessageRow[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessageRow | null>(null);
  const [lightbox, setLightbox] = useState<{ url: string; name: string } | null>(null);
  const [confirmDelId, setConfirmDelId] = useState<string | null>(null);
  const [itemPickerOpen, setItemPickerOpen] = useState(false);
  const [itemSearch, setItemSearch] = useState('');
  const [syncItemToJavohir, setSyncItemToJavohir] = useState(true);
  const [convertingVoiceId, setConvertingVoiceId] = useState<string | null>(null);
  const [taskBusyId, setTaskBusyId] = useState<string | null>(null);

  // Voice recording state (supports both hold-to-record and tap toggle)
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<BlobPart[]>([]);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recCancelRef = useRef(false);
  const recStartRef = useRef(0);
  const holdStartedAtRef = useRef(0);
  const holdSuppressClickRef = useRef(false);

  // Video-note camera recording state
  const [vnRecording, setVnRecording] = useState(false);
  const [vnSeconds, setVnSeconds] = useState(0);
  const vnPreviewRef = useRef<HTMLVideoElement | null>(null);
  const vnStreamRef = useRef<MediaStream | null>(null);
  const vnRecRef = useRef<MediaRecorder | null>(null);
  const vnChunksRef = useRef<BlobPart[]>([]);
  const vnTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const vnCancelRef = useRef(false);
  const vnStartRef = useRef(0);

  const imgInputRef = useRef<HTMLInputElement>(null);
  const vidInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const shareableItems = useMemo(() => {
    const prods = getProds(records).map((p, idx) => ({
      id: `p_${p.code || p.n}_${idx}`,
      typeLabel: 'Yuk',
      name: p.n || 'Tovar',
      code: p.code || '',
      qty: p.q || 0,
      price: p.s || p.c || 0,
      cur: p.cur || 'UZS',
      location: p.location || '',
    }));
    const assets = getAssets(records).map((a) => ({
      id: `as_${a.id}`,
      typeLabel: 'Asset',
      name: a.n || 'Asset',
      code: a.code || '',
      qty: a.q || 1,
      price: a.val || 0,
      cur: a.u || 'UZS',
      location: a.location || '',
    }));
    const aks = getAks(records).map((a) => {
      const calc = akCalc(a);
      return {
        id: `ak_${a.id}`,
        typeLabel: 'Aksessuar',
        name: a.n || 'Aksessuar',
        code: a.code || '',
        qty: calc.q || 0,
        price: calc.p || 0,
        cur: 'UZS',
        location: a.location || '',
      };
    });
    const q = itemSearch.trim().toLowerCase();
    return [...assets, ...prods, ...aks]
      .filter((it) => !q || it.name.toLowerCase().includes(q) || it.code.toLowerCase().includes(q) || it.location.toLowerCase().includes(q))
      .slice(0, 40);
  }, [records, itemSearch]);

  const loadThreads = useCallback(async () => {
    const res = await fetchChatThreads(ctx);
    setThreads(res.threads);
    onUnreadChange?.(res.totalUnread);
  }, [ctx, onUnreadChange]);

  useEffect(() => {
    void loadThreads();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void loadThreads();
    }, 6000);
    return () => clearInterval(t);
  }, [loadThreads]);

  const loadMessages = useCallback(
    async (wid: string, silent = false) => {
      if (!silent) setLoadingMsgs(true);
      try {
        const list = await fetchChatMessages(ctx, wid);
        setMessages(list);
        await markChatReadApi(ctx, wid);
        void loadThreads();
      } finally {
        if (!silent) setLoadingMsgs(false);
      }
    },
    [ctx, loadThreads],
  );

  useEffect(() => {
    if (!selectedWorkerId) return;
    void loadMessages(selectedWorkerId);
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadMessages(selectedWorkerId, true);
      }
    }, 4000);
    return () => clearInterval(t);
  }, [selectedWorkerId, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedWorkerId]);

  // Clean up recorders on unmount
  useEffect(() => {
    return () => {
      if (recTimerRef.current) clearInterval(recTimerRef.current);
      if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
        recCancelRef.current = true;
        mediaRecRef.current.stop();
      }
      if (vnTimerRef.current) clearInterval(vnTimerRef.current);
      if (vnRecRef.current && vnRecRef.current.state !== 'inactive') {
        vnCancelRef.current = true;
        vnRecRef.current.stop();
      }
      vnStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  const mergedThreads = useMemo(() => {
    const byId = new Map<string, ChatThreadSummary>();
    for (const w of workers) {
      byId.set(w.id, {
        workerRecordId: w.id,
        workerName: w.n || 'Xodim',
        lastMessageText: '',
        lastMessageType: null,
        lastMessageSenderRole: null,
        lastMessageAt: null,
        unreadCount: 0,
        totalCount: 0,
      });
    }
    for (const t of threads) {
      byId.set(t.workerRecordId, {
        ...t,
        workerName: byId.get(t.workerRecordId)?.workerName || t.workerName || 'Xodim',
      });
    }
    const q = search.trim().toLowerCase();
    return Array.from(byId.values())
      .filter((t) => !q || t.workerName.toLowerCase().includes(q))
      .sort((a, b) => {
        if (a.unreadCount > 0 && b.unreadCount === 0) return -1;
        if (b.unreadCount > 0 && a.unreadCount === 0) return 1;
        if (a.lastMessageAt && b.lastMessageAt) return b.lastMessageAt.localeCompare(a.lastMessageAt);
        if (a.lastMessageAt) return -1;
        if (b.lastMessageAt) return 1;
        return a.workerName.localeCompare(b.workerName);
      });
  }, [workers, threads, search]);

  const activeWorkerName = useMemo(() => {
    if (!selectedWorkerId) return '';
    return (
      workers.find((w) => w.id === selectedWorkerId)?.n ||
      threads.find((t) => t.workerRecordId === selectedWorkerId)?.workerName ||
      'Xodim'
    );
  }, [selectedWorkerId, workers, threads]);

  const handleSendText = async () => {
    const clean = draft.trim();
    if (!clean || !selectedWorkerId || sending) return;
    setSending(true);
    try {
      const msg = await sendChatMessage(ctx, selectedWorkerId, {
        msgType: 'text',
        text: clean,
        replyToId: replyTo?.id,
        replyPreview: replyTo
          ? replyTo.text || (replyTo.msgType === 'voice' ? '🎤 Ovozli xabar' : replyTo.attachmentName || replyTo.msgType)
          : undefined,
      });
      setMessages((prev) => [...prev, msg]);
      setDraft('');
      setReplyTo(null);
      void loadThreads();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Xabar yuborilmadi');
    } finally {
      setSending(false);
    }
  };

  const handlePickFile = async (e: ChangeEvent<HTMLInputElement>, msgType: ChatMsgType) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setAttachOpen(false);
    if (!file || !selectedWorkerId) return;
    if (file.size > MAX_CLIENT_BYTES) {
      onNotify('Fayl hajmi 8 MB dan oshmasligi kerak.');
      return;
    }
    setSending(true);
    try {
      const base64 = await blobToBase64(file);
      const mime = file.type || (msgType === 'image' ? 'image/jpeg' : msgType === 'video' ? 'video/mp4' : 'application/octet-stream');
      const msg = await sendChatMessage(ctx, selectedWorkerId, {
        msgType,
        text: draft.trim(),
        replyToId: replyTo?.id,
        replyPreview: replyTo?.text || replyTo?.attachmentName || undefined,
        attachment: {
          mimeType: mime,
          fileName: file.name || 'file',
          dataBase64: base64,
        },
      });
      setMessages((prev) => [...prev, msg]);
      setDraft('');
      setReplyTo(null);
      void loadThreads();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Fayl yuborilmadi');
    } finally {
      setSending(false);
    }
  };

  const startVoiceRecording = async () => {
    if (recording || !selectedWorkerId) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onNotify('Bu qurilmada ovoz yozish qo‘llab-quvvatlanmaydi.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenMime = candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
      const rec = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
      recChunksRef.current = [];
      recCancelRef.current = false;
      recStartRef.current = Date.now();
      setRecSeconds(0);
      setRecording(true);

      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (recTimerRef.current) clearInterval(recTimerRef.current);
        setRecording(false);
        const dur = Math.max(1, Math.round((Date.now() - recStartRef.current) / 1000));
        if (recCancelRef.current || recChunksRef.current.length === 0) {
          recChunksRef.current = [];
          return;
        }
        const rawMime = (rec.mimeType || chosenMime || 'audio/webm').split(';')[0];
        const blob = new Blob(recChunksRef.current, { type: rawMime });
        if (blob.size > MAX_CLIENT_BYTES) {
          onNotify('Ovozli xabar juda katta (maks 8 MB).');
          return;
        }
        setSending(true);
        try {
          const base64 = await blobToBase64(blob);
          const ext = rawMime.includes('mp4') ? 'm4a' : rawMime.includes('ogg') ? 'ogg' : 'webm';
          const msg = await sendChatMessage(ctx, selectedWorkerId, {
            msgType: 'voice',
            text: '',
            durationSec: dur,
            replyToId: replyTo?.id,
            replyPreview: replyTo?.text || replyTo?.attachmentName || undefined,
            attachment: {
              mimeType: rawMime,
              fileName: `voice_${Date.now()}.${ext}`,
              dataBase64: base64,
            },
          });
          setMessages((prev) => [...prev, msg]);
          setReplyTo(null);
          void loadThreads();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Ovozli xabar yuborilmadi');
        } finally {
          setSending(false);
        }
      };

      mediaRecRef.current = rec;
      rec.start();
      recTimerRef.current = setInterval(() => {
        setRecSeconds(Math.floor((Date.now() - recStartRef.current) / 1000));
      }, 250);
    } catch {
      onNotify('Mikrofonga ruxsat berilmadi.');
    }
  };

  const stopVoiceRecording = (cancel: boolean) => {
    recCancelRef.current = cancel;
    if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
      mediaRecRef.current.stop();
    }
  };

  const startVideoNoteRecording = async () => {
    if (vnRecording || recording || !selectedWorkerId) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onNotify('Bu qurilmada video-xabar qo‘llab-quvvatlanmaydi.');
      return;
    }
    setAttachOpen(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } },
        audio: true,
      });
      vnStreamRef.current = stream;
      const candidates = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
      const chosenMime = candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
      const rec = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
      vnChunksRef.current = [];
      vnCancelRef.current = false;
      vnStartRef.current = Date.now();
      setVnSeconds(0);
      setVnRecording(true);

      setTimeout(() => {
        if (vnPreviewRef.current) {
          vnPreviewRef.current.srcObject = stream;
          void vnPreviewRef.current.play().catch(() => undefined);
        }
      }, 40);

      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) vnChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        vnStreamRef.current = null;
        if (vnTimerRef.current) clearInterval(vnTimerRef.current);
        setVnRecording(false);
        const dur = Math.max(1, Math.round((Date.now() - vnStartRef.current) / 1000));
        if (vnCancelRef.current || vnChunksRef.current.length === 0) {
          vnChunksRef.current = [];
          return;
        }
        const rawMime = (rec.mimeType || chosenMime || 'video/webm').split(';')[0];
        const blob = new Blob(vnChunksRef.current, { type: rawMime });
        if (blob.size > MAX_CLIENT_BYTES) {
          onNotify('Video-xabar juda katta (maks 8 MB).');
          return;
        }
        setSending(true);
        try {
          const base64 = await blobToBase64(blob);
          const ext = rawMime.includes('mp4') ? 'mp4' : 'webm';
          const msg = await sendChatMessage(ctx, selectedWorkerId, {
            msgType: 'video_note',
            text: '',
            durationSec: dur,
            replyToId: replyTo?.id,
            replyPreview: replyTo?.text || replyTo?.attachmentName || undefined,
            attachment: {
              mimeType: rawMime,
              fileName: `vnote_${Date.now()}.${ext}`,
              dataBase64: base64,
            },
          });
          setMessages((prev) => [...prev, msg]);
          setReplyTo(null);
          void loadThreads();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Video-xabar yuborilmadi');
        } finally {
          setSending(false);
        }
      };

      vnRecRef.current = rec;
      rec.start();
      vnTimerRef.current = setInterval(() => {
        const s = Math.floor((Date.now() - vnStartRef.current) / 1000);
        setVnSeconds(s);
        if (s >= 60) {
          vnCancelRef.current = false;
          if (vnRecRef.current && vnRecRef.current.state !== 'inactive') vnRecRef.current.stop();
        }
      }, 250);
    } catch {
      onNotify('Kamera yoki mikrofonga ruxsat berilmadi.');
    }
  };

  const stopVideoNoteRecording = (cancel: boolean) => {
    vnCancelRef.current = cancel;
    if (vnRecRef.current && vnRecRef.current.state !== 'inactive') {
      vnRecRef.current.stop();
    }
  };

  const handleConvertVoiceToVideoNote = async (msg: ChatMessageRow, audioUrl: string) => {
    if (!selectedWorkerId || convertingVoiceId || sending) return;
    if (typeof MediaRecorder === 'undefined') {
      onNotify('Brauzer video-xabar yaratishni qo‘llab-quvvatlamaydi.');
      return;
    }
    setConvertingVoiceId(msg.id);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 360;
      canvas.height = 360;
      const c2d = canvas.getContext('2d');
      if (!c2d || typeof canvas.captureStream !== 'function') {
        throw new Error('Canvas oqimi mavjud emas.');
      }
      const audioEl = new Audio();
      audioEl.src = audioUrl;
      audioEl.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        audioEl.onloadedmetadata = () => resolve();
        audioEl.onerror = () => reject(new Error('Ovoz yuklanmadi'));
      });

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      const srcNode = audioCtx.createMediaElementSource(audioEl);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      const dest = audioCtx.createMediaStreamDestination();
      srcNode.connect(analyser);
      analyser.connect(dest);

      const stream = new MediaStream([
        ...canvas.captureStream(24).getVideoTracks(),
        ...dest.stream.getAudioTracks(),
      ]);
      const candidates = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
      const mime = candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const freq = new Uint8Array(analyser.frequencyBinCount);
      let rafId = 0;
      const startTs = Date.now();
      const drawFrame = () => {
        analyser.getByteFrequencyData(freq);
        const avg = freq.reduce((a, b) => a + b, 0) / Math.max(1, freq.length);
        const pulse = avg / 255;
        const grad = c2d.createRadialGradient(180, 180, 30, 180, 180, 190);
        grad.addColorStop(0, '#6a35e8');
        grad.addColorStop(1, '#1e1b4b');
        c2d.fillStyle = grad;
        c2d.fillRect(0, 0, 360, 360);

        c2d.beginPath();
        c2d.arc(180, 180, 74 + pulse * 48, 0, Math.PI * 2);
        c2d.fillStyle = `rgba(167,139,250,${0.18 + pulse * 0.3})`;
        c2d.fill();

        c2d.beginPath();
        c2d.arc(180, 180, 68 + pulse * 14, 0, Math.PI * 2);
        c2d.strokeStyle = '#38bdf8';
        c2d.lineWidth = 4;
        c2d.stroke();

        c2d.fillStyle = '#fff';
        c2d.font = 'bold 46px sans-serif';
        c2d.textAlign = 'center';
        c2d.textBaseline = 'middle';
        c2d.fillText('🎤', 180, 165);

        const elapsed = Math.floor((Date.now() - startTs) / 1000);
        c2d.font = 'bold 20px monospace';
        c2d.fillStyle = '#e2e8f0';
        c2d.fillText(formatSec(elapsed), 180, 224);

        rafId = requestAnimationFrame(drawFrame);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        rec.onstop = () => {
          cancelAnimationFrame(rafId);
          void audioCtx.close().catch(() => undefined);
          const rawMime = (rec.mimeType || mime || 'video/webm').split(';')[0];
          resolve(new Blob(chunks, { type: rawMime }));
        };
      });

      rec.start();
      drawFrame();
      await audioEl.play();
      await new Promise<void>((resolve) => {
        const cap = setTimeout(() => {
          audioEl.pause();
          resolve();
        }, 30000);
        audioEl.onended = () => {
          clearTimeout(cap);
          resolve();
        };
      });
      rec.stop();
      const blob = await donePromise;
      if (blob.size > MAX_CLIENT_BYTES) throw new Error('Video hajmi 8 MB dan oshdi.');
      const base64 = await blobToBase64(blob);
      const rawMime = (blob.type || 'video/webm').split(';')[0];
      const sent = await sendChatMessage(ctx, selectedWorkerId, {
        msgType: 'video_note',
        text: '',
        durationSec: msg.durationSec || Math.max(1, Math.round((Date.now() - startTs) / 1000)),
        replyToId: msg.id,
        replyPreview: '🎤 Ovozli xabardan video-xabar',
        attachment: {
          mimeType: rawMime,
          fileName: `voice_vnote_${Date.now()}.webm`,
          dataBase64: base64,
        },
      });
      setMessages((prev) => [...prev, sent]);
      void loadThreads();
      onNotify('Ovoz dumaloq video-xabarga aylantirilib yuborildi!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Video-xabarga aylantirib bo‘lmadi.');
    } finally {
      setConvertingVoiceId(null);
    }
  };

  const handleConvertImageToVideoNote = async (msg: ChatMessageRow, imgUrl: string) => {
    if (!selectedWorkerId || convertingVoiceId) return;
    if (typeof MediaRecorder === 'undefined') {
      onNotify('Bu brauzerda video-xabarga aylantirish qo‘llab-quvvatlanmaydi.');
      return;
    }
    setConvertingVoiceId(msg.id);
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Rasmni yuklab bo‘lmadi.'));
        img.src = imgUrl;
      });
      const size = 360;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const c = canvas.getContext('2d');
      if (!c) throw new Error('Canvas ochilmadi.');

      const stream = canvas.captureStream(24);
      const mimeCandidates = ['video/webm;codecs=vp8', 'video/webm'];
      const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
      const rec = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      const donePromise = new Promise<Blob>((resolve) => {
        rec.onstop = () =>
          resolve(new Blob(chunks, { type: (rec.mimeType || 'video/webm').split(';')[0] }));
      });
      rec.start();

      const durationMs = 3600;
      const startTs = Date.now();
      await new Promise<void>((resolve) => {
        const draw = () => {
          const elapsed = Date.now() - startTs;
          const p = Math.min(1, elapsed / durationMs);
          c.clearRect(0, 0, size, size);
          c.fillStyle = '#0f172a';
          c.fillRect(0, 0, size, size);
          c.save();
          c.beginPath();
          c.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
          c.closePath();
          c.clip();
          const zoom = 1.04 + 0.12 * Math.sin(p * Math.PI);
          const srcRatio = img.width / Math.max(1, img.height);
          const drawW = srcRatio >= 1 ? size * srcRatio * zoom : size * zoom;
          const drawH = srcRatio >= 1 ? size * zoom : (size / Math.max(0.01, srcRatio)) * zoom;
          c.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);
          c.restore();
          c.beginPath();
          c.arc(size / 2, size / 2, size / 2 - 3, 0, Math.PI * 2);
          c.strokeStyle = 'rgba(167, 139, 250, 0.9)';
          c.lineWidth = 4;
          c.stroke();
          if (elapsed < durationMs) {
            requestAnimationFrame(draw);
          } else {
            resolve();
          }
        };
        requestAnimationFrame(draw);
      });

      rec.stop();
      const blob = await donePromise;
      if (blob.size > MAX_CLIENT_BYTES) throw new Error('Video hajmi 8 MB dan oshdi.');
      const base64 = await blobToBase64(blob);
      const rawMime = (blob.type || 'video/webm').split(';')[0];
      const sent = await sendChatMessage(ctx, selectedWorkerId, {
        msgType: 'video_note',
        text: '',
        durationSec: 4,
        replyToId: msg.id,
        replyPreview: '🖼️ Rasmdan video-xabar',
        attachment: {
          mimeType: rawMime,
          fileName: `img_vnote_${Date.now()}.webm`,
          dataBase64: base64,
        },
      });
      setMessages((prev) => [...prev, sent]);
      void loadThreads();
      onNotify('Rasm kadr dumaloq video-xabarga aylantirilib yuborildi!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Rasmni video-xabarga aylantirib bo‘lmadi.');
    } finally {
      setConvertingVoiceId(null);
    }
  };

  const handleSendItemCard = async (item: {
    typeLabel: string;
    name: string;
    code: string;
    qty: number;
    price: number;
    cur: string;
    location: string;
  }) => {
    if (!selectedWorkerId || sending) return;
    setItemPickerOpen(false);
    setAttachOpen(false);
    const lines = [
      `📦 [${item.typeLabel}] ${item.name}`,
      item.code ? `Kod: ${item.code}` : '',
      `Soni: ${item.qty}`,
      item.price > 0 ? `Qiymat: ${item.price.toLocaleString('ru-RU')} ${item.cur}` : '',
      item.location ? `Joylashuv: ${item.location}` : '',
    ].filter(Boolean);
    const cardText = lines.join('\n');
    setSending(true);
    try {
      const msg = await sendChatMessage(ctx, selectedWorkerId, {
        msgType: 'text',
        text: cardText,
        replyToId: replyTo?.id,
        replyPreview: replyTo?.text || undefined,
      });
      setMessages((prev) => [...prev, msg]);
      setReplyTo(null);
      if (isOwner && syncItemToJavohir && onCreateTaskFromChat) {
        await onCreateTaskFromChat(selectedWorkerId, activeWorkerName, cardText);
      }
      void loadThreads();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Kartochka yuborilmadi');
    } finally {
      setSending(false);
    }
  };

  const handleCreateTask = async (m: ChatMessageRow) => {
    if (!onCreateTaskFromChat || !selectedWorkerId || taskBusyId) return;
    const text = (m.text || m.attachmentName || 'Chat vazifasi').trim();
    setTaskBusyId(m.id);
    try {
      await onCreateTaskFromChat(selectedWorkerId, activeWorkerName, text);
    } finally {
      setTaskBusyId(null);
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (confirmDelId !== msgId) {
      setConfirmDelId(msgId);
      setTimeout(() => setConfirmDelId((cur) => (cur === msgId ? null : cur)), 3500);
      return;
    }
    try {
      await deleteChatMessageApi(ctx, msgId);
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
      setConfirmDelId(null);
      void loadThreads();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'O‘chirib bo‘lmadi');
    }
  };

  // ---- OWNER: THREAD LIST VIEW ----
  if (isOwner && !selectedWorkerId) {
    return (
      <div className="space-y-2.5">
        <div className="top">
          <button type="button" onClick={onBack}>← Orqaga</button>
          <h1>Xodimlardan xabar</h1>
          <span className="w-[38px]" />
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[var(--mute)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Xodim qidirish..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ paddingLeft: 34, marginBottom: 0 }}
          />
        </div>

        {mergedThreads.length === 0 ? (
          <div className="card2 text-center py-8">
            <b className="block mb-1">Xodimlar topilmadi</b>
            <small>Avval Baza → Xodimlar bo‘limida xodim qo‘shing.</small>
          </div>
        ) : (
          <div className="space-y-1.5">
            {mergedThreads.map((t) => {
              const hue = avatarHue(t.workerName || 'X');
              return (
                <button
                  key={t.workerRecordId}
                  type="button"
                  className="item w-full text-left"
                  style={
                    t.unreadCount > 0
                      ? {
                          borderColor: 'rgba(106, 53, 232, 0.7)',
                          background: 'rgba(106, 53, 232, 0.08)',
                        }
                      : undefined
                  }
                  onClick={() => setSelectedWorkerId(t.workerRecordId)}
                >
                  <i style={{ background: `hsl(${hue} 55% 42%)` }}>
                    {(t.workerName || 'X')[0]?.toUpperCase()}
                  </i>
                  <span className="who min-w-0">
                    <b className="truncate">{t.workerName}</b>
                    <small className="truncate">
                      {t.lastMessageAt
                        ? `${t.lastMessageSenderRole === 'owner' ? 'Siz: ' : ''}${t.lastMessageText}`
                        : 'Hali xabar yo‘q — yozishni boshlang'}
                    </small>
                  </span>
                  <span className="r flex flex-col items-end gap-1 shrink-0">
                    {t.lastMessageAt && (
                      <small className="text-[10.5px]">{formatTime(t.lastMessageAt)}</small>
                    )}
                    {t.unreadCount > 0 && (
                      <span className="inline-flex items-center justify-center rounded-full bg-[var(--main)] text-white font-bold text-[11px] min-w-[20px] h-[20px] px-1.5">
                        {t.unreadCount}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ---- TELEGRAM-STYLE CONVERSATION VIEW ----
  const headerTitle = isOwner ? activeWorkerName : `Rahbar · ${businessName || 'Daftarim'}`;
  const headerHue = avatarHue(headerTitle);

  return (
    <div className="flex flex-col" style={{ height: 'calc(100dvh - 155px)', minHeight: 420 }}>
      {/* Chat Header */}
      <div
        className="flex items-center gap-2.5 px-2.5 py-2 rounded-2xl mb-2 shrink-0"
        style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
      >
        <button
          type="button"
          className="bare px-2 py-1 text-[15px] font-bold text-[var(--ink)]"
          onClick={() => {
            if (isOwner && !initialWorkerId) {
              setSelectedWorkerId(null);
            } else {
              onBack();
            }
          }}
        >
          ←
        </button>
        <div
          className="w-9 h-9 rounded-full flex items-center justify-center font-bold text-white shrink-0 text-[14px]"
          style={{ background: `hsl(${headerHue} 55% 42%)` }}
        >
          {(headerTitle || 'X')[0]?.toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <b className="block text-[14px] leading-tight truncate">{headerTitle}</b>
          <small className="text-[11px] text-[var(--mute)]">
            {isOwner ? 'Xodim bilan yozishma' : 'Rahbar bilan to‘g‘ridan-to‘g‘ri chat'}
          </small>
        </div>
      </div>

      {/* Messages area */}
      <div
        className="flex-1 overflow-y-auto px-2 py-2.5 space-y-2 rounded-2xl"
        style={{
          background:
            'radial-gradient(circle at 20% 20%, rgba(106,53,232,0.08), transparent 45%), var(--bg)',
          border: '1px solid var(--line)',
        }}
      >
        {loadingMsgs && messages.length === 0 ? (
          <div className="text-center py-10 text-[13px] text-[var(--mute)]">
            Xabarlar yuklanmoqda...
          </div>
        ) : messages.length === 0 ? (
          <div className="text-center py-10 px-4">
            <div className="text-[28px] mb-1">💬</div>
            <b className="block text-[14px]">Xabarlar yo‘q</b>
            <small>Matn, ovozli xabar, rasm, video yoki fayl yuborishingiz mumkin.</small>
          </div>
        ) : (
          messages.map((m) => {
            const mine = isOwner ? m.senderRole === 'owner' : m.senderRole === 'worker';
            const readByPeer = isOwner ? m.readByWorker : m.readByOwner;
            const canDelete = isOwner || mine;
            return (
              <div
                key={m.id}
                className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`relative rounded-2xl px-3 py-2 max-w-[84%] shadow-sm ${
                    mine ? 'text-white rounded-br-md' : 'text-[var(--ink)] rounded-bl-md'
                  }`}
                  style={
                    mine
                      ? { background: 'linear-gradient(135deg, #6a35e8, #2f6fe0)' }
                      : { background: 'var(--card)', border: '1px solid var(--line)' }
                  }
                >
                  {m.replyPreview && (
                    <div
                      className="text-[11px] px-2 py-1 mb-1.5 rounded-lg truncate"
                      style={{
                        background: mine ? 'rgba(255,255,255,0.16)' : 'rgba(106,53,232,0.12)',
                        borderLeft: `2px solid ${mine ? '#fff' : 'var(--main)'}`,
                      }}
                    >
                      {m.replyPreview}
                    </div>
                  )}

                  {m.attachmentId && (
                    <div className={m.text ? 'mb-1.5' : ''}>
                      <AttachmentMedia
                        ctx={ctx}
                        msg={m}
                        onOpenImage={(url, name) => setLightbox({ url, name })}
                        onConvertVoice={m.msgType === 'voice' ? handleConvertVoiceToVideoNote : undefined}
                        onConvertImage={m.msgType === 'image' ? handleConvertImageToVideoNote : undefined}
                        convertingVoiceId={convertingVoiceId}
                      />
                    </div>
                  )}

                  {m.text && (
                    <div className="text-[13.5px] leading-snug whitespace-pre-wrap break-words">
                      {m.text}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-1.5 mt-1 text-[10px] opacity-80">
                    {isOwner && selectedWorkerId && onCreateTaskFromChat && (
                      <button
                        type="button"
                        className="bare text-inherit opacity-75 hover:opacity-100 p-0.5 flex items-center gap-0.5"
                        title="Javohirga vazifa qilib biriktirish"
                        disabled={taskBusyId === m.id}
                        onClick={() => void handleCreateTask(m)}
                      >
                        <ListTodo className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      className="bare text-inherit opacity-75 hover:opacity-100 p-0.5"
                      title="Javob berish"
                      onClick={() => setReplyTo(m)}
                    >
                      <Reply className="w-3 h-3" />
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        className="bare text-inherit opacity-75 hover:opacity-100 p-0.5"
                        title={confirmDelId === m.id ? 'Yana bosing' : 'O‘chirish'}
                        onClick={() => void handleDeleteMessage(m.id)}
                      >
                        {confirmDelId === m.id ? (
                          <span className="font-bold text-[9.5px]">Ha?</span>
                        ) : (
                          <Trash2 className="w-3 h-3" />
                        )}
                      </button>
                    )}
                    <span>{formatTime(m.createdAt)}</span>
                    {mine &&
                      (readByPeer ? (
                        <CheckCheck className="w-3.5 h-3.5" />
                      ) : (
                        <Check className="w-3.5 h-3.5 opacity-75" />
                      ))}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Reply preview bar */}
      {replyTo && (
        <div
          className="mt-1.5 px-3 py-1.5 rounded-xl flex items-center justify-between gap-2 text-[12px] shrink-0"
          style={{ background: 'var(--card)', border: '1px solid var(--main)' }}
        >
          <span className="truncate">
            <b className="v">Javob:</b>{' '}
            {replyTo.text || (replyTo.msgType === 'voice' ? '🎤 Ovozli xabar' : replyTo.attachmentName || replyTo.msgType)}
          </span>
          <button type="button" className="bare p-0.5" onClick={() => setReplyTo(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Attachment menu popover */}
      {attachOpen && (
        <div
          className="mt-1.5 p-2 rounded-2xl grid grid-cols-5 gap-1 shrink-0"
          style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
        >
          <button
            type="button"
            className="flex flex-col items-center gap-1 py-2 rounded-xl text-[10.5px] font-semibold"
            onClick={() => imgInputRef.current?.click()}
          >
            <Camera className="w-5 h-5 text-[#10b981]" />
            Rasm
          </button>
          <button
            type="button"
            className="flex flex-col items-center gap-1 py-2 rounded-xl text-[10.5px] font-semibold"
            onClick={() => void startVideoNoteRecording()}
          >
            <Video className="w-5 h-5 text-[#a78bfa]" />
            Video-note
          </button>
          <button
            type="button"
            className="flex flex-col items-center gap-1 py-2 rounded-xl text-[10.5px] font-semibold"
            onClick={() => vidInputRef.current?.click()}
          >
            <Film className="w-5 h-5 text-[#f59e0b]" />
            Video
          </button>
          <button
            type="button"
            className="flex flex-col items-center gap-1 py-2 rounded-xl text-[10.5px] font-semibold"
            onClick={() => fileInputRef.current?.click()}
          >
            <FileText className="w-5 h-5 text-[#6a35e8]" />
            Fayl
          </button>
          <button
            type="button"
            className="flex flex-col items-center gap-1 py-2 rounded-xl text-[10.5px] font-semibold"
            onClick={() => {
              setAttachOpen(false);
              setItemPickerOpen(true);
            }}
          >
            <Package className="w-5 h-5 text-[#38bdf8]" />
            Buyum
          </button>
        </div>
      )}

      {/* Hidden file pickers */}
      <input
        ref={imgInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        hidden
        onChange={(e) => void handlePickFile(e, 'image')}
      />
      <input
        ref={vidInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime"
        hidden
        onChange={(e) => void handlePickFile(e, 'video')}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip"
        hidden
        onChange={(e) => void handlePickFile(e, 'file')}
      />

      {/* Composer bar */}
      <div
        className="mt-2 px-2 py-1.5 rounded-2xl flex items-center gap-1.5 shrink-0"
        style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
      >
        {recording ? (
          <>
            <button
              type="button"
              className="bare px-2.5 py-2 rounded-xl text-[#f43f5e] font-semibold text-[13px]"
              onClick={() => stopVoiceRecording(true)}
            >
              Bekor
            </button>
            <div className="flex-1 flex items-center justify-center gap-2 text-[13.5px] font-mono font-bold text-[#f43f5e]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#f43f5e] animate-pulse" />
              {formatSec(recSeconds)}
            </div>
            <button
              type="button"
              className="p rounded-xl flex items-center gap-1 px-3"
              style={{ minHeight: 38, flex: 'none' }}
              onClick={() => stopVoiceRecording(false)}
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Yuborish
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="bare p-2 rounded-xl text-[var(--mute)] hover:text-[var(--ink)] shrink-0"
              aria-label="Fayl biriktirish"
              disabled={sending}
              onClick={() => setAttachOpen((v) => !v)}
            >
              <Paperclip className="w-5 h-5" />
            </button>
            <input
              type="text"
              placeholder={sending ? 'Yuborilmoqda...' : 'Xabar yozing...'}
              value={draft}
              disabled={sending}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendText();
                }
              }}
              style={{
                marginBottom: 0,
                border: 'none',
                background: 'transparent',
                minHeight: 38,
                padding: '6px 4px',
              }}
            />
            {draft.trim() ? (
              <button
                type="button"
                className="p rounded-xl shrink-0 flex items-center justify-center"
                style={{ width: 40, height: 38, minHeight: 38, padding: 0, flex: 'none' }}
                disabled={sending}
                aria-label="Yuborish"
                onClick={() => void handleSendText()}
              >
                <Send className="w-4 h-4" />
              </button>
            ) : (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  className="bare rounded-xl shrink-0 flex items-center justify-center text-[var(--mute)] hover:text-[#a78bfa]"
                  style={{ width: 34, height: 38, padding: 0 }}
                  disabled={sending}
                  aria-label="Dumaloq video-xabar yozish"
                  title="Dumaloq video-xabar"
                  onClick={() => void startVideoNoteRecording()}
                >
                  <Video className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  className="p rounded-xl shrink-0 flex items-center justify-center touch-none select-none"
                  style={{ width: 40, height: 38, minHeight: 38, padding: 0, flex: 'none' }}
                  disabled={sending}
                  aria-label="Ovozli xabar yozish (bosib ushlang yoki bir marta bosing)"
                  title="Bir marta bosing yoki bosib ushlab yozing"
                  onPointerDown={() => {
                    holdStartedAtRef.current = Date.now();
                    holdSuppressClickRef.current = false;
                    if (!recording) {
                      void startVoiceRecording();
                    }
                  }}
                  onPointerUp={() => {
                    const heldMs = Date.now() - holdStartedAtRef.current;
                    if (heldMs > 400 && recording) {
                      holdSuppressClickRef.current = true;
                      stopVoiceRecording(false);
                    }
                  }}
                  onPointerCancel={() => {
                    if (recording) stopVoiceRecording(true);
                  }}
                  onClick={() => {
                    if (holdSuppressClickRef.current) {
                      holdSuppressClickRef.current = false;
                      return;
                    }
                    if (recording) {
                      stopVoiceRecording(false);
                    } else {
                      void startVoiceRecording();
                    }
                  }}
                >
                  <Mic className="w-4 h-4" />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Live circular video-note recording overlay */}
      {vnRecording && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center gap-4 p-4">
          <div className="relative w-60 h-60 rounded-full overflow-hidden ring-4 ring-[#a78bfa] shadow-2xl bg-black">
            <video
              ref={vnPreviewRef}
              muted
              playsInline
              className="w-full h-full object-cover scale-x-[-1]"
            />
            <span className="absolute top-3 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[#f43f5e] text-white text-[11px] font-mono font-bold flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
              {formatSec(vnSeconds)}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="bare px-4 py-2.5 rounded-2xl bg-white/15 text-white font-semibold text-[13px]"
              onClick={() => stopVideoNoteRecording(true)}
            >
              Bekor
            </button>
            <button
              type="button"
              className="p px-5 py-2.5 rounded-2xl flex items-center gap-1.5"
              onClick={() => stopVideoNoteRecording(false)}
            >
              <Send className="w-4 h-4" />
              Yuborish
            </button>
          </div>
        </div>
      )}

      {/* Share Asset/Yuk/Barcode Card Picker */}
      {itemPickerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setItemPickerOpen(false);
          }}
        >
          <div className="w-full max-w-[460px] max-h-[75dvh] flex flex-col bg-[var(--card)] text-[var(--ink)] rounded-t-3xl sm:rounded-3xl border border-[var(--line)] p-4 shadow-2xl">
            <div className="flex items-center justify-between mb-2">
              <b className="text-[15px]">Buyum / Asset kartochkasi yuborish</b>
              <button type="button" className="bare p-1" onClick={() => setItemPickerOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              placeholder="Nomi, shtrix-kod yoki joylashuv..."
              value={itemSearch}
              onChange={(e) => setItemSearch(e.target.value)}
              style={{ marginBottom: 8 }}
            />
            {isOwner && onCreateTaskFromChat && (
              <label
                className="flex items-center gap-2 text-[12px] mb-2 px-1 cursor-pointer select-none"
                style={{ flexDirection: 'row', margin: '0 0 8px 0' }}
              >
                <input
                  type="checkbox"
                  checked={syncItemToJavohir}
                  onChange={(e) => setSyncItemToJavohir(e.target.checked)}
                  style={{ width: 16, height: 16, minHeight: 16, margin: 0 }}
                />
                <span>Javohirga ham qayd etish ({activeWorkerName} ID)</span>
              </label>
            )}
            <div className="overflow-y-auto space-y-1.5 flex-1">
              {shareableItems.length === 0 ? (
                <div className="text-center text-[12.5px] text-[var(--mute)] py-6">
                  Mos buyum topilmadi
                </div>
              ) : (
                shareableItems.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    className="item w-full text-left"
                    onClick={() => void handleSendItemCard(it)}
                  >
                    <div className="min-w-0 flex-1">
                      <b className="block truncate text-[13px]">{it.name}</b>
                      <small className="block truncate">
                        {it.typeLabel} · Soni: {it.qty}
                        {it.code ? ` · ${it.code}` : ''}
                        {it.location ? ` · ${it.location}` : ''}
                      </small>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Image lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-3"
          onClick={() => setLightbox(null)}
        >
          <div className="w-full max-w-[600px] flex justify-between items-center mb-2 text-white">
            <span className="text-[13px] truncate">{lightbox.name}</span>
            <div className="flex items-center gap-3">
              <a
                href={lightbox.url}
                download={lightbox.name}
                className="text-white text-[13px] flex items-center gap-1"
                onClick={(e) => e.stopPropagation()}
              >
                <Download className="w-4 h-4" /> Yuklab olish
              </a>
              <button type="button" className="bare text-white" onClick={() => setLightbox(null)}>
                <X className="w-6 h-6" />
              </button>
            </div>
          </div>
          <img
            src={lightbox.url}
            alt={lightbox.name}
            className="max-w-full max-h-[82dvh] rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
