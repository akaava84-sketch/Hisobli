import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Crown,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Film,
  ListTodo,
  Loader2,
  Mail,
  MessageSquare,
  MessageSquareMore,
  Presentation,
  UserPlus,
  Mic,
  Pause,
  Paperclip,
  Phone,
  PhoneOff,
  Play,
  Radio,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Volume2,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import {
  akTotal,
  allSales,
  bal,
  cu,
  dmy,
  fmt,
  getOps,
  getPeopleByKind,
  getProds,
  holat,
  kassaAll,
  ordersList,
  r2,
  stampRu,
  uid,
  workerAdvDue,
  workerDueFines,
  ymd,
  type RawOp,
} from '../lib/daftarEngine';
import {
  callAgentApi,
  callLiveRoundtableApi,
  detectTelegramChatApi,
  fetchAgentStatusApi,
  fetchCodeFilesApi,
  fetchTeamBriefingApi,
  fetchTelegramStatusApi,
  sendTelegramBotApi,
  synthesizeRoundtableTtsApi,
  type AgentKind,
  type CodeChangeSuggestion,
  type PendingBrakAction,
  type PendingDebtAction,
  type PendingEmailDraft,
  type PendingEntityAction,
  type PendingFinanceAction,
  type PendingInternalChatAction,
  type PendingInventoryAction,
  type PendingManageOpAction,
  type PendingManageOrderAction,
  type PendingManageSaleAction,
  type PendingSaleAction,
  type PendingSmsDraft,
  type PendingTaskAction,
  type PendingTelegramDraft,
  type PendingWorkerEntryAction,
  type PresentationDeck,
  type RoundtableSpeaker,
  type RoundtableTurn,
  type StatHighlight,
  type TelegramBotDraft,
  type UiCommand,
} from '../lib/chatClient';
import {
  buildBusinessSnapshot,
  executeBrakAction,
  executeDebtAction,
  executeEntityAction,
  executeFinanceAction,
  executeInternalChatAction,
  executeInventoryAction,
  executeManageOpAction,
  executeManageOrderAction,
  executeManageSaleAction,
  executeSaleAction,
  executeWorkerEntryAction,
  searchAllBusinessRecords,
} from '../lib/agentActions';
import { acquireLiveSession, releaseLiveSession } from '../lib/liveSessionGuard';
import { beginSpeech, isCurrentSpeech, playExclusive, stopAllSpeech } from '../lib/speechPlayer';
import {
  buildLiveStatsDeck,
  exportCsvReport,
  exportExcelReport,
  exportPdfReport,
  exportPowerPointReport,
  exportStatsVideoReport,
  exportTextBriefReport,
  exportWordReport,
} from '../lib/reportExports';
import {
  auth,
  connectGoogleWorkspace,
  getWorkspaceAccessToken,
} from '../lib/firebase';
import {
  buildSmsUrl,
  buildTelegramUrl,
  fetchGmailMessages,
  GmailAuthError,
  sendGmailMessage,
  type GmailMessageSummary,
} from '../lib/gmailClient';
import { createGoogleSlideDeck, WorkspaceAuthError } from '../lib/workspaceExtras';
import { GoogleWorkspaceModal } from './GoogleWorkspaceModal';
import type { DaftarRecord } from '../lib/types';

interface AgentsViewProps {
  workspaceId: string;
  workspaceName: string;
  records: DaftarRecord[];
  initialTab?: AgentTab;
  tabTrigger?: number;
  onUiCommand?: (cmd: UiCommand) => void;
  onOpenScanner?: () => void;
  onSaveRecord: (id: string, payload: Record<string, unknown>) => Promise<void>;
  onBack: () => void;
  onNotify: (msg: string) => void;
}

type AgentTab = 'live' | AgentKind;

interface AgentMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  transcript?: string;
  error?: boolean;
  pendingActions?: PendingFinanceAction[];
  pendingEntities?: PendingEntityAction[];
  pendingDebtActions?: PendingDebtAction[];
  highlights?: StatHighlight[];
  pendingTasks?: PendingTaskAction[];
  presentation?: PresentationDeck | null;
  emailDrafts?: PendingEmailDraft[];
  smsDrafts?: PendingSmsDraft[];
  telegramDrafts?: PendingTelegramDraft[];
  telegramBotMessages?: TelegramBotDraft[];
  codeChanges?: CodeChangeSuggestion[];
  aiStudioPrompt?: string;
}

interface LiveEntry {
  id: string;
  kind: 'user' | 'agent' | 'error';
  speaker?: AgentKind;
  speakerName?: string;
  replyingTo?: string;
  text: string;
  transcript?: string;
  source?: 'call' | 'roundtable';
  highlights?: StatHighlight[];
  pendingActions?: PendingFinanceAction[];
  pendingEntities?: PendingEntityAction[];
  pendingDebtActions?: PendingDebtAction[];
  pendingTasks?: PendingTaskAction[];
  presentation?: PresentationDeck | null;
  ttsTurns?: Array<{ speaker: AgentKind; text: string }>;
}

const AGENT_PERSONA_UI: Record<
  RoundtableSpeaker,
  { name: string; role: string; color: string; bg: string; initials: string }
> = {
  ops: {
    name: 'Aziz',
    role: 'Kirim & Buyurtma',
    color: '#8b5cf6',
    bg: 'linear-gradient(135deg, #6a35e8, #2f6fe0)',
    initials: 'AZ',
  },
  stats: {
    name: 'Malika',
    role: 'Statistika',
    color: '#10b981',
    bg: 'linear-gradient(135deg, #10b981, #0ea5e9)',
    initials: 'ML',
  },
  tasks: {
    name: 'Javohir',
    role: 'Vazifa & Taqdimot',
    color: '#f59e0b',
    bg: 'linear-gradient(135deg, #f59e0b, #ec4899)',
    initials: 'JV',
  },
};

const LIVE_SPEAKER_META: Record<
  AgentKind,
  { name: string; role: string; color: string; bg: string; initials: string }
> = {
  boss: {
    name: 'Boshliq',
    role: 'Bosh Strateg',
    color: '#f59e0b',
    bg: 'linear-gradient(135deg, #f59e0b, #7c3aed)',
    initials: 'BS',
  },
  ...AGENT_PERSONA_UI,
};

const LIVE_EXAMPLES = [
  'Bugungi holatimizni uchalangiz muhokama qilib bering',
  'Kassaga 500 ming so‘m arenda chiqim yoz, Malika foydani hisobla',
  'Sanobarga ertaga 30 ta dazmol vazifa qo‘sh va rejani ayt',
];

function float32ToPcm16Base64(input: Float32Array): string {
  const buffer = new ArrayBuffer(input.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(b64: string): Float32Array<ArrayBuffer> {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const out = new Float32Array(new ArrayBuffer(sampleCount * 4));
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

const AGENT_META: Record<
  AgentKind,
  { label: string; short: string; desc: string; examples: string[] }
> = {
  boss: {
    label: 'Agentlar Boshlig‘i',
    short: 'Boshliq',
    desc: 'Aziz, Malika va Javohirni boshqaradi. Ruxsatingiz bilan Gmail o‘qiydi va yuboradi, SMS/Telegram xabarlarini tayyorlab ochadi, sayt o‘zgarishlari uchun tayyor topshiriq yozib beradi.',
    examples: [
      'Oxirgi Gmail xatlarimni tekshirib xulosa ber',
      'Qarzi bor mijozga Telegram va SMS eslatma tayyorla',
      'Saytga yangi filtr qo‘shish uchun AI Studio topshirig‘i yoz',
    ],
  },
  ops: {
    label: 'Kirim-chiqim va buyurtma',
    short: 'Kirim & Buyurtma',
    desc: 'Istalgan tilda gaplashing: kassa yozuvi yoki buyurtmani tayyorlab, saqlashdan oldin sizga tasdiqlatadi.',
    examples: [
      'Bugun 500 ming so‘m arenda chiqim yoz',
      'Azizga 20 ta ko‘ylak 150 mingdan buyurtma och',
      'Запиши приход 1.5 млн от клиента',
    ],
  },
  stats: {
    label: 'Malika — Statistika & Taqdimot',
    short: 'Malika',
    desc: 'Cheklovlarsiz tahlilchi: jonli raqamlar asosida PowerPoint (.pptx), Word (.docx), Excel (.xlsx) va ovozli Video tahlil yaratib beradi.',
    examples: [
      'Biznesim bo‘yicha to‘liq video tahlil va PPT tayyorla',
      'Foyda, qarz va ombor bo‘yicha chuqur maslahat ber',
      'Kimdan eng ko‘p qarz qolgan?',
    ],
  },
  tasks: {
    label: 'Javohir — Vazifa, SMS & Telegram',
    short: 'Javohir',
    desc: 'Xodimlarga topshiriq beradi, SMS va Telegram xabar tayyorlaydi, yangi xodim/mijoz qo‘shadi va slayd taqdimot yasaydi.',
    examples: [
      'Sanobarga ertagacha 30 ta dazmol vazifasini qo‘sh',
      'Yangi xodim qo‘sh: Jasur +998901112233',
      'Xodimga bugungi reja bo‘yicha SMS tayyorla',
    ],
  },
};

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || '');
      const i = s.indexOf(',');
      resolve(i >= 0 ? s.slice(i + 1) : s);
    };
    reader.onerror = () => reject(new Error('Audioni o‘qib bo‘lmadi'));
    reader.readAsDataURL(blob);
  });
}

function PresentationPlayer({
  deck,
  records,
  workspaceName,
  onNotify,
}: {
  deck: PresentationDeck;
  records?: DaftarRecord[];
  workspaceName: string;
  onNotify: (msg: string) => void;
}) {
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [confirmSlidesOpen, setConfirmSlidesOpen] = useState(false);
  const [slidesBusy, setSlidesBusy] = useState(false);
  const [slidesLink, setSlidesLink] = useState<string | null>(null);
  const slide = deck.slides[idx] || deck.slides[0];

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      setIdx((cur) => {
        if (cur + 1 >= deck.slides.length) {
          setPlaying(false);
          return cur;
        }
        return cur + 1;
      });
    }, 5200);
    return () => clearInterval(timer);
  }, [playing, deck.slides.length]);

  const speakSlide = async () => {
    if (!slide?.narration) return;
    const token = beginSpeech();
    try {
      const { audioBase64, mimeType } = await synthesizeRoundtableTtsApi([
        { speaker: 'stats', text: slide.narration },
      ]);
      await playExclusive(new Audio(`data:${mimeType};base64,${audioBase64}`), token);
    } catch {
      if (!isCurrentSpeech(token)) return;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(slide.narration);
        utt.rate = 0.96;
        window.speechSynthesis.speak(utt);
      } else {
        onNotify('Ovozli o‘qish bu brauzerda mavjud emas.');
      }
    }
  };

  const exportPptx = async () => {
    try {
      await exportPowerPointReport(deck, workspaceName);
      onNotify('PowerPoint (.pptx) yuklab olindi!');
    } catch {
      onNotify('PPTX yaratishda xatolik yuz berdi.');
    }
  };

  const exportPdf = async () => {
    try {
      await exportPdfReport(deck, records || [], workspaceName);
      onNotify('PDF taqdimot yuklab olindi!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'PDF yaratishda xatolik yuz berdi.');
    }
  };

  const exportDocx = async () => {
    try {
      const summary = deck.slides
        .map((s, i) => `${i + 1}. ${s.heading}: ${s.bullets.join('; ')}${s.metricValue ? ` (${s.metricLabel}: ${s.metricValue})` : ''}`)
        .join('\n');
      await exportWordReport({
        title: deck.title || `${workspaceName} — Taqdimot`,
        summary,
        highlights: deck.slides
          .filter((s) => s.metricLabel && s.metricValue)
          .map((s) => ({ label: s.metricLabel, value: s.metricValue, tone: 'neutral' as const })),
        records: records || [],
        workspaceName,
      });
      onNotify('Word (.docx) fayl yuklab olindi!');
    } catch {
      onNotify('Word yaratishda xatolik yuz berdi.');
    }
  };

  const handleExportGoogleSlides = async () => {
    setSlidesBusy(true);
    try {
      let token = getWorkspaceAccessToken();
      if (!token) {
        const res = await connectGoogleWorkspace();
        token = res.accessToken;
      }
      const created = await createGoogleSlideDeck(token, deck, workspaceName);
      setSlidesLink(created.url);
      setConfirmSlidesOpen(false);
      onNotify(`Google Slides yaratildi: ${created.title}`);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        try {
          const res = await connectGoogleWorkspace();
          const created = await createGoogleSlideDeck(res.accessToken, deck, workspaceName);
          setSlidesLink(created.url);
          setConfirmSlidesOpen(false);
          onNotify(`Google Slides yaratildi: ${created.title}`);
          return;
        } catch (retryErr) {
          onNotify(
            retryErr instanceof Error
              ? retryErr.message
              : 'Google Slides ga ulanib bo‘lmadi.',
          );
          return;
        }
      }
      onNotify(
        err instanceof Error ? err.message : 'Google Slides yaratishda xatolik yuz berdi.',
      );
    } finally {
      setSlidesBusy(false);
    }
  };

  const exportVideo = async () => {
    if (exporting) return;
    setExporting(true);
    setExportPct(0);
    try {
      await exportStatsVideoReport(deck, records || [], workspaceName, (pct) => setExportPct(pct));
      onNotify('Video taqdimot (.webm) yuklab olindi!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Video yaratishda xatolik yuz berdi.');
    } finally {
      setExporting(false);
      setExportPct(0);
    }
  };

  if (!slide) return null;

  return (
    <div
      className="rounded-2xl overflow-hidden mt-2"
      style={{ border: `1.5px solid ${slide.accent || 'var(--main)'}`, background: '#111226' }}
    >
      <div className="p-3.5 text-white relative">
        <div className="flex items-center justify-between text-[10.5px] opacity-75 mb-1.5">
          <span className="font-semibold truncate pr-2">{deck.title}</span>
          <span className="shrink-0 font-mono">
            {idx + 1}/{deck.slides.length}
          </span>
        </div>

        <b className="block text-[16px] leading-snug mb-2">{slide.heading}</b>

        {(slide.metricValue || slide.metricLabel) && (
          <div
            className="rounded-xl px-3 py-2 mb-2.5 flex items-center justify-between gap-2"
            style={{ background: `${slide.accent || '#6a35e8'}28`, border: `1px solid ${slide.accent || '#6a35e8'}80` }}
          >
            <small className="text-white/80 text-[11px]">{slide.metricLabel}</small>
            <b className="text-[14.5px] text-white shrink-0">{slide.metricValue}</b>
          </div>
        )}

        <ul className="space-y-1 text-[12.5px] text-white/90 pl-4 list-disc">
          {slide.bullets.map((b, i) => (
            <li key={i}>{b}</li>
          ))}
        </ul>

        {slide.narration && (
          <div className="mt-2.5 pt-2 border-t border-white/10 text-[11px] text-white/75 italic flex items-start justify-between gap-2">
            <span>{slide.narration}</span>
            <button
              type="button"
              className="bare text-white/85 shrink-0 p-1"
              title="Ovozli o‘qish"
              onClick={speakSlide}
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="px-2.5 py-2 bg-black/35 flex items-center justify-between gap-1.5 flex-wrap">
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="bare px-2 py-1 rounded-lg text-white bg-white/10"
            disabled={idx === 0}
            onClick={() => setIdx((n) => Math.max(0, n - 1))}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            className="bare px-2.5 py-1 rounded-lg text-white bg-white/15 flex items-center gap-1 text-[11.5px] font-semibold"
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {playing ? 'To‘xtatish' : 'Ko‘rish'}
          </button>
          <button
            type="button"
            className="bare px-2 py-1 rounded-lg text-white bg-white/10"
            disabled={idx >= deck.slides.length - 1}
            onClick={() => setIdx((n) => Math.min(deck.slides.length - 1, n + 1))}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            className="bare px-2.5 py-1.5 rounded-lg text-white font-semibold text-[11px] flex items-center gap-1"
            style={{ background: '#ea580c' }}
            onClick={() => void exportPptx()}
          >
            <Presentation className="w-3.5 h-3.5" /> .pptx
          </button>
          <button
            type="button"
            className="bare px-2.5 py-1.5 rounded-lg text-white font-semibold text-[11px] flex items-center gap-1"
            style={{ background: '#dc2626' }}
            onClick={() => void exportPdf()}
          >
            <FileText className="w-3.5 h-3.5" /> .pdf
          </button>
          <button
            type="button"
            className="bare px-2.5 py-1.5 rounded-lg text-white font-semibold text-[11px] flex items-center gap-1"
            style={{ background: '#2563eb' }}
            onClick={() => void exportDocx()}
          >
            <FileText className="w-3.5 h-3.5" /> .docx
          </button>
          <button
            type="button"
            className="bare px-2.5 py-1.5 rounded-lg text-white font-semibold text-[11px] flex items-center gap-1"
            style={{ background: '#d97706' }}
            disabled={slidesBusy}
            onClick={() => setConfirmSlidesOpen(true)}
            title="Google Slides da yaratish"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Slides
          </button>
          <button
            type="button"
            className="bare px-2.5 py-1.5 rounded-lg text-white font-semibold text-[11px] flex items-center gap-1"
            style={{ background: slide.accent || '#6a35e8' }}
            disabled={exporting}
            onClick={() => void exportVideo()}
          >
            {exporting ? (
              <>
                <Film className="w-3.5 h-3.5 animate-pulse" /> {exportPct}%
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" /> Video
              </>
            )}
          </button>
        </div>
      </div>

      {confirmSlidesOpen && (
        <div className="px-3 py-2.5 bg-amber-950/90 border-t border-amber-500/40 text-white text-[12px] flex flex-col gap-2">
          <span>
            «<b>{deck.title}</b>» taqdimoti Google Slides hisobingizda yangi fayl sifatida yaratilsinmi?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="bare px-2.5 py-1 rounded-lg bg-white/15 text-white text-[11px] font-semibold"
              disabled={slidesBusy}
              onClick={() => setConfirmSlidesOpen(false)}
            >
              Bekor qilish
            </button>
            <button
              type="button"
              className="bare px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-bold flex items-center gap-1"
              disabled={slidesBusy}
              onClick={() => void handleExportGoogleSlides()}
            >
              {slidesBusy && <Loader2 className="w-3 h-3 animate-spin" />}
              {slidesBusy ? 'Yaratilmoqda...' : 'Ha, yaratish'}
            </button>
          </div>
        </div>
      )}

      {slidesLink && (
        <div className="px-3 py-2 bg-emerald-950/85 border-t border-emerald-500/35 text-emerald-100 text-[11.5px] flex items-center justify-between gap-2">
          <span>Google Slides tayyor</span>
          <a
            href={slidesLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-bold underline text-emerald-300"
          >
            Ochish <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}
    </div>
  );
}

export function AgentsView({
  workspaceId,
  workspaceName,
  records,
  initialTab,
  tabTrigger = 0,
  onUiCommand,
  onOpenScanner,
  onSaveRecord,
  onBack,
  onNotify,
}: AgentsViewProps) {
  const [tab, setTab] = useState<AgentTab>(initialTab || 'boss');
  useEffect(() => {
    if (initialTab && tabTrigger > 0) setTab(initialTab);
  }, [initialTab, tabTrigger]);
  const [threads, setThreads] = useState<Record<AgentKind, AgentMessage[]>>({
    boss: [],
    ops: [],
    stats: [],
    tasks: [],
  });
  const [liveEntries, setLiveEntries] = useState<LiveEntry[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [statsVideoBusy, setStatsVideoBusy] = useState(false);
  const [statsVideoPct, setStatsVideoPct] = useState(0);
  const [confirmedIds, setConfirmedIds] = useState<Record<string, boolean>>({});
  const [pendingMedia, setPendingMedia] = useState<{
    base64: string;
    mime: string;
    name: string;
    type: 'image' | 'video' | 'document';
  } | null>(null);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);

  // Chief Agent (Gmail / SMS / Telegram / AI Studio prompt) state
  const [gmailConnected, setGmailConnected] = useState<boolean>(() => Boolean(getWorkspaceAccessToken()));
  const [gmailEmail, setGmailEmail] = useState<string>(() => auth.currentUser?.email || '');
  const [gmailMessages, setGmailMessages] = useState<GmailMessageSummary[]>([]);
  const [gmailBusy, setGmailBusy] = useState(false);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [gmailPanelOpen, setGmailPanelOpen] = useState(false);
  const [wsModalOpen, setWsModalOpen] = useState(false);
  const [confirmEmailModal, setConfirmEmailModal] = useState<{
    id: string;
    to: string;
    subject: string;
    body: string;
    recipientName?: string;
  } | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [sentEmailIds, setSentEmailIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [smsPhoneEdits, setSmsPhoneEdits] = useState<Record<string, string>>({});
  const [tgHandleEdits, setTgHandleEdits] = useState<Record<string, string>>({});
  const [emailDraftEdits, setEmailDraftEdits] = useState<
    Record<string, { to: string; subject: string; body: string }>
  >({});

  const [tgStatus, setTgStatus] = useState<{
    configured: boolean;
    botUsername: string;
    chatId: string;
  }>({ configured: false, botUsername: '', chatId: '' });
  const [tgBusy, setTgBusy] = useState(false);
  const [tgError, setTgError] = useState<string | null>(null);
  const [tgSetupHint, setTgSetupHint] = useState(false);
  const [sentTgBotIds, setSentTgBotIds] = useState<Record<string, boolean>>({});
  const [codeFiles, setCodeFiles] = useState<string[]>([]);
  const [selectedCodeFile, setSelectedCodeFile] = useState<string>('');

  // Live 3-agent room & Boshliq live voice state
  const [liveConnected, setLiveConnected] = useState(false);
  const [liveConnecting, setLiveConnecting] = useState(false);
  const [liveMode, setLiveMode] = useState<'team' | AgentKind>('team');
  const [liveSelectedVoice, setLiveSelectedVoice] = useState<'team' | AgentKind>('stats');
  const [liveStatus, setLiveStatus] = useState<'idle' | 'listening' | 'thinking' | 'speaking'>('idle');
  const [activeSpeaker, setActiveSpeaker] = useState<RoundtableSpeaker>('ops');
  const [liveError, setLiveError] = useState<string | null>(null);
  const [geminiReady, setGeminiReady] = useState<boolean | null>(null);
  const [autoExecute, setAutoExecute] = useState(true);
  const [autoTts, setAutoTts] = useState(true);
  const [ttsPlayingId, setTtsPlayingId] = useState<string | null>(null);
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);

  // Voice recording (push-to-talk)
  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelRef = useRef(false);
  const startRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Live WebSocket & PCM audio refs
  const wsRef = useRef<WebSocket | null>(null);
  const liveModeRef = useRef<'team' | AgentKind>('team');
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef(0);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeSpeakerRef = useRef<AgentKind>('ops');
  const autoExecuteRef = useRef(true);
  const activeInputBubbleIdRef = useRef<string | null>(null);
  const activeOutputBubbleIdRef = useRef<string | null>(null);
  const activeOutputSpeakerRef = useRef<AgentKind | null>(null);
  const confirmFinanceRef = useRef<(act: PendingFinanceAction) => Promise<void>>(async () => {});
  const confirmTaskRef = useRef<(task: PendingTaskAction) => Promise<void>>(async () => {});
  const confirmEntityRef = useRef<(ent: PendingEntityAction) => Promise<void>>(async () => {});
  const confirmDebtRef = useRef<(debt: PendingDebtAction) => Promise<void>>(async () => {});
  const handledLiveActionIdsRef = useRef<Set<string>>(new Set());
  const recordsRef = useRef(records);
  const onSaveRef = useRef(onSaveRecord);
  useEffect(() => {
    recordsRef.current = records;
  }, [records]);
  useEffect(() => {
    onSaveRef.current = onSaveRecord;
  }, [onSaveRecord]);
  const [failedActionErrors, setFailedActionErrors] = useState<Record<string, string>>({});
  const speakEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const agent: AgentKind = tab === 'live' ? 'ops' : tab;
  const msgs = threads[agent];

  useEffect(() => {
    activeSpeakerRef.current = activeSpeaker;
  }, [activeSpeaker]);

  useEffect(() => {
    autoExecuteRef.current = autoExecute;
  }, [autoExecute]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [msgs.length, liveEntries.length, tab]);

  const stopTtsPlayback = () => {
    stopAllSpeech();
    ttsAudioRef.current = null;
    setTtsPlayingId(null);
  };

  const clearScheduledAudio = () => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // ignore
      }
    });
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    if (speakEndTimerRef.current) {
      clearTimeout(speakEndTimerRef.current);
      speakEndTimerRef.current = null;
    }
  };

  const stopLiveCall = () => {
    clearScheduledAudio();
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((tr) => tr.stop());
      micStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      const sock = wsRef.current;
      wsRef.current = null;
      if (sock.readyState === WebSocket.OPEN || sock.readyState === WebSocket.CONNECTING) {
        sock.close();
      }
    }
    releaseLiveSession('agents_view');
    activeInputBubbleIdRef.current = null;
    activeOutputBubbleIdRef.current = null;
    activeOutputSpeakerRef.current = null;
    setLiveConnecting(false);
    setLiveConnected(false);
    setLiveStatus('idle');
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (recRef.current && recRef.current.state !== 'inactive') {
        cancelRef.current = true;
        recRef.current.stop();
      }
      stopTtsPlayback();
      stopLiveCall();
    };
  }, []);

  // Build live compact business snapshot for grounded AI answers
  const contextSnapshot = useMemo(() => {
    const h = holat(records);
    const kOps = kassaAll(records).filter((o) => !o.x && cu(o) === 'UZS');
    const kIn = r2(kOps.filter((o) => Number(o.a ?? 0) > 0).reduce((s, o) => s + Number(o.a ?? 0), 0));
    const kOut = r2(kOps.filter((o) => Number(o.a ?? 0) < 0).reduce((s, o) => s + Math.abs(Number(o.a ?? 0)), 0));
    const prods = getProds(records);
    const stockVal = Math.round(prods.reduce((s, o) => s + o.q * (o.c || 0), 0));
    const akVal = akTotal(records);
    const sales = allSales(records);
    const salesTotal = r2(sales.reduce((s, sl) => s + Number(sl.total || 0), 0));
    const orders = ordersList(records);
    const openOrders = orders.filter((o) => (o.st || 0) < 2);
    const clients = getPeopleByKind(records, 'm')
      .map((p) => ({
        name: p.n,
        debtUzs: bal(p, 'UZS'),
        phone: p.ph || '',
        telegram: p.tg || '',
      }))
      .sort((a, b) => Math.abs(b.debtUzs) - Math.abs(a.debtUzs))
      .slice(0, 12);
    const suppliers = getPeopleByKind(records, 't')
      .map((p) => ({
        name: p.n,
        debtUzs: bal(p, 'UZS'),
        phone: p.ph || '',
        telegram: p.tg || '',
      }))
      .sort((a, b) => Math.abs(b.debtUzs) - Math.abs(a.debtUzs))
      .slice(0, 10);
    const workers = getPeopleByKind(records, 'x').map((w) => ({
      name: w.n,
      salaryDue: bal(w, 'UZS'),
      advanceDue: workerAdvDue(w),
      finesDue: workerDueFines(w),
      phone: w.ph || '',
      telegram: w.tg || '',
    }));
    const catTotals: Record<string, number> = {};
    kOps.filter((o) => Number(o.a ?? 0) < 0).forEach((o) => {
      const key = o.g || 'Boshqa';
      catTotals[key] = r2((catTotals[key] || 0) + Math.abs(Number(o.a ?? 0)));
    });
    return {
      businessName: workspaceName,
      currency: 'UZS',
      cashbox: { inflow: kIn, outflow: kOut, balance: r2(kIn - kOut) },
      debts: {
        customersOweUs: h.mj,
        weOweSuppliers: h.tm,
        personalBalance: h.hand,
        workerSalariesDue: h.xd,
        netWorth: h.own,
        totalAssets: h.have,
      },
      inventory: {
        productCount: prods.length,
        goodsValue: stockVal,
        accessoriesValue: akVal,
        totalWarehouse: stockVal + akVal,
        topProducts: prods.slice(0, 10).map((p) => ({ name: p.n, qty: p.q, cost: p.c, sell: p.s })),
      },
      sales: {
        receiptCount: sales.length,
        totalRevenue: salesTotal,
      },
      orders: {
        total: orders.length,
        openCount: openOrders.length,
        openRecent: openOrders.slice(0, 6).map((o) => ({ name: o.name, when: o.when, note: o.note })),
      },
      topExpenseCategories: Object.entries(catTotals)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([category, amount]) => ({ category, amount })),
      topCustomersWithDebt: clients,
      topSuppliersWithDebt: suppliers,
      employees: workers,
    };
  }, [records, workspaceName]);

  // Check live Gemini readiness, Telegram Bot status, and src/ code files when opening Jonli Xona or Boshliq
  useEffect(() => {
    if (tab !== 'live' && tab !== 'boss') return;
    let active = true;
    void fetchAgentStatusApi().then((st) => {
      if (active) setGeminiReady(st.geminiConfigured);
    });
    if (tab === 'boss') {
      void fetchTelegramStatusApi().then((st) => {
        if (active) setTgStatus(st);
      });
      void fetchCodeFilesApi(workspaceId).then((files) => {
        if (active) setCodeFiles(files);
      });
    }
    return () => {
      active = false;
    };
  }, [tab, workspaceId]);

  // Keep live Gemini session synced with latest business snapshot
  useEffect(() => {
    if (liveConnected && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'context', contextSnapshot }));
    }
  }, [contextSnapshot, liveConnected]);

  const playRoundtableTts = async (
    entryId: string,
    turns: Array<{ speaker: AgentKind; text: string }>,
  ) => {
    if (ttsPlayingId === entryId) {
      stopTtsPlayback();
      return;
    }
    stopTtsPlayback();
    const token = beginSpeech();
    setTtsLoadingId(entryId);
    setLiveError(null);
    try {
      const { audioBase64, mimeType } = await synthesizeRoundtableTtsApi(turns);
      if (!isCurrentSpeech(token)) return;
      const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
      ttsAudioRef.current = audio;
      setTtsPlayingId(entryId);
      setLiveStatus('speaking');
      audio.onended = () => {
        if (ttsAudioRef.current === audio) ttsAudioRef.current = null;
        setTtsPlayingId(null);
        setLiveStatus((cur) => (cur === 'speaking' ? (liveConnected ? 'listening' : 'idle') : cur));
      };
      audio.onerror = () => {
        if (ttsAudioRef.current === audio) ttsAudioRef.current = null;
        setTtsPlayingId(null);
        setLiveStatus((cur) => (cur === 'speaking' ? (liveConnected ? 'listening' : 'idle') : cur));
        onNotify('Ovozni ijro etib bo‘lmadi.');
      };
      await playExclusive(audio, token);
    } catch (err) {
      if (!isCurrentSpeech(token)) return;
      const errName = (err as { name?: string })?.name || '';
      if (errName === 'NotAllowedError') {
        setTtsPlayingId(null);
        setLiveStatus((cur) => (cur === 'speaking' ? (liveConnected ? 'listening' : 'idle') : cur));
        onNotify('Ovozni eshitish uchun «Jamoa ovozida eshitish» tugmasini bosing.');
        return;
      }
      const msg = err instanceof Error ? err.message : 'Ovoz yaratib bo‘lmadi.';
      setLiveError(msg);
      onNotify(msg);
      setTtsPlayingId(null);
    } finally {
      setTtsLoadingId((cur) => (cur === entryId ? null : cur));
    }
  };

  const playLivePcmChunk = (b64: string, speaker: AgentKind) => {
    if (!outputCtxRef.current) return;
    const ctx = outputCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    try {
      const samples = base64Pcm16ToFloat32(b64);
      const buf = ctx.createBuffer(1, samples.length, 24000);
      buf.copyToChannel(samples, 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      const startAt = Math.max(ctx.currentTime + 0.02, nextStartTimeRef.current);
      src.start(startAt);
      nextStartTimeRef.current = startAt + buf.duration;
      activeSourcesRef.current.add(src);
      if (speaker !== 'boss') setActiveSpeaker(speaker);
      setLiveStatus('speaking');
      src.onended = () => {
        activeSourcesRef.current.delete(src);
        if (activeSourcesRef.current.size === 0) {
          if (speakEndTimerRef.current) clearTimeout(speakEndTimerRef.current);
          speakEndTimerRef.current = setTimeout(() => {
            if (activeSourcesRef.current.size === 0) {
              setLiveStatus((cur) => (cur === 'speaking' ? 'listening' : cur));
            }
          }, 250);
        }
      };
    } catch {
      // ignore malformed chunk
    }
  };

  const startLiveCall = async (mode: 'team' | AgentKind = 'team') => {
    if (liveConnected || liveConnecting) return;
    stopTtsPlayback();
    setLiveError(null);
    liveModeRef.current = mode;
    setLiveMode(mode);
    activeSpeakerRef.current = mode === 'team' ? 'ops' : mode;
    if (mode === 'ops' || mode === 'stats' || mode === 'tasks') {
      setActiveSpeaker(mode);
    }

    const user = auth.currentUser;
    if (!user) {
      const msg = 'Jonli qo‘ng‘iroq uchun tizimga qayta kiring.';
      setLiveError(msg);
      onNotify(msg);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      const msg = 'Bu qurilmada mikrofon qo‘llab-quvvatlanmaydi.';
      setLiveError(msg);
      return;
    }

    setLiveConnecting(true);
    try {
      const status = await fetchAgentStatusApi();
      setGeminiReady(status.geminiConfigured);
      if (!status.serverReachable) {
        const msg = 'Agentlar serveriga ulanib bo‘lmadi. Birozdan so‘ng qayta urinib ko‘ring.';
        setLiveError(msg);
        onNotify(msg);
        setLiveConnecting(false);
        return;
      }
      if (status.geminiConfigured && !status.liveSocket) {
        const msg =
          'Uzluksiz jonli qo‘ng‘iroq bu serverda mavjud emas. Agentlar bilan pastdagi mikrofon tugmasi yoki yozish orqali gaplashing.';
        setLiveError(msg);
        onNotify(msg);
        setLiveConnecting(false);
        return;
      }
      if (!status.geminiConfigured) {
        const msg =
          'Jonli AI agentlar ishlashi uchun GEMINI_API_KEY sozlanmagan. AI Studio Settings > Secrets bo‘limida GEMINI_API_KEY ni qo‘shing va sahifani yangilang.';
        setLiveError(msg);
        onNotify('GEMINI_API_KEY sozlanmagan.');
        setLiveConnecting(false);
        return;
      }

      const idToken = await user.getIdToken();
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (micErr) {
        const micName = (micErr as { name?: string })?.name || '';
        const msg =
          micName === 'NotAllowedError' || micName === 'PermissionDeniedError'
            ? 'Mikrofonga ruxsat berilmadi. Brauzer manzil satridagi mikrofon belgisidan ruxsat bering yoki pastga yozib gaplashing.'
            : 'Mikrofonni yoqib bo‘lmadi. Qurilma mikrofonini tekshiring.';
        setLiveError(msg);
        onNotify('Mikrofon ruxsati kerak.');
        setLiveConnecting(false);
        return;
      }
      micStreamRef.current = stream;

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      let inputCtx: AudioContext;
      let outputCtx: AudioContext;
      try {
        inputCtx = new AudioCtx({ sampleRate: 16000 });
      } catch {
        inputCtx = new AudioCtx();
      }
      try {
        outputCtx = new AudioCtx({ sampleRate: 24000 });
      } catch {
        outputCtx = new AudioCtx();
      }
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;
      if (inputCtx.state === 'suspended') await inputCtx.resume();
      if (outputCtx.state === 'suspended') await outputCtx.resume();

      acquireLiveSession('agents_view', stopLiveCall);
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${window.location.host}/api/agents/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'init',
            idToken,
            workspaceId,
            mode,
            contextSnapshot,
          }),
        );
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = String(msg.type || '');
        const isBossCall = liveModeRef.current === 'boss';
        if (type === 'ready') {
          setLiveConnecting(false);
          setLiveConnected(true);
          setLiveStatus('listening');
          const modeNow = liveModeRef.current;
          const label =
            modeNow === 'boss'
              ? 'Boshliq'
              : modeNow === 'stats'
                ? 'Malika (ayol ovozi)'
                : modeNow === 'tasks'
                  ? 'Javohir'
                  : modeNow === 'ops'
                    ? 'Aziz'
                    : 'Jonli xona';
          onNotify(`${label} jonli aloqaga ulandi! Bemalol gapiring.`);

          // Start streaming 16kHz PCM microphone audio through silent sink (no echo)
          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          const silentGain = inputCtx.createGain();
          silentGain.gain.value = 0;
          processorRef.current = processor;
          processor.onaudioprocess = (ev) => {
            if (ws.readyState !== WebSocket.OPEN) return;
            const channel = ev.inputBuffer.getChannelData(0);
            const pcmB64 = float32ToPcm16Base64(channel);
            ws.send(JSON.stringify({ type: 'audio', data: pcmB64 }));
          };
          source.connect(processor);
          processor.connect(silentGain);
          silentGain.connect(inputCtx.destination);
        } else if (type === 'speaker') {
          const sp = String(msg.speaker || (isBossCall ? 'boss' : 'ops'));
          if (sp === 'boss' || sp === 'ops' || sp === 'stats' || sp === 'tasks') {
            activeSpeakerRef.current = sp;
            if (sp !== 'boss') setActiveSpeaker(sp);
          }
        } else if (type === 'status') {
          const st = String(msg.status || 'listening');
          if (st === 'thinking') {
            setLiveStatus('thinking');
            activeInputBubbleIdRef.current = null;
          } else if (st === 'listening') {
            if (activeSourcesRef.current.size === 0) {
              setLiveStatus('listening');
            }
            activeOutputBubbleIdRef.current = null;
            activeOutputSpeakerRef.current = null;
          }
        } else if (type === 'inputTranscript' && typeof msg.text === 'string' && msg.text) {
          const chunk = msg.text;
          activeOutputBubbleIdRef.current = null;
          activeOutputSpeakerRef.current = null;
          if (isBossCall) {
            setThreads((prev) => {
              const list = prev.boss;
              const curId = activeInputBubbleIdRef.current;
              if (curId && list.some((e) => e.id === curId)) {
                return {
                  ...prev,
                  boss: list.map((e) => (e.id === curId ? { ...e, text: `${e.text}${chunk}` } : e)),
                };
              }
              const id = `bu_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
              activeInputBubbleIdRef.current = id;
              return { ...prev, boss: [...list, { id, role: 'user', text: chunk }] };
            });
          } else {
            setLiveEntries((prev) => {
              const curId = activeInputBubbleIdRef.current;
              if (curId && prev.some((e) => e.id === curId)) {
                return prev.map((e) => (e.id === curId ? { ...e, text: `${e.text}${chunk}` } : e));
              }
              const id = `lu_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
              activeInputBubbleIdRef.current = id;
              return [...prev, { id, kind: 'user', text: chunk, source: 'call' }];
            });
          }
        } else if (type === 'outputTranscript' && typeof msg.text === 'string' && msg.text) {
          const chunk = msg.text;
          const spRaw = String(msg.speaker || activeSpeakerRef.current || (isBossCall ? 'boss' : 'ops'));
          const sp: AgentKind =
            spRaw === 'boss' || spRaw === 'stats' || spRaw === 'tasks' ? spRaw : 'ops';
          activeInputBubbleIdRef.current = null;
          if (isBossCall) {
            setThreads((prev) => {
              const list = prev.boss;
              const curId = activeOutputBubbleIdRef.current;
              if (curId && list.some((e) => e.id === curId)) {
                return {
                  ...prev,
                  boss: list.map((e) => (e.id === curId ? { ...e, text: `${e.text}${chunk}` } : e)),
                };
              }
              const id = `ba_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
              activeOutputBubbleIdRef.current = id;
              activeOutputSpeakerRef.current = 'boss';
              return { ...prev, boss: [...list, { id, role: 'assistant', text: chunk }] };
            });
          } else {
            setLiveEntries((prev) => {
              const curId = activeOutputBubbleIdRef.current;
              if (
                curId &&
                activeOutputSpeakerRef.current === sp &&
                prev.some((e) => e.id === curId)
              ) {
                return prev.map((e) => (e.id === curId ? { ...e, text: `${e.text}${chunk}` } : e));
              }
              const id = `la_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
              activeOutputBubbleIdRef.current = id;
              activeOutputSpeakerRef.current = sp;
              return [
                ...prev,
                {
                  id,
                  kind: 'agent',
                  speaker: sp,
                  speakerName: LIVE_SPEAKER_META[sp].name,
                  text: chunk,
                  source: 'call',
                },
              ];
            });
          }
        } else if (type === 'audio' && typeof msg.data === 'string' && msg.data) {
          const spRaw = String(msg.speaker || activeSpeakerRef.current || (isBossCall ? 'boss' : 'ops'));
          const sp: AgentKind =
            spRaw === 'boss' || spRaw === 'stats' || spRaw === 'tasks' ? spRaw : 'ops';
          playLivePcmChunk(msg.data, sp);
        } else if (type === 'interrupted') {
          clearScheduledAudio();
          activeOutputBubbleIdRef.current = null;
          activeOutputSpeakerRef.current = null;
          setLiveStatus('listening');
        } else if (type === 'action' && msg.action && typeof msg.action === 'object') {
          const act = msg.action as PendingFinanceAction;
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : act.id;
          if (handledLiveActionIdsRef.current.has(actionId)) return;
          handledLiveActionIdsRef.current.add(actionId);
          const sp = activeSpeakerRef.current || (isBossCall ? 'boss' : 'ops');
          const summaryText =
            act.type === 'order'
              ? `Buyurtma tayyorlandi: ${act.summary}`
              : act.type === 'cash_in'
                ? `Kirim tayyorlandi: ${act.summary}`
                : `Chiqim tayyorlandi: ${act.summary}`;
          if (isBossCall) {
            setThreads((prev) => ({
              ...prev,
              boss: [
                ...prev.boss,
                { id: `bact_${act.id}`, role: 'assistant', text: summaryText, pendingActions: [act] },
              ],
            }));
          } else {
            setLiveEntries((prev) => [
              ...prev,
              {
                id: `lact_${act.id}`,
                kind: 'agent',
                speaker: sp,
                speakerName: LIVE_SPEAKER_META[sp].name,
                text: summaryText,
                pendingActions: [act],
                source: 'call',
              },
            ]);
          }
          if (autoExecuteRef.current) {
            void confirmFinanceRef.current(act);
          }
        } else if (type === 'task' && msg.task && typeof msg.task === 'object') {
          const task = msg.task as PendingTaskAction;
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : task.id;
          if (handledLiveActionIdsRef.current.has(actionId)) return;
          handledLiveActionIdsRef.current.add(actionId);
          if (isBossCall) {
            setThreads((prev) => ({
              ...prev,
              boss: [
                ...prev.boss,
                {
                  id: `btsk_${task.id}`,
                  role: 'assistant',
                  text: `Yangi vazifa tayyorlandi: ${task.title}`,
                  pendingTasks: [task],
                },
              ],
            }));
          } else {
            setLiveEntries((prev) => [
              ...prev,
              {
                id: `ltsk_${task.id}`,
                kind: 'agent',
                speaker: 'tasks',
                speakerName: LIVE_SPEAKER_META.tasks.name,
                text: `Yangi vazifa tayyorlandi: ${task.title}`,
                pendingTasks: [task],
                source: 'call',
              },
            ]);
          }
          if (autoExecuteRef.current) {
            void confirmTaskRef.current(task);
          }
        } else if (type === 'entity' && msg.entity && typeof msg.entity === 'object') {
          const ent = msg.entity as PendingEntityAction;
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : ent.id;
          if (handledLiveActionIdsRef.current.has(actionId)) return;
          handledLiveActionIdsRef.current.add(actionId);
          const kindLabel =
            ent.kind === 't' ? 'Ta’minotchi' : ent.kind === 'x' ? 'Xodim' : ent.kind === 'p' ? 'Mahsulot' : ent.kind === 'as' ? 'Asset' : ent.kind === 'ak' ? 'Aksessuar' : 'Klent';
          if (isBossCall) {
            setThreads((prev) => ({
              ...prev,
              boss: [
                ...prev.boss,
                {
                  id: `bent_${ent.id}`,
                  role: 'assistant',
                  text: `Yangi ${kindLabel.toLowerCase()} tayyorlandi: ${ent.name}`,
                  pendingEntities: [ent],
                },
              ],
            }));
          } else {
            setLiveEntries((prev) => [
              ...prev,
              {
                id: `lent_${ent.id}`,
                kind: 'agent',
                speaker: activeSpeakerRef.current || 'ops',
                speakerName: LIVE_SPEAKER_META[activeSpeakerRef.current || 'ops'].name,
                text: `Yangi ${kindLabel.toLowerCase()} tayyorlandi: ${ent.name}`,
                pendingEntities: [ent],
                source: 'call',
              },
            ]);
          }
          if (autoExecuteRef.current) {
            void confirmEntityRef.current(ent);
          }
        } else if (type === 'debtAction' && msg.debtAction && typeof msg.debtAction === 'object') {
          const debt = msg.debtAction as PendingDebtAction;
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : debt.id;
          if (handledLiveActionIdsRef.current.has(actionId)) return;
          handledLiveActionIdsRef.current.add(actionId);
          const targetWord =
            debt.targetKind === 't' ? 'Ta’minotchi' : debt.targetKind === 'x' ? 'Xodim' : 'Mijoz';
          const summaryText = `${targetWord} ${debt.customerName}: ${debt.direction === 'debt_pay' ? '−' : '+'}${fmt(debt.amount)} ${debt.currency} (Balans/Qarz)`;
          if (isBossCall) {
            setThreads((prev) => ({
              ...prev,
              boss: [
                ...prev.boss,
                { id: `bdebt_${debt.id}`, role: 'assistant', text: summaryText, pendingDebtActions: [debt] },
              ],
            }));
          } else {
            setLiveEntries((prev) => [
              ...prev,
              {
                id: `ldebt_${debt.id}`,
                kind: 'agent',
                speaker: activeSpeakerRef.current || 'ops',
                speakerName: LIVE_SPEAKER_META[activeSpeakerRef.current || 'ops'].name,
                text: summaryText,
                pendingDebtActions: [debt],
                source: 'call',
              },
            ]);
          }
          if (autoExecuteRef.current) {
            void confirmDebtRef.current(debt);
          }
        } else if (
          (type === 'workerEntry' && msg.entry) ||
          (type === 'brakAction' && msg.brak) ||
          (type === 'saleAction' && msg.sale) ||
          (type === 'inventoryAction' && msg.inventory) ||
          (type === 'manageSaleAction' && msg.manageSale) ||
          (type === 'manageOrderAction' && msg.manageOrder) ||
          (type === 'internalChatAction' && msg.internalChat) ||
          (type === 'manageOp' && msg.manageOp)
        ) {
          const actionId = String(msg.actionId || `${type}_${Date.now()}`);
          if (handledLiveActionIdsRef.current.has(actionId)) return;
          handledLiveActionIdsRef.current.add(actionId);
          const pushLiveNote = (text: string, isErr = false) => {
            if (isBossCall) {
              setThreads((prev) => ({
                ...prev,
                boss: [...prev.boss, { id: `bop_${actionId}_${isErr ? 'e' : 'ok'}`, role: 'assistant', text, error: isErr }],
              }));
            } else {
              setLiveEntries((prev) => [
                ...prev,
                {
                  id: `lop_${actionId}_${isErr ? 'e' : 'ok'}`,
                  kind: isErr ? 'error' : 'agent',
                  speaker: activeSpeakerRef.current || 'ops',
                  speakerName: LIVE_SPEAKER_META[activeSpeakerRef.current || 'ops'].name,
                  text,
                  source: 'call',
                },
              ]);
            }
          };
          const runner: Promise<string> =
            type === 'workerEntry'
              ? executeWorkerEntryAction(msg.entry as PendingWorkerEntryAction, recordsRef.current, onSaveRef.current)
              : type === 'brakAction'
                ? executeBrakAction(msg.brak as PendingBrakAction, recordsRef.current, onSaveRef.current)
                : type === 'saleAction'
                  ? executeSaleAction(msg.sale as PendingSaleAction, recordsRef.current, onSaveRef.current)
                  : type === 'inventoryAction'
                    ? executeInventoryAction(msg.inventory as PendingInventoryAction, recordsRef.current, onSaveRef.current)
                    : type === 'manageSaleAction'
                      ? executeManageSaleAction(msg.manageSale as PendingManageSaleAction, recordsRef.current, onSaveRef.current)
                      : type === 'manageOrderAction'
                        ? executeManageOrderAction(msg.manageOrder as PendingManageOrderAction, recordsRef.current, onSaveRef.current)
                        : type === 'internalChatAction'
                          ? executeInternalChatAction(
                              msg.internalChat as PendingInternalChatAction,
                              recordsRef.current,
                              { workspaceId, workerToken: null },
                            ).then((res) => {
                              onUiCommand?.('open_chat');
                              return res.summary;
                            })
                          : executeManageOpAction(msg.manageOp as PendingManageOpAction, recordsRef.current, onSaveRef.current);
          void runner
            .then((note) => {
              onNotify(`✅ ${note}`);
              pushLiveNote(`✅ ${note}`, false);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: true, verified: true, message: note, afterSnapshot: buildBusinessSnapshot(recordsRef.current, workspaceName) }));
              }
            })
            .catch((err) => {
              const errMsg = err instanceof Error ? err.message : 'Amalni bajarib bo‘lmadi.';
              onNotify(`❌ ${errMsg}`);
              pushLiveNote(`⚠️ Kiritib bo‘lmadi: ${errMsg}`, true);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: false, verified: false, error: errMsg }));
              }
            });
        } else if (type === 'lookupRequest') {
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : '';
          const res = searchAllBusinessRecords(
            recordsRef.current,
            String(msg.query || ''),
            typeof msg.targetKind === 'string' ? msg.targetKind : undefined,
          );
          if (actionId && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: true, verified: true, message: JSON.stringify(res) }));
          }
        } else if (type === 'telegramResult') {
          const ok = Boolean(msg.ok);
          const note = ok
            ? `Telegram Botdan yuborildi: ${String(msg.text || '').slice(0, 120)}`
            : `Telegram Bot xatosi: ${String(msg.error || 'ulanmagan')}`;
          onNotify(note);
          if (isBossCall) {
            setThreads((prev) => ({
              ...prev,
              boss: [
                ...prev.boss,
                { id: `btg_${Date.now()}`, role: 'assistant', text: note, error: !ok },
              ],
            }));
          } else {
            setLiveEntries((prev) => [
              ...prev,
              {
                id: `ltg_${Date.now()}`,
                kind: ok ? 'agent' : 'error',
                speaker: 'boss',
                speakerName: 'Boshliq',
                text: note,
                source: 'call',
              },
            ]);
          }
        } else if (type === 'error') {
          const errText = String(msg.error || 'Jonli aloqada xatolik.');
          setLiveError(errText);
          if (isBossCall) {
            setThreads((prev) => ({
              ...prev,
              boss: [...prev.boss, { id: `berr_${Date.now()}`, role: 'assistant', text: errText, error: true }],
            }));
          } else {
            setLiveEntries((prev) => [
              ...prev,
              { id: `lerr_${Date.now()}`, kind: 'error', text: errText },
            ]);
          }
          onNotify(errText);
          stopLiveCall();
        } else if (type === 'closed') {
          stopLiveCall();
        }
      };

      ws.onerror = () => {
        const errText = 'Jonli serverga ulanib bo‘lmadi.';
        setLiveError(errText);
        stopLiveCall();
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          stopLiveCall();
        }
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Mikrofon yoki jonli ulanish xatosi.';
      setLiveError(msg);
      onNotify(msg);
      stopLiveCall();
    }
  };

  const sendToLiveRoundtable = async (opts: {
    text?: string;
    audioBase64?: string;
    audioMime?: string;
    label?: string;
    continueDiscussion?: boolean;
  }) => {
    const cleanText = (opts.text || '').trim();
    if (!cleanText && !opts.audioBase64 && !opts.continueDiscussion) return;
    setLiveError(null);

    // If live voice call is active and user typed text, send straight into the open live stream
    if (
      liveConnected &&
      wsRef.current &&
      wsRef.current.readyState === WebSocket.OPEN &&
      cleanText &&
      !opts.audioBase64 &&
      !opts.continueDiscussion
    ) {
      activeInputBubbleIdRef.current = null;
      activeOutputBubbleIdRef.current = null;
      setLiveEntries((prev) => [
        ...prev,
        { id: `lu_${Date.now()}`, kind: 'user', text: cleanText, source: 'call' },
      ]);
      wsRef.current.send(JSON.stringify({ type: 'text', text: cleanText }));
      setDraft('');
      return;
    }

    const userText =
      cleanText ||
      opts.label ||
      (opts.continueDiscussion ? '💬 Agentlar o‘zaro muhokamani davom ettirsin' : '🎤 Ovozli buyruq');

    const history = liveEntries
      .filter((e) => e.kind !== 'error' && e.text.trim())
      .slice(-14)
      .map((e) => ({
        speaker: e.kind === 'user' ? 'Owner' : e.speakerName || LIVE_SPEAKER_META[e.speaker || 'ops'].name,
        text: e.transcript || e.text,
      }));

    setLiveEntries((prev) => [
      ...prev,
      { id: `ru_${Date.now()}`, kind: 'user', text: userText, source: 'roundtable' },
    ]);
    setDraft('');
    setPendingMedia(null);
    setBusy(true);
    setLiveStatus('thinking');

    try {
      const res = await callLiveRoundtableApi({
        workspaceId,
        message: cleanText,
        audioBase64: opts.audioBase64,
        audioMime: opts.audioMime,
        continueDiscussion: opts.continueDiscussion,
        history,
        contextSnapshot,
      });

      const turns: RoundtableTurn[] =
        res.turns.length > 0
          ? res.turns
          : [
              {
                speaker: 'ops',
                name: AGENT_PERSONA_UI.ops.name,
                text: 'Tushundim, ma’lumotlarni tekshirdim.',
              },
            ];

      const ttsTurns = turns.map((t) => ({ speaker: t.speaker, text: t.text }));
      const stamp = Date.now();
      const newEntries: LiveEntry[] = turns.map((t, idx) => {
        const isLast = idx === turns.length - 1;
        return {
          id: `rt_${stamp}_${idx}`,
          kind: 'agent',
          speaker: t.speaker,
          speakerName: t.name || AGENT_PERSONA_UI[t.speaker].name,
          replyingTo: t.replyingTo || undefined,
          text: t.text,
          transcript: idx === 0 && res.transcript ? res.transcript : undefined,
          source: 'roundtable',
          highlights: isLast && res.highlights.length > 0 ? res.highlights : undefined,
          pendingActions: isLast && res.pendingActions.length > 0 ? res.pendingActions : undefined,
          pendingEntities: isLast && res.pendingEntities.length > 0 ? res.pendingEntities : undefined,
          pendingDebtActions:
            isLast && res.pendingDebtActions && res.pendingDebtActions.length > 0
              ? res.pendingDebtActions
              : undefined,
          pendingTasks: isLast && res.pendingTasks.length > 0 ? res.pendingTasks : undefined,
          presentation: isLast ? res.presentation : undefined,
          ttsTurns: isLast ? ttsTurns : undefined,
        };
      });

      setLiveEntries((prev) => [...prev, ...newEntries]);
      const lastTurn = turns[turns.length - 1];
      setActiveSpeaker(lastTurn.speaker);

      if (autoExecuteRef.current) {
        for (const ent of res.pendingEntities) {
          await confirmEntityRef.current(ent);
        }
        for (const d of res.pendingDebtActions || []) {
          await confirmDebtRef.current(d);
        }
        for (const act of res.pendingActions) {
          await confirmFinanceRef.current(act);
        }
        for (const t of res.pendingTasks) {
          await confirmTaskRef.current(t);
        }
      }

      if (autoTts && !liveConnected && newEntries.length > 0) {
        const lastId = newEntries[newEntries.length - 1].id;
        void playRoundtableTts(lastId, ttsTurns);
      } else {
        setLiveStatus(liveConnected ? 'listening' : 'idle');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Jonli agentlar bilan bog‘lanib bo‘lmadi.';
      setLiveError(msg);
      setLiveEntries((prev) => [
        ...prev,
        { id: `re_${Date.now()}`, kind: 'error', text: msg },
      ]);
      setLiveStatus(liveConnected ? 'listening' : 'idle');
    } finally {
      setBusy(false);
    }
  };

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onNotify('Nusxa olindi!');
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    } catch {
      onNotify('Nusxa olib bo‘lmadi.');
    }
  };

  const loadGmailInbox = async (query = 'in:inbox', tokenOverride?: string) => {
    const token = tokenOverride || getWorkspaceAccessToken();
    if (!token) {
      setGmailConnected(false);
      setGmailError('Avval «Gmail ulash» tugmasini bosib ruxsat bering.');
      return [];
    }
    setGmailBusy(true);
    setGmailError(null);
    try {
      const items = await fetchGmailMessages(token, query, 8);
      setGmailMessages(items);
      setGmailConnected(true);
      setGmailPanelOpen(true);
      return items;
    } catch (err) {
      if (err instanceof GmailAuthError) {
        setGmailConnected(false);
      }
      const msg = err instanceof Error ? err.message : 'Gmail xatlarini o‘qib bo‘lmadi.';
      setGmailError(msg);
      return [];
    } finally {
      setGmailBusy(false);
    }
  };

  const handleConnectGmail = async () => {
    setGmailBusy(true);
    setGmailError(null);
    try {
      const { user, accessToken } = await connectGoogleWorkspace();
      setGmailConnected(true);
      setGmailEmail(user.email || '');
      onNotify('Gmail ulandi! Xatlar yuklanmoqda...');
      await loadGmailInbox('in:inbox', accessToken);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gmail ulanmadi. Qayta urinib ko‘ring.';
      setGmailError(msg);
      onNotify('Gmail ulanmadi.');
    } finally {
      setGmailBusy(false);
    }
  };

  const handleConfirmSendEmail = async () => {
    if (!confirmEmailModal || sendingEmail) return;
    const token = getWorkspaceAccessToken();
    if (!token) {
      setGmailConnected(false);
      setGmailError('Gmail ruxsati eskirgan. «Gmail ulash» tugmasini bosib qayta ruxsat bering.');
      setConfirmEmailModal(null);
      return;
    }
    setSendingEmail(true);
    setGmailError(null);
    try {
      await sendGmailMessage(token, {
        to: confirmEmailModal.to,
        subject: confirmEmailModal.subject,
        body: confirmEmailModal.body,
      });
      setSentEmailIds((prev) => ({ ...prev, [confirmEmailModal.id]: true }));
      onNotify(`Xat Gmail’dan yuborildi: ${confirmEmailModal.to}`);
      setConfirmEmailModal(null);
    } catch (err) {
      if (err instanceof GmailAuthError) {
        setGmailConnected(false);
      }
      const msg = err instanceof Error ? err.message : 'Xat yuborilmadi.';
      setGmailError(msg);
      onNotify(msg);
    } finally {
      setSendingEmail(false);
    }
  };

  const handleDetectTelegramChat = async () => {
    setTgBusy(true);
    setTgError(null);
    try {
      const detected = await detectTelegramChatApi();
      setTgStatus((prev) => ({ ...prev, chatId: detected.chatId }));
      onNotify(
        `Telegram chat ulandi: ${detected.firstName || detected.username || detected.chatId}`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Telegram chat topilmadi.';
      setTgError(msg);
      onNotify(msg);
    } finally {
      setTgBusy(false);
    }
  };

  const handleSendTelegramBot = async (id: string, text: string, chatId?: string) => {
    setTgBusy(true);
    setTgError(null);
    try {
      const res = await sendTelegramBotApi(text, chatId || tgStatus.chatId || undefined);
      setSentTgBotIds((prev) => ({ ...prev, [id]: true }));
      if (res.chatId && !tgStatus.chatId) {
        setTgStatus((prev) => ({ ...prev, chatId: res.chatId }));
      }
      onNotify('Telegram Botdan xabar yuborildi!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Telegram xabar yuborilmadi.';
      setTgError(msg);
      onNotify(msg);
    } finally {
      setTgBusy(false);
    }
  };

  const sendToAgent = async (opts: {
    text?: string;
    audioBase64?: string;
    audioMime?: string;
    mediaBase64?: string;
    mediaMime?: string;
    mediaName?: string;
    mediaType?: 'image' | 'video' | 'document';
    label?: string;
  }) => {
    if (tab === 'live') {
      await sendToLiveRoundtable({
        text: opts.text,
        audioBase64: opts.audioBase64,
        audioMime: opts.audioMime,
        label: opts.label,
      });
      return;
    }

    const cleanText = (opts.text || '').trim();
    if (!cleanText && !opts.audioBase64 && !opts.mediaBase64) return;
    const currentAgent = agent;

    // If Boshliq live voice call is open and user typed text, pipe straight into the open WS stream
    if (
      currentAgent === 'boss' &&
      liveConnected &&
      liveModeRef.current === 'boss' &&
      wsRef.current &&
      wsRef.current.readyState === WebSocket.OPEN &&
      cleanText &&
      !opts.audioBase64 &&
      !opts.mediaBase64
    ) {
      activeInputBubbleIdRef.current = null;
      activeOutputBubbleIdRef.current = null;
      setThreads((prev) => ({
        ...prev,
        boss: [...prev.boss, { id: `bu_${Date.now()}`, role: 'user', text: cleanText }],
      }));
      wsRef.current.send(JSON.stringify({ type: 'text', text: cleanText }));
      setDraft('');
      return;
    }

    const userMsg: AgentMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: cleanText || opts.label || (opts.mediaName ? `📎 ${opts.mediaName}` : '🎤 Ovozli xabar'),
    };
    const history = threads[currentAgent].slice(-6).map((m) => ({
      role: m.role,
      text: m.transcript || m.text,
    }));

    setThreads((prev) => ({
      ...prev,
      [currentAgent]: [...prev[currentAgent], userMsg],
    }));
    setDraft('');
    setPendingMedia(null);
    setBusy(true);

    try {
      const res = await callAgentApi({
        workspaceId,
        agent: currentAgent,
        message: cleanText,
        audioBase64: opts.audioBase64,
        audioMime: opts.audioMime,
        mediaBase64: opts.mediaBase64,
        mediaMime: opts.mediaMime,
        mediaName: opts.mediaName,
        mediaType: opts.mediaType,
        history,
        contextSnapshot,
        gmailContext: currentAgent === 'boss' && gmailMessages.length > 0 ? gmailMessages : undefined,
        codeFilePath: currentAgent === 'boss' && selectedCodeFile ? selectedCodeFile : undefined,
      });
      const aiMsgId = `a_${Date.now()}`;
      const aiMsg: AgentMessage = {
        id: aiMsgId,
        role: 'assistant',
        text: res.reply,
        transcript: res.transcript || undefined,
        pendingActions: res.pendingActions,
        pendingEntities: res.pendingEntities,
        pendingDebtActions: res.pendingDebtActions,
        highlights: res.highlights,
        pendingTasks: res.pendingTasks,
        presentation: res.presentation,
        emailDrafts: res.emailDrafts,
        smsDrafts: res.smsDrafts,
        telegramDrafts: res.telegramDrafts,
        telegramBotMessages: res.telegramBotMessages,
        codeChanges: res.codeChanges,
        aiStudioPrompt: res.aiStudioPrompt,
      };
      setThreads((prev) => ({
        ...prev,
        [currentAgent]: [...prev[currentAgent], aiMsg],
      }));

      // Auto-execute entity/debt/finance/task/bot actions when Avto mode is ON
      if (autoExecuteRef.current) {
        for (const ent of res.pendingEntities) {
          await confirmEntityRef.current(ent);
        }
        for (const d of res.pendingDebtActions) {
          await confirmDebtRef.current(d);
        }
        for (const act of res.pendingActions) {
          await confirmFinanceRef.current(act);
        }
        for (const t of res.pendingTasks) {
          await confirmTaskRef.current(t);
        }
        if (tgStatus.configured && tgStatus.chatId) {
          for (const bm of res.telegramBotMessages) {
            await handleSendTelegramBot(bm.id, bm.text, bm.chatId);
          }
        }
      }

      if (res.uiCommand && onUiCommand) {
        onUiCommand(res.uiCommand);
      }

      // If Boshliq requests reading real Gmail messages, fetch them directly via client OAuth token
      if (currentAgent === 'boss' && res.emailQuery) {
        if (getWorkspaceAccessToken()) {
          await loadGmailInbox(res.emailQuery);
        } else {
          setGmailError('Gmail xatlarini o‘qish uchun tepadan «Gmail ulash» tugmasini bosing.');
        }
      }

      // Distinct natural voice reply for EVERY agent when Ovozli is ON and no live call is active
      if (autoTts && !liveConnected && res.reply.trim()) {
        void playRoundtableTts(aiMsgId, [{ speaker: currentAgent, text: res.reply }]);
      }
    } catch (err) {
      const errMsg: AgentMessage = {
        id: `e_${Date.now()}`,
        role: 'assistant',
        text: err instanceof Error ? err.message : 'Agent bilan bog‘lanib bo‘lmadi.',
        error: true,
      };
      setThreads((prev) => ({
        ...prev,
        [currentAgent]: [...prev[currentAgent], errMsg],
      }));
    } finally {
      setBusy(false);
    }
  };

  const handleMediaFile = async (
    file: File | undefined,
    type: 'image' | 'video' | 'document',
  ) => {
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      onNotify('Fayl juda katta (maks 12 MB).');
      return;
    }
    try {
      const base64 = await blobToBase64(file);
      setPendingMedia({
        base64,
        mime: file.type || (type === 'image' ? 'image/jpeg' : type === 'video' ? 'video/mp4' : 'application/pdf'),
        name: file.name,
        type,
      });
    } catch {
      onNotify('Faylni o‘qib bo‘lmadi.');
    }
  };

  const startRecording = async () => {
    if (recording || busy) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onNotify('Bu qurilmada ovoz yozish qo‘llab-quvvatlanmaydi.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime =
        ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) =>
          MediaRecorder.isTypeSupported(m),
        ) || '';
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      cancelRef.current = false;
      startRef.current = Date.now();
      setRecSec(0);
      setRecording(true);
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (timerRef.current) clearInterval(timerRef.current);
        setRecording(false);
        const dur = Math.max(1, Math.round((Date.now() - startRef.current) / 1000));
        if (cancelRef.current || chunksRef.current.length === 0) return;
        const rawMime = (rec.mimeType || mime || 'audio/webm').split(';')[0];
        const blob = new Blob(chunksRef.current, { type: rawMime });
        if (blob.size > 6 * 1024 * 1024) {
          onNotify('Ovozli xabar juda katta (maks 6 MB).');
          return;
        }
        try {
          const b64 = await blobToBase64(blob);
          await sendToAgent({
            audioBase64: b64,
            audioMime: rawMime,
            label: `🎤 Ovozli buyruq (${dur} s)`,
          });
        } catch {
          onNotify('Ovozli xabarni yuborib bo‘lmadi.');
        }
      };
      recRef.current = rec;
      rec.start();
      timerRef.current = setInterval(() => {
        setRecSec(Math.floor((Date.now() - startRef.current) / 1000));
      }, 250);
    } catch {
      onNotify('Mikrofonga ruxsat berilmadi.');
    }
  };

  const stopRecording = (cancel: boolean) => {
    cancelRef.current = cancel;
    if (recRef.current && recRef.current.state !== 'inactive') {
      recRef.current.stop();
    }
  };

  const confirmFinanceAction = async (act: PendingFinanceAction) => {
    if (confirmedIds[act.id]) return;
    try {
      const note = await executeFinanceAction(act, recordsRef.current, onSaveRef.current);
      onNotify(`✅ ${note}`);
      setConfirmedIds((prev) => ({ ...prev, [act.id]: true }));
      setFailedActionErrors((prev) => {
        const next = { ...prev };
        delete next[act.id];
        return next;
      });
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'clientToolResult',
            actionId: act.id,
            ok: true,
            verified: true,
            message: note,
            afterSnapshot: buildBusinessSnapshot(recordsRef.current, workspaceName),
          }),
        );
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Saqlashda xatolik';
      setFailedActionErrors((prev) => ({ ...prev, [act.id]: errMsg }));
      onNotify(`❌ ${errMsg}`);
      setThreads((prev) => ({
        ...prev,
        [agent]: [
          ...prev[agent],
          { id: `err_${act.id}_${Date.now()}`, role: 'assistant', text: `⚠️ Kiritib bo‘lmadi: ${errMsg}`, error: true },
        ],
      }));
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'clientToolResult', actionId: act.id, ok: false, verified: false, error: errMsg }),
        );
      }
    }
  };

  const confirmTaskAction = async (task: PendingTaskAction) => {
    if (confirmedIds[task.id]) return;
    try {
      const doc = records.find((r) => r.id === 'todo') ?? { id: 'todo', k: 'l', n: '', ph: '', ops: [] };
      const label = [
        task.title,
        task.workerName ? `(Xodim: ${task.workerName})` : '',
        task.due ? `· ${task.due}` : '',
      ]
        .filter(Boolean)
        .join(' ');
      await onSaveRecord('todo', {
        k: 'l',
        ops: [...getOps(doc), { n: label, done: false }],
        at: Date.now(),
      });
      setConfirmedIds((prev) => ({ ...prev, [task.id]: true }));
      onNotify('Vazifa ro‘yxatga qo‘shildi!');
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'clientToolResult', actionId: task.id, ok: true, verified: true, message: label }),
        );
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Vazifa saqlanmadi';
      setFailedActionErrors((prev) => ({ ...prev, [task.id]: errMsg }));
      onNotify(`❌ ${errMsg}`);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'clientToolResult', actionId: task.id, ok: false, verified: false, error: errMsg }),
        );
      }
    }
  };

  const confirmEntityAction = async (ent: PendingEntityAction) => {
    if (confirmedIds[ent.id]) return;
    try {
      const note = await executeEntityAction(ent, records, onSaveRecord);
      setConfirmedIds((prev) => ({ ...prev, [ent.id]: true }));
      onNotify(note);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'clientToolResult',
            actionId: ent.id,
            ok: true,
            verified: true,
            message: note,
            afterSnapshot: contextSnapshot,
          }),
        );
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Yangi yozuv saqlanmadi';
      setFailedActionErrors((prev) => ({ ...prev, [ent.id]: errMsg }));
      onNotify(`❌ ${errMsg}`);
      setThreads((prev) => ({
        ...prev,
        [agent]: [
          ...prev[agent],
          { id: `err_${ent.id}_${Date.now()}`, role: 'assistant', text: `⚠️ Qo‘shib bo‘lmadi: ${errMsg}`, error: true },
        ],
      }));
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'clientToolResult', actionId: ent.id, ok: false, verified: false, error: errMsg }),
        );
      }
    }
  };

  const confirmDebtAction = async (debt: PendingDebtAction) => {
    if (confirmedIds[debt.id]) return;
    try {
      const note = await executeDebtAction(debt, recordsRef.current, onSaveRef.current);
      setConfirmedIds((prev) => ({ ...prev, [debt.id]: true }));
      setFailedActionErrors((prev) => {
        const next = { ...prev };
        delete next[debt.id];
        return next;
      });
      onNotify(`✅ ${note}`);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'clientToolResult',
            actionId: debt.id,
            ok: true,
            verified: true,
            message: note,
            afterSnapshot: buildBusinessSnapshot(recordsRef.current, workspaceName),
          }),
        );
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Balans/qarz yangilanmadi';
      setFailedActionErrors((prev) => ({ ...prev, [debt.id]: errMsg }));
      onNotify(`❌ ${errMsg}`);
      setThreads((prev) => ({
        ...prev,
        [agent]: [
          ...prev[agent],
          { id: `err_${debt.id}_${Date.now()}`, role: 'assistant', text: `⚠️ Balans yangilanmadi: ${errMsg}`, error: true },
        ],
      }));
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'clientToolResult', actionId: debt.id, ok: false, verified: false, error: errMsg }),
        );
      }
    }
  };

  const autoBriefRanRef = useRef(false);
  const runBriefingIntoLive = async (silent = false) => {
    if (busy) return;
    setBusy(true);
    if (!silent) setLiveError(null);
    try {
      const res = await fetchTeamBriefingApi({ workspaceId, contextSnapshot });
      const stamp = Date.now();
      const ttsTurns = res.dialogue.slice(0, 6).map((d) => ({ speaker: d.speaker, text: d.text }));
      const readyDeck = res.presentation || buildLiveStatsDeck(records, workspaceName);
      const entries: LiveEntry[] = res.dialogue.map((d, idx) => ({
        id: `brf_${stamp}_${idx}`,
        kind: 'agent',
        speaker: d.speaker,
        speakerName: d.name,
        text: d.text,
        source: 'roundtable',
        highlights: idx === res.dialogue.length - 1 ? res.highlights : undefined,
        pendingActions: idx === res.dialogue.length - 1 ? res.recommendedActions : undefined,
        pendingEntities: idx === res.dialogue.length - 1 ? res.recommendedEntities : undefined,
        pendingTasks: idx === res.dialogue.length - 1 ? res.recommendedTasks : undefined,
        presentation: idx === res.dialogue.length - 1 ? readyDeck : undefined,
        ttsTurns: idx === res.dialogue.length - 1 ? ttsTurns : undefined,
      }));
      setLiveEntries((prev) => [...prev, ...entries]);
      if (!silent && autoTts && entries.length > 0 && ttsTurns.length > 0) {
        void playRoundtableTts(entries[entries.length - 1].id, ttsTurns);
      }
      if (!silent) {
        onNotify(res.headline || 'Boshliq va jamoa majlisi tayyor!');
      }
    } catch (err) {
      if (!silent) {
        const msg = err instanceof Error ? err.message : 'Ichki majlis yuklanmadi.';
        setLiveError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (autoBriefRanRef.current) return;
    if (!workspaceId || records.length === 0 || liveEntries.length > 0) return;
    autoBriefRanRef.current = true;
    const t = setTimeout(() => {
      void runBriefingIntoLive(true);
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, records.length]);

  confirmFinanceRef.current = confirmFinanceAction;
  confirmTaskRef.current = confirmTaskAction;
  confirmEntityRef.current = confirmEntityAction;
  confirmDebtRef.current = confirmDebtAction;

  const meta = AGENT_META[agent];
  const statusLabel =
    liveStatus === 'speaking'
      ? 'Gapirmoqda'
      : liveStatus === 'thinking'
        ? 'O‘ylamoqda'
        : liveStatus === 'listening'
          ? 'Tinglamoqda'
          : 'Tayyor';

  return (
    <div className="flex flex-col" style={{ height: 'calc(100dvh - 155px)', minHeight: 450 }}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
        <button type="button" onClick={onBack}>← Orqaga</button>
        <div className="flex items-center gap-1.5 font-extrabold text-[15.5px]">
          {tab === 'boss' ? (
            <Crown className="w-4 h-4 text-[#f43f5e]" />
          ) : tab === 'live' ? (
            <Radio className={`w-4 h-4 ${liveConnected ? 'text-[#10b981] animate-pulse' : 'text-[var(--main)]'}`} />
          ) : (
            <Sparkles className="w-4 h-4 text-[var(--main)]" />
          )}
          {tab === 'boss' ? 'Agentlar Boshlig‘i' : tab === 'live' ? 'Jonli AI Agentlar' : 'Agentlar'}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            className="bare rounded-xl px-2 py-1.5 text-[11px] font-bold flex items-center gap-1"
            style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }}
            onClick={() => setWsModalOpen(true)}
            title="Google Forms, Slides va Keep"
          >
            <FileText className="w-3.5 h-3.5 text-[#6a35e8]" />
            Google
          </button>
          {onOpenScanner && (
            <button
              type="button"
              className="bare rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-white flex items-center gap-1"
              style={{ background: 'linear-gradient(135deg, #6a35e8, #2f6fe0)' }}
              onClick={onOpenScanner}
              title="Kamera / Skaner"
            >
              <Camera className="w-3.5 h-3.5" />
              Skaner
            </button>
          )}
        </div>
      </div>

      {/* 5-Tab Switcher: Boshliq + Jonli Xona + 3 Agent */}
      <div className="grid grid-cols-5 gap-1 mb-2 shrink-0">
        <button
          type="button"
          className={`bare rounded-xl px-1 py-2 flex flex-col items-center gap-1 text-[10px] font-bold transition relative ${
            tab === 'boss' ? 'text-white' : 'text-[var(--ink)]'
          }`}
          style={{
            background:
              tab === 'boss' ? 'linear-gradient(135deg, #f43f5e, #6a35e8)' : 'var(--card)',
            border: `1px solid ${tab === 'boss' ? 'transparent' : 'var(--line)'}`,
          }}
          onClick={() => setTab('boss')}
        >
          {gmailConnected && (
            <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#34d399]" />
          )}
          <Crown className="w-4 h-4" />
          <span className="truncate w-full text-center">Boshliq</span>
        </button>

        <button
          type="button"
          className={`bare rounded-xl px-1 py-2 flex flex-col items-center gap-1 text-[10px] font-bold transition relative ${
            tab === 'live' ? 'text-white' : 'text-[var(--ink)]'
          }`}
          style={{
            background:
              tab === 'live' ? 'linear-gradient(135deg, #6a35e8, #10b981)' : 'var(--card)',
            border: `1px solid ${tab === 'live' ? 'transparent' : 'var(--line)'}`,
          }}
          onClick={() => setTab('live')}
        >
          {liveConnected && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#34d399] animate-ping" />
          )}
          <Radio className="w-4 h-4" />
          <span className="truncate w-full text-center">Jonli</span>
        </button>

        <button
          type="button"
          className={`bare rounded-xl px-1 py-2 flex flex-col items-center gap-1 text-[10px] font-bold transition ${
            tab === 'ops' ? 'text-white' : 'text-[var(--ink)]'
          }`}
          style={{
            background: tab === 'ops' ? 'linear-gradient(135deg, #6a35e8, #2f6fe0)' : 'var(--card)',
            border: `1px solid ${tab === 'ops' ? 'transparent' : 'var(--line)'}`,
          }}
          onClick={() => setTab('ops')}
        >
          <Wallet className="w-4 h-4" />
          <span className="truncate w-full text-center">Kirim</span>
        </button>

        <button
          type="button"
          className={`bare rounded-xl px-1 py-2 flex flex-col items-center gap-1 text-[10px] font-bold transition ${
            tab === 'stats' ? 'text-white' : 'text-[var(--ink)]'
          }`}
          style={{
            background: tab === 'stats' ? 'linear-gradient(135deg, #10b981, #0ea5e9)' : 'var(--card)',
            border: `1px solid ${tab === 'stats' ? 'transparent' : 'var(--line)'}`,
          }}
          onClick={() => setTab('stats')}
        >
          <BarChart3 className="w-4 h-4" />
          <span className="truncate w-full text-center">Tahlil</span>
        </button>

        <button
          type="button"
          className={`bare rounded-xl px-1 py-2 flex flex-col items-center gap-1 text-[10px] font-bold transition ${
            tab === 'tasks' ? 'text-white' : 'text-[var(--ink)]'
          }`}
          style={{
            background: tab === 'tasks' ? 'linear-gradient(135deg, #ec4899, #f59e0b)' : 'var(--card)',
            border: `1px solid ${tab === 'tasks' ? 'transparent' : 'var(--line)'}`,
          }}
          onClick={() => setTab('tasks')}
        >
          <ListTodo className="w-4 h-4" />
          <span className="truncate w-full text-center">Vazifa</span>
        </button>
      </div>

      {/* Boshliq top command bar: Live Voice, Auto, Telegram Bot, Code Reader, Gmail */}
      {tab === 'boss' && (
        <div
          className="rounded-2xl p-2 mb-2 shrink-0 space-y-2"
          style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
        >
          <div className="flex items-center gap-1.5 flex-wrap">
            {liveConnected && liveMode === 'boss' ? (
              <button
                type="button"
                className="bare rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-white flex items-center gap-1"
                style={{ background: '#e11d48' }}
                onClick={stopLiveCall}
              >
                <PhoneOff className="w-3.5 h-3.5" />
                To‘xtatish ({statusLabel})
              </button>
            ) : (
              <button
                type="button"
                className="bare rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-white flex items-center gap-1"
                style={{ background: 'linear-gradient(135deg, #f59e0b, #7c3aed)' }}
                disabled={liveConnecting || liveConnected}
                onClick={() => void startLiveCall('boss')}
              >
                {liveConnecting && liveMode === 'boss' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Phone className="w-3.5 h-3.5" />
                )}
                {liveConnecting && liveMode === 'boss' ? 'Ulanmoqda...' : 'Jonli ovoz'}
              </button>
            )}

            <button
              type="button"
              className="bare rounded-xl px-2 py-1.5 text-[10.5px] font-bold flex items-center gap-1"
              style={{
                background: autoExecute ? 'rgba(245,158,11,0.18)' : 'var(--bg)',
                border: `1px solid ${autoExecute ? '#f59e0b' : 'var(--line)'}`,
                color: autoExecute ? '#f59e0b' : 'var(--mute)',
              }}
              title="Buyruqlarni so‘ramasdan darhol bajarish"
              onClick={() => setAutoExecute((v) => !v)}
            >
              <Zap className="w-3 h-3" />
              {autoExecute ? 'Avto: ON' : 'Avto: OFF'}
            </button>

            <button
              type="button"
              className="bare rounded-xl px-2 py-1.5 text-[10.5px] font-bold flex items-center gap-1"
              style={{
                background: autoTts ? 'rgba(139,92,246,0.18)' : 'var(--bg)',
                border: `1px solid ${autoTts ? '#8b5cf6' : 'var(--line)'}`,
                color: autoTts ? '#a78bfa' : 'var(--mute)',
              }}
              title="Boshliq javoblarini ovozda avtomatik o‘qish"
              onClick={() => {
                if (autoTts) stopTtsPlayback();
                setAutoTts((v) => !v);
              }}
            >
              <Volume2 className="w-3 h-3" />
              {autoTts ? 'Ovozli' : 'Jim'}
            </button>

            {tgStatus.configured ? (
              tgStatus.chatId ? (
                <button
                  type="button"
                  className="bare rounded-xl px-2 py-1.5 text-[10.5px] font-bold flex items-center gap-1"
                  style={{
                    background: 'rgba(14,165,233,0.16)',
                    border: '1px solid #0ea5e9',
                    color: '#38bdf8',
                  }}
                  disabled={tgBusy}
                  onClick={() =>
                    void handleSendTelegramBot(
                      `test_${Date.now()}`,
                      `✅ Daftarim Boshliq ulangan! (${workspaceName})`,
                    )
                  }
                >
                  {tgBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Bot className="w-3 h-3" />}
                  {tgStatus.botUsername ? `@${tgStatus.botUsername}` : 'Bot Test'}
                </button>
              ) : (
                <button
                  type="button"
                  className="bare rounded-xl px-2 py-1.5 text-[10.5px] font-bold flex items-center gap-1 text-white"
                  style={{ background: '#0ea5e9' }}
                  disabled={tgBusy}
                  onClick={() => void handleDetectTelegramChat()}
                >
                  {tgBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Bot className="w-3 h-3" />}
                  Chatni aniqlash
                </button>
              )
            ) : (
              <button
                type="button"
                className="bare rounded-xl px-2 py-1.5 text-[10.5px] font-semibold flex items-center gap-1"
                style={{ background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--mute)' }}
                onClick={() => setTgSetupHint((v) => !v)}
              >
                <Bot className="w-3 h-3 text-[#38bdf8]" />
                TG Bot
              </button>
            )}

            {gmailConnected ? (
              <button
                type="button"
                className="bare rounded-xl px-2 py-1.5 text-[10.5px] font-bold text-white flex items-center gap-1 ml-auto"
                style={{ background: 'linear-gradient(135deg, #10b981, #059669)' }}
                disabled={gmailBusy}
                onClick={() => void loadGmailInbox('in:inbox')}
              >
                {gmailBusy ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RefreshCw className="w-3 h-3" />
                )}
                Gmail ({gmailMessages.length})
              </button>
            ) : (
              <button
                type="button"
                className="bare rounded-xl px-2 py-1.5 text-[10.5px] font-bold text-white flex items-center gap-1 ml-auto"
                style={{ background: 'linear-gradient(135deg, #f43f5e, #6a35e8)' }}
                disabled={gmailBusy}
                onClick={() => void handleConnectGmail()}
              >
                {gmailBusy ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Mail className="w-3 h-3" />
                )}
                Gmail ulash
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <div
              className="flex items-center gap-1 rounded-xl px-2 py-1 flex-1 min-w-[155px]"
              style={{ background: 'var(--bg)', border: '1px solid var(--line)' }}
            >
              <Code2 className="w-3.5 h-3.5 text-[#a78bfa] shrink-0" />
              <select
                value={selectedCodeFile}
                onChange={(e) => setSelectedCodeFile(e.target.value)}
                aria-label="Kod faylini tanlang"
                className="w-full bg-transparent text-[11px] font-medium outline-none text-[var(--ink)]"
                style={{ marginBottom: 0, padding: 0, border: 'none', minHeight: 22 }}
              >
                <option value="">Kod fayli (ixtiyoriy)</option>
                {codeFiles.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="bare rounded-xl px-2 py-1 text-[10.5px] font-semibold flex items-center gap-1"
              style={{ background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)' }}
              onClick={() => setDraft('Qarzi bor mijozga SMS eslatma tayyorla: ')}
            >
              <MessageSquare className="w-3 h-3 text-[#10b981]" />
              SMS
            </button>

            <button
              type="button"
              className="bare rounded-xl px-2 py-1 text-[10.5px] font-semibold flex items-center gap-1"
              style={{ background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)' }}
              onClick={() => setDraft('Menga Telegram Botdan bugungi biznes holati hisobotini yubor')}
            >
              <Send className="w-3 h-3 text-[#38bdf8]" />
              Hisobot
            </button>

            <button
              type="button"
              className="bare rounded-xl px-2 py-1 text-[10.5px] font-semibold flex items-center gap-1"
              style={{ background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)' }}
              onClick={() =>
                setDraft(
                  selectedCodeFile
                    ? `${selectedCodeFile} faylini ko‘rib chiqib, yaxshilash uchun tayyor kod yozib ber: `
                    : 'Saytga quyidagi o‘zgarishni kiritish uchun tayyor kod va AI Studio topshirig‘i yozib ber: ',
                )
              }
            >
              <Sparkles className="w-3 h-3 text-[#a78bfa]" />
              Kod yoz
            </button>
          </div>

          {tgSetupHint && !tgStatus.configured && (
            <div
              className="rounded-xl px-2.5 py-1.5 text-[11px] leading-snug flex items-start justify-between gap-2"
              style={{
                background: 'rgba(14,165,233,0.12)',
                border: '1px solid rgba(14,165,233,0.45)',
                color: '#7dd3fc',
              }}
            >
              <span>
                Telegram Bot ulash: <b>@BotFather</b>’da bot oching → AI Studio <b>Settings → Secrets</b>’ga <b>TELEGRAM_BOT_TOKEN</b> qo‘shing → sahifani yangilab botga <b>Start</b> bosing va <b>Chatni aniqlash</b> tugmasini bosing.
              </span>
              <button type="button" className="bare p-0.5" onClick={() => setTgSetupHint(false)}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {tgError && (
            <div
              className="rounded-xl px-2.5 py-1.5 text-[11px] leading-snug flex items-center justify-between gap-2"
              style={{
                background: 'rgba(244,63,94,0.12)',
                border: '1px solid rgba(244,63,94,0.45)',
                color: '#fb7185',
              }}
            >
              <span>{tgError}</span>
              <button type="button" className="bare p-0.5" onClick={() => setTgError(null)}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {liveError && liveMode === 'boss' && (
            <div
              className="rounded-xl px-2.5 py-1.5 text-[11px] leading-snug flex items-center justify-between gap-2"
              style={{
                background: 'rgba(244,63,94,0.12)',
                border: '1px solid rgba(244,63,94,0.45)',
                color: '#fb7185',
              }}
            >
              <span>{liveError}</span>
              <button type="button" className="bare p-0.5" onClick={() => setLiveError(null)}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {geminiReady === false && (
            <div
              className="rounded-xl px-2.5 py-1.5 text-[11px] leading-snug"
              style={{
                background: 'rgba(245,158,11,0.12)',
                border: '1px solid rgba(245,158,11,0.45)',
                color: '#fbbf24',
              }}
            >
              Jonli AI suhbat uchun AI Studio <b>Settings → Secrets</b> bo‘limiga <b>GEMINI_API_KEY</b> qo‘shing. Gmail ulash va xatlarni ko‘rish hozir ham ishlaydi.
            </div>
          )}

          {gmailError && (
            <div
              className="rounded-xl px-2.5 py-1.5 text-[11px] leading-snug flex items-center justify-between gap-2"
              style={{
                background: 'rgba(244,63,94,0.12)',
                border: '1px solid rgba(244,63,94,0.45)',
                color: '#fb7185',
              }}
            >
              <span>{gmailError}</span>
              <button type="button" className="bare p-0.5" onClick={() => setGmailError(null)}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {gmailPanelOpen && gmailMessages.length > 0 && (
            <div
              className="rounded-xl p-2 space-y-1.5 max-h-[155px] overflow-y-auto"
              style={{ background: 'var(--bg)', border: '1px solid var(--line)' }}
            >
              <div className="flex items-center justify-between">
                <b className="text-[11px] text-[var(--ink)]">Oxirgi Gmail xatlari</b>
                <button
                  type="button"
                  className="bare text-[10.5px] text-[var(--mute)]"
                  onClick={() => setGmailPanelOpen(false)}
                >
                  Yopish
                </button>
              </div>
              {gmailMessages.map((gm) => (
                <div
                  key={gm.id}
                  className="rounded-lg p-2 flex items-start justify-between gap-2"
                  style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
                >
                  <div className="min-w-0 flex-1">
                    <b className="block text-[11.5px] truncate">{gm.subject}</b>
                    <small className="block text-[10px] text-[var(--mute)] truncate">{gm.from}</small>
                    {gm.snippet && (
                      <small className="block text-[10.5px] opacity-80 line-clamp-2 mt-0.5">
                        {gm.snippet}
                      </small>
                    )}
                  </div>
                  <button
                    type="button"
                    className="bare px-2 py-1 rounded-lg text-[10px] font-bold shrink-0"
                    style={{ background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)' }}
                    onClick={() =>
                      void sendToAgent({
                        text: `Quyidagi xatga muloyim javob xati qoralamasini tayyorla. Yuboruvchi: ${gm.from}, Mavzu: ${gm.subject}, Mazmuni: ${gm.snippet}`,
                      })
                    }
                  >
                    Javob
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Jonli Xona top stage: 3 speaking agents + controls */}
      {tab === 'live' && (
        <div
          className="rounded-2xl p-2 mb-2 shrink-0 space-y-2"
          style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
        >
          <div className="grid grid-cols-3 gap-1.5">
            {(['ops', 'stats', 'tasks'] as RoundtableSpeaker[]).map((k) => {
              const p = AGENT_PERSONA_UI[k];
              const isAct = activeSpeaker === k;
              const isSpeaking = isAct && liveStatus === 'speaking';
              const isThinking = isAct && liveStatus === 'thinking';
              return (
                <button
                  key={k}
                  type="button"
                  className="bare rounded-xl px-1.5 py-2 flex flex-col items-center text-center transition"
                  style={{
                    background: isAct ? `${p.color}1a` : 'var(--bg)',
                    border: `1.5px solid ${isAct ? p.color : 'var(--line)'}`,
                    boxShadow: isSpeaking ? `0 0 14px ${p.color}55` : undefined,
                  }}
                  onClick={() => {
                    setActiveSpeaker(k);
                    setLiveSelectedVoice(k);
                  }}
                >
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-white font-extrabold text-[12px] mb-1 ${
                      isSpeaking ? 'animate-pulse' : ''
                    }`}
                    style={{ background: p.bg }}
                  >
                    {p.initials}
                  </div>
                  <b className="text-[11.5px] leading-tight">{p.name}</b>
                  <span
                    className="text-[9.5px] truncate w-full mt-0.5 font-semibold"
                    style={{ color: isSpeaking || isThinking ? p.color : 'var(--mute)' }}
                  >
                    {isSpeaking
                      ? 'Gapirmoqda'
                      : isThinking
                        ? 'O‘ylamoqda'
                        : liveConnected
                          ? 'Tinglamoqda'
                          : p.role}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {([
              { id: 'stats', label: 'Malika · ayol', color: '#10b981' },
              { id: 'ops', label: 'Aziz · yosh erkak', color: '#6a35e8' },
              { id: 'tasks', label: 'Javohir · vazmin', color: '#f59e0b' },
              { id: 'boss', label: 'Boshliq · chuqur', color: '#f43f5e' },
            ] as Array<{ id: AgentKind; label: string; color: string }>).map((v) => {
              const sel = liveSelectedVoice === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  className="bare rounded-lg px-2 py-1 text-[10px] font-bold transition"
                  style={{
                    background: sel ? `${v.color}22` : 'var(--bg)',
                    border: `1px solid ${sel ? v.color : 'var(--line)'}`,
                    color: sel ? v.color : 'var(--mute)',
                  }}
                  onClick={() => {
                    setLiveSelectedVoice(v.id);
                    if (v.id !== 'boss') setActiveSpeaker(v.id);
                  }}
                >
                  {v.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {liveConnected ? (
              <button
                type="button"
                className="bare rounded-xl px-2.5 py-1.5 text-[11.5px] font-bold text-white flex items-center gap-1"
                style={{ background: '#e11d48' }}
                onClick={stopLiveCall}
              >
                <PhoneOff className="w-3.5 h-3.5" />
                To‘xtatish ({statusLabel})
              </button>
            ) : (
              <button
                type="button"
                className="bare rounded-xl px-2.5 py-1.5 text-[11.5px] font-bold text-white flex items-center gap-1"
                style={{ background: 'linear-gradient(135deg, #10b981, #059669)' }}
                disabled={liveConnecting}
                onClick={() => void startLiveCall(liveSelectedVoice)}
              >
                {liveConnecting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Phone className="w-3.5 h-3.5" />
                )}
                {liveConnecting ? 'Ulanmoqda...' : 'Jonli qo‘ng‘iroq'}
              </button>
            )}

            <button
              type="button"
              className="bare rounded-xl px-2 py-1.5 text-[11px] font-bold flex items-center gap-1"
              style={{
                background: 'var(--bg)',
                border: '1px solid var(--line)',
                color: 'var(--ink)',
              }}
              disabled={busy}
              onClick={() => void sendToLiveRoundtable({ continueDiscussion: true })}
            >
              <MessageSquareMore className="w-3.5 h-3.5 text-[var(--main)]" />
              Muhokama
            </button>

            <button
              type="button"
              className="bare rounded-xl px-2 py-1.5 text-[11px] font-bold flex items-center gap-1"
              style={{
                background: 'rgba(16,185,129,0.14)',
                border: '1px solid rgba(16,185,129,0.5)',
                color: '#10b981',
              }}
              disabled={busy}
              onClick={() => void runBriefingIntoLive(false)}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Majlis
            </button>

            <button
              type="button"
              className="bare rounded-xl px-2 py-1.5 text-[11px] font-bold flex items-center gap-1 ml-auto"
              style={{
                background: autoExecute ? 'rgba(245,158,11,0.18)' : 'var(--bg)',
                border: `1px solid ${autoExecute ? '#f59e0b' : 'var(--line)'}`,
                color: autoExecute ? '#f59e0b' : 'var(--mute)',
              }}
              title="Buyruqlarni so‘ramasdan darhol saqlash"
              onClick={() => setAutoExecute((v) => !v)}
            >
              <Zap className="w-3.5 h-3.5" />
              {autoExecute ? 'Avto: ON' : 'Avto: OFF'}
            </button>

            <button
              type="button"
              className="bare rounded-xl px-2 py-1.5 text-[11px] font-bold flex items-center gap-1"
              style={{
                background: autoTts ? 'rgba(139,92,246,0.18)' : 'var(--bg)',
                border: `1px solid ${autoTts ? '#8b5cf6' : 'var(--line)'}`,
                color: autoTts ? '#a78bfa' : 'var(--mute)',
              }}
              title="Javoblarni 3 xil ovozda avtomatik o‘qish"
              onClick={() => {
                if (autoTts) stopTtsPlayback();
                setAutoTts((v) => !v);
              }}
            >
              <Volume2 className="w-3.5 h-3.5" />
              {autoTts ? 'Ovozli' : 'Jim'}
            </button>
          </div>

          {geminiReady === false && !liveError && (
            <div
              className="rounded-xl px-2.5 py-2 text-[11.5px] leading-snug"
              style={{
                background: 'rgba(245,158,11,0.12)',
                border: '1px solid rgba(245,158,11,0.45)',
                color: '#fbbf24',
              }}
            >
              Jonli AI agentlar gaplasha olishi uchun AI Studio <b>Settings → Secrets</b> bo‘limiga <b>GEMINI_API_KEY</b> qo‘shing.
            </div>
          )}

          {liveError && (
            <div
              className="rounded-xl px-2.5 py-2 text-[11.5px] leading-snug"
              style={{
                background: 'rgba(244,63,94,0.12)',
                border: '1px solid rgba(244,63,94,0.45)',
                color: '#fb7185',
              }}
            >
              {liveError}
            </div>
          )}
        </div>
      )}

      {/* Direct Live Voice bar for Aziz, Malika, and Javohir */}
      {(tab === 'ops' || tab === 'stats' || tab === 'tasks') && (
        <div
          className="rounded-2xl p-2 mb-2 shrink-0 flex items-center justify-between gap-2"
          style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
        >
          <div className="min-w-0">
            <b className="text-[12px] block truncate">
              {AGENT_PERSONA_UI[tab].name}
              {tab === 'stats' ? ' · shirin ayol ovozi' : tab === 'tasks' ? ' · vazmin ovoz' : ' · yosh erkak ovozi'}
            </b>
            <small className="text-[10.5px] text-[var(--mute)] block truncate">
              {AGENT_PERSONA_UI[tab].role}
            </small>
          </div>
          <button
            type="button"
            className="bare rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-white flex items-center gap-1 shrink-0"
            style={{ background: AGENT_PERSONA_UI[tab].bg }}
            disabled={liveConnecting}
            onClick={() => {
              const target = tab;
              setLiveSelectedVoice(target);
              setActiveSpeaker(target);
              setTab('live');
              void startLiveCall(target);
            }}
          >
            {liveConnecting && liveMode === tab ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Phone className="w-3.5 h-3.5" />
            )}
            Jonli ovoz
          </button>
        </div>
      )}

      {/* Malika quick export toolbar (PPT / PDF / Word / Excel / CSV / TXT / Video) */}
      {tab === 'stats' && (
        <div
          className="rounded-2xl p-2 mb-2 shrink-0 flex items-center gap-1.5 flex-wrap"
          style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
        >
          <span className="text-[11px] font-bold text-[#10b981] mr-0.5">Malika Eksport:</span>
          <button
            type="button"
            className="bare rounded-lg px-2 py-1 text-[11px] font-bold text-white flex items-center gap-1"
            style={{ background: '#ea580c' }}
            onClick={() => {
              const deck = buildLiveStatsDeck(records, workspaceName);
              void exportPowerPointReport(deck, workspaceName)
                .then(() => onNotify('PowerPoint (.pptx) tayyorlandi va yuklab olindi!'))
                .catch(() => onNotify('PPTX yaratishda xatolik.'));
            }}
            title="Jonli statistika asosida darhol PowerPoint (.pptx)"
          >
            <Presentation className="w-3.5 h-3.5" /> PPT
          </button>
          <button
            type="button"
            className="bare rounded-lg px-2 py-1 text-[11px] font-bold text-white flex items-center gap-1"
            style={{ background: '#dc2626' }}
            onClick={() => {
              const deck = buildLiveStatsDeck(records, workspaceName);
              void exportPdfReport(deck, records, workspaceName)
                .then(() => onNotify('PDF taqdimot tayyorlandi va yuklab olindi!'))
                .catch((err) =>
                  onNotify(err instanceof Error ? err.message : 'PDF yaratishda xatolik.'),
                );
            }}
            title="Jonli statistika asosida darhol PDF (.pdf)"
          >
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            type="button"
            className="bare rounded-lg px-2 py-1 text-[11px] font-bold text-white flex items-center gap-1"
            style={{ background: '#2563eb' }}
            onClick={() => {
              const lastAi = [...threads.stats].reverse().find((m) => m.role === 'assistant' && !m.error);
              void exportWordReport({
                title: `${workspaceName} — Tahlil Hisoboti`,
                summary:
                  lastAi?.text ||
                  'Malika AI tomonidan tayyorlangan jonli biznes holati va ko‘rsatkichlar tahlili.',
                highlights: lastAi?.highlights || [],
                records,
                workspaceName,
              })
                .then(() => onNotify('Word (.docx) fayl yuklab olindi!'))
                .catch(() => onNotify('Word yaratishda xatolik.'));
            }}
            title="Word (.docx) biznes hisoboti"
          >
            <FileText className="w-3.5 h-3.5" /> Word
          </button>
          <button
            type="button"
            className="bare rounded-lg px-2 py-1 text-[11px] font-bold text-white flex items-center gap-1"
            style={{ background: '#16a34a' }}
            onClick={() => {
              try {
                exportExcelReport(records, workspaceName);
                onNotify('Excel (.xlsx) fayl yuklab olindi!');
              } catch {
                onNotify('Excel yaratishda xatolik.');
              }
            }}
            title="Excel (.xlsx) ko‘p varoqli jadval"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            className="bare rounded-lg px-2 py-1 text-[11px] font-bold text-white flex items-center gap-1"
            style={{ background: '#0d9488' }}
            onClick={() => {
              try {
                exportCsvReport(records, workspaceName);
                onNotify('CSV jadval yuklab olindi!');
              } catch {
                onNotify('CSV yaratishda xatolik.');
              }
            }}
            title="CSV fayl (Google Sheets / 1C / Excel)"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            className="bare rounded-lg px-2 py-1 text-[11px] font-bold text-white flex items-center gap-1"
            style={{ background: '#475569' }}
            onClick={() => {
              try {
                exportTextBriefReport(records, workspaceName);
                onNotify('Matnli xulosa (.txt) yuklab olindi!');
              } catch {
                onNotify('TXT yaratishda xatolik.');
              }
            }}
            title="Matnli xulosa (.txt)"
          >
            <FileText className="w-3.5 h-3.5" /> TXT
          </button>
          <button
            type="button"
            className="bare rounded-lg px-2 py-1 text-[11px] font-bold text-white flex items-center gap-1"
            style={{ background: '#7c3aed' }}
            disabled={statsVideoBusy}
            onClick={() => {
              if (statsVideoBusy) return;
              const deck = buildLiveStatsDeck(records, workspaceName);
              setStatsVideoBusy(true);
              setStatsVideoPct(0);
              void exportStatsVideoReport(deck, records, workspaceName, (pct) =>
                setStatsVideoPct(pct),
              )
                .then(() => onNotify('Video statistika (.webm) tayyorlandi va yuklab olindi!'))
                .catch((err) =>
                  onNotify(err instanceof Error ? err.message : 'Video yaratishda xatolik.'),
                )
                .finally(() => {
                  setStatsVideoBusy(false);
                  setStatsVideoPct(0);
                });
            }}
            title="Jonli statistika va diagrammalar bilan HD video (.webm)"
          >
            <Film className={`w-3.5 h-3.5 ${statsVideoBusy ? 'animate-pulse' : ''}`} />
            {statsVideoBusy ? `${statsVideoPct}%` : 'Video'}
          </button>
          <button
            type="button"
            className="bare rounded-lg px-2 py-1 text-[11px] font-bold text-white flex items-center gap-1"
            style={{ background: 'linear-gradient(135deg,#6a35e8,#10b981)' }}
            disabled={busy}
            onClick={() =>
              void sendToAgent({
                text: 'Hozirgi real raqamlarim asosida 5 slaydli chiroyli PowerPoint va video taqdimot tayyorlab ber!',
              })
            }
            title="Malika AI maxsus sharh bilan taqdimot tayyorlaydi"
          >
            <Sparkles className="w-3.5 h-3.5" /> AI Slayd
          </button>
        </div>
      )}

      {/* Chat / Live Conference stream */}
      <div
        className="flex-1 overflow-y-auto px-2 py-2.5 space-y-2.5 rounded-2xl"
        style={{
          background: 'var(--bg)',
          border: '1px solid var(--line)',
        }}
      >
        {tab === 'live' ? (
          liveEntries.length === 0 ? (
            <div className="p-3 space-y-3">
              <div className="text-center py-1">
                <b className="block text-[14.5px] mb-1">
                  Aziz, Malika va Javohir — jonli xona
                </b>
                <small className="block max-w-[360px] mx-auto leading-relaxed">
                  “Jonli qo‘ng‘iroq”ni bosib to‘g‘ridan-to‘g‘ri ovozda gaplashing yoki pastga yozing — uchala agent bir-birini eshitib javob beradi va buyruqlaringizni bajaradi.
                </small>
              </div>
              <div className="space-y-1.5">
                {LIVE_EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    className="w-full text-left px-3 py-2 rounded-xl text-[12.5px] font-medium"
                    style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
                    onClick={() => void sendToLiveRoundtable({ text: ex })}
                  >
                    “{ex}”
                  </button>
                ))}
              </div>
            </div>
          ) : (
            liveEntries.map((m) => {
              const p = m.speaker ? LIVE_SPEAKER_META[m.speaker] : LIVE_SPEAKER_META.ops;
              const isUser = m.kind === 'user';
              const isErr = m.kind === 'error';
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  {!isUser && !isErr && (
                    <div className="flex items-center gap-1.5 mb-0.5 px-1">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ background: p.color }}
                      />
                      <b className="text-[11px]" style={{ color: p.color }}>
                        {m.speakerName || p.name}
                      </b>
                      <small className="text-[10px] text-[var(--mute)]">{p.role}</small>
                      {m.replyingTo && (
                        <small className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-[var(--mute)]">
                          → {m.replyingTo}
                        </small>
                      )}
                    </div>
                  )}
                  <div
                    className={`rounded-2xl px-3.5 py-2.5 max-w-[92%] text-[13.5px] leading-snug ${
                      isUser ? 'text-white rounded-br-md' : 'rounded-bl-md'
                    }`}
                    style={
                      isUser
                        ? { background: 'linear-gradient(135deg, #6a35e8, #2f6fe0)' }
                        : isErr
                          ? {
                              background: 'rgba(244,63,94,0.1)',
                              border: '1px solid rgba(244,63,94,0.5)',
                              color: '#fb7185',
                            }
                          : {
                              background: 'var(--card)',
                              border: `1px solid ${p.color}55`,
                              borderLeft: `3.5px solid ${p.color}`,
                              color: 'var(--ink)',
                            }
                    }
                  >
                    {m.transcript && (
                      <div className="text-[11px] opacity-75 italic mb-1.5 pb-1 border-b border-white/10">
                        🎤 “{m.transcript}”
                      </div>
                    )}
                    <div className="whitespace-pre-wrap break-words">{m.text}</div>

                    {/* Replay 3-voice roundtable TTS */}
                    {m.ttsTurns && m.ttsTurns.length > 0 && (
                      <button
                        type="button"
                        className="bare mt-2 px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1"
                        style={{
                          background: 'var(--bg)',
                          border: '1px solid var(--line)',
                          color: ttsPlayingId === m.id ? '#10b981' : 'var(--ink)',
                        }}
                        disabled={ttsLoadingId === m.id}
                        onClick={() => void playRoundtableTts(m.id, m.ttsTurns!)}
                      >
                        {ttsLoadingId === m.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : ttsPlayingId === m.id ? (
                          <Square className="w-3 h-3 fill-current" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                        {ttsLoadingId === m.id
                          ? 'Ovoz tayyorlanmoqda...'
                          : ttsPlayingId === m.id
                            ? 'To‘xtatish'
                            : 'Jamoa ovozida eshitish'}
                      </button>
                    )}

                    {/* Stats highlights */}
                    {m.highlights && m.highlights.length > 0 && (
                      <div className="grid grid-cols-2 gap-1.5 mt-2.5">
                        {m.highlights.map((h, i) => (
                          <div
                            key={i}
                            className="rounded-xl px-2.5 py-1.5"
                            style={{ background: 'var(--bg)', border: '1px solid var(--line)' }}
                          >
                            <small className="block text-[10px] text-[var(--mute)] truncate">
                              {h.label}
                            </small>
                            <b
                              className={`block text-[13px] truncate ${
                                h.tone === 'good' ? 'g' : h.tone === 'bad' ? 'd' : ''
                              }`}
                            >
                              {h.value}
                            </b>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Pending cashbox / order confirmations */}
                    {m.pendingActions && m.pendingActions.length > 0 && (
                      <div className="mt-2.5 space-y-2">
                        {m.pendingActions.map((act) => {
                          const done = Boolean(confirmedIds[act.id]);
                          const isOrder = act.type === 'order';
                          return (
                            <div
                              key={act.id}
                              className="rounded-xl p-2.5"
                              style={{
                                background: 'var(--bg)',
                                border: `1.5px solid ${done ? '#10b981' : isOrder ? '#2f6fe0' : 'var(--main)'}`,
                              }}
                            >
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="text-[11px] font-bold uppercase tracking-wide opacity-80">
                                  {isOrder
                                    ? '📦 Buyurtma'
                                    : act.type === 'cash_in'
                                      ? '↓ Kirim'
                                      : '↑ Chiqim'}
                                </span>
                                <b
                                  className={`text-[13px] ${
                                    act.type === 'cash_in' ? 'g' : act.type === 'cash_out' ? 'd' : 'v'
                                  }`}
                                >
                                  {fmt(act.amount, act.currency)}
                                </b>
                              </div>
                              <b className="block text-[13px]">{act.summary}</b>
                              <small className="block text-[11px] mt-0.5">
                                {act.category} · {act.date}
                                {act.customer ? ` · ${act.customer}` : ''}
                                {act.qty ? ` · ${act.qty} ta` : ''}
                              </small>
                              <button
                                type="button"
                                className={`w-full mt-2 font-bold text-[12.5px] flex items-center justify-center gap-1.5 ${
                                  done ? '' : 'p'
                                }`}
                                style={{
                                  minHeight: 34,
                                  padding: '5px 10px',
                                  borderColor: done ? '#10b981' : undefined,
                                  color: done ? '#10b981' : undefined,
                                }}
                                disabled={done}
                                onClick={() => void confirmFinanceAction(act)}
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                {done ? 'Saqlandi' : 'Tasdiqlash va saqlash'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Pending employee tasks */}
                    {m.pendingTasks && m.pendingTasks.length > 0 && (
                      <div className="mt-2.5 space-y-2">
                        {m.pendingTasks.map((t) => {
                          const done = Boolean(confirmedIds[t.id]);
                          return (
                            <div
                              key={t.id}
                              className="rounded-xl p-2.5"
                              style={{
                                background: 'var(--bg)',
                                border: `1.5px solid ${done ? '#10b981' : '#f59e0b'}`,
                              }}
                            >
                              <b className="block text-[13px]">{t.title}</b>
                              <small className="block text-[11px] mt-0.5">
                                {t.workerName ? `Xodim: ${t.workerName}` : 'Umumiy vazifa'}
                                {t.due ? ` · Muddat: ${t.due}` : ''}
                              </small>
                              <button
                                type="button"
                                className={`w-full mt-2 font-bold text-[12.5px] flex items-center justify-center gap-1.5 ${
                                  done ? '' : 'p'
                                }`}
                                style={{
                                  minHeight: 34,
                                  padding: '5px 10px',
                                  borderColor: done ? '#10b981' : undefined,
                                  color: done ? '#10b981' : undefined,
                                }}
                                disabled={done}
                                onClick={() => void confirmTaskAction(t)}
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                {done ? 'Vazifa qo‘shildi' : 'Vazifa sifatida qo‘shish'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Pending entities (yangi mijoz / ta'minotchi / xodim / mahsulot) */}
                    {m.pendingEntities && m.pendingEntities.length > 0 && (
                      <div className="mt-2 space-y-2">
                        {m.pendingEntities.map((ent) => {
                          const done = Boolean(confirmedIds[ent.id]);
                          const kindLabel =
                            ent.kind === 't'
                              ? 'Ta’minotchi'
                              : ent.kind === 'x'
                                ? 'Xodim'
                                : ent.kind === 'p'
                                  ? 'Mahsulot'
                                  : 'Klent';
                          return (
                            <div
                              key={ent.id}
                              className="rounded-xl p-2.5"
                              style={{
                                background: 'var(--bg)',
                                border: `1.5px solid ${done ? '#10b981' : '#38bdf8'}`,
                              }}
                            >
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="text-[10.5px] font-bold uppercase tracking-wide text-sky-400">
                                  Yangi {kindLabel}
                                </span>
                                {ent.phone && <small className="text-[10.5px]">{ent.phone}</small>}
                              </div>
                              <b className="block text-[13px]">{ent.name}</b>
                              <button
                                type="button"
                                className={`w-full mt-2 font-bold text-[12px] flex items-center justify-center gap-1.5 ${
                                  done ? '' : 'p'
                                }`}
                                style={{
                                  minHeight: 34,
                                  padding: '5px 10px',
                                  borderColor: done ? '#10b981' : undefined,
                                  color: done ? '#10b981' : undefined,
                                }}
                                disabled={done}
                                onClick={() => void confirmEntityAction(ent)}
                              >
                                <UserPlus className="w-4 h-4" />
                                {done ? `${kindLabel} qo‘shildi` : `${kindLabel} sifatida qo‘shish`}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Pending customer balance / debt updates (strictly isolated from orders) */}
                    {m.pendingDebtActions && m.pendingDebtActions.length > 0 && (
                      <div className="mt-2 space-y-2">
                        {m.pendingDebtActions.map((d) => {
                          const done = Boolean(confirmedIds[d.id]);
                          const isPay = d.direction === 'debt_pay';
                          return (
                            <div
                              key={d.id}
                              className="rounded-xl p-2.5"
                              style={{
                                background: 'var(--bg)',
                                border: `1.5px solid ${done ? '#10b981' : isPay ? '#22c55e' : '#f43f5e'}`,
                              }}
                            >
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span
                                  className="text-[10.5px] font-bold uppercase tracking-wide"
                                  style={{ color: isPay ? '#22c55e' : '#f43f5e' }}
                                >
                                  {d.targetKind === 't' ? 'Ta’minotchi' : d.targetKind === 'x' ? 'Xodim' : 'Mijoz'} · {isPay ? 'To‘lov' : 'Qarz yozish'}
                                </span>
                                <small className="text-[10px] opacity-75">buyurtmaga tegmaydi</small>
                              </div>
                              <b className="block text-[13px]">
                                {d.customerName}{' '}
                                <span className="font-mono">
                                  {isPay ? '−' : '+'}
                                  {fmt(d.amount)} {d.currency}
                                </span>
                              </b>
                              {failedActionErrors[d.id] && (
                                <small className="block text-[11px] font-semibold" style={{ color: '#f43f5e' }}>
                                  ❌ {failedActionErrors[d.id]}
                                </small>
                              )}
                              {d.note && <small className="block text-[11px] opacity-80">{d.note}</small>}
                              <button
                                type="button"
                                className={`w-full mt-2 font-bold text-[12px] flex items-center justify-center gap-1.5 ${
                                  done ? '' : 'p'
                                }`}
                                style={{
                                  minHeight: 34,
                                  padding: '5px 10px',
                                  borderColor: done ? '#10b981' : undefined,
                                  color: done ? '#10b981' : undefined,
                                }}
                                disabled={done}
                                onClick={() => void confirmDebtAction(d)}
                              >
                                <Wallet className="w-4 h-4" />
                                {done ? 'Balans yangilandi' : 'Tasdiqlash (Balans/Qarz)'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Interactive Presentation & Video Exporter */}
                    {m.presentation && (
                      <PresentationPlayer
                        deck={m.presentation}
                        records={records}
                        workspaceName={workspaceName}
                        onNotify={onNotify}
                      />
                    )}
                  </div>
                </div>
              );
            })
          )
        ) : msgs.length === 0 ? (
          <div className="p-3 space-y-3">
            <div className="text-center py-2">
              <b className="block text-[15px] mb-1">{meta.label}</b>
              <small className="block max-w-[340px] mx-auto leading-relaxed">{meta.desc}</small>
            </div>
            <div className="space-y-1.5">
              {meta.examples.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  className="w-full text-left px-3 py-2 rounded-xl text-[12.5px] font-medium"
                  style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
                  onClick={() => void sendToAgent({ text: ex })}
                >
                  “{ex}”
                </button>
              ))}
            </div>
          </div>
        ) : (
          msgs.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`rounded-2xl px-3.5 py-2.5 max-w-[90%] text-[13.5px] leading-snug ${
                  m.role === 'user'
                    ? 'text-white rounded-br-md'
                    : m.error
                      ? 'text-[#f43f5e] rounded-bl-md'
                      : 'text-[var(--ink)] rounded-bl-md'
                }`}
                style={
                  m.role === 'user'
                    ? { background: 'linear-gradient(135deg, #6a35e8, #2f6fe0)' }
                    : {
                        background: m.error ? 'rgba(244,63,94,0.1)' : 'var(--card)',
                        border: `1px solid ${m.error ? 'rgba(244,63,94,0.5)' : 'var(--line)'}`,
                      }
                }
              >
                {m.transcript && (
                  <div className="text-[11px] opacity-75 italic mb-1.5 pb-1 border-b border-white/10">
                    🎤 “{m.transcript}”
                  </div>
                )}
                <div className="whitespace-pre-wrap break-words">{m.text}</div>

                {/* Fast Voice Replay button for Boshliq / Agent replies */}
                {m.role === 'assistant' && !m.error && m.text.trim() && (
                  <button
                    type="button"
                    className="bare mt-2 px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1"
                    style={{
                      background: 'var(--bg)',
                      border: '1px solid var(--line)',
                      color: ttsPlayingId === m.id ? '#10b981' : 'var(--ink)',
                    }}
                    disabled={ttsLoadingId === m.id}
                    onClick={() => void playRoundtableTts(m.id, [{ speaker: agent, text: m.text }])}
                  >
                    {ttsLoadingId === m.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : ttsPlayingId === m.id ? (
                      <Square className="w-3 h-3 fill-current" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                    {ttsLoadingId === m.id
                      ? 'Ovoz tayyorlanmoqda...'
                      : ttsPlayingId === m.id
                        ? 'To‘xtatish'
                        : 'Eshitish'}
                  </button>
                )}

                {/* Stats highlights */}
                {m.highlights && m.highlights.length > 0 && (
                  <div className="grid grid-cols-2 gap-1.5 mt-2.5">
                    {m.highlights.map((h, i) => (
                      <div
                        key={i}
                        className="rounded-xl px-2.5 py-1.5"
                        style={{ background: 'var(--bg)', border: '1px solid var(--line)' }}
                      >
                        <small className="block text-[10px] text-[var(--mute)] truncate">{h.label}</small>
                        <b
                          className={`block text-[13px] truncate ${
                            h.tone === 'good' ? 'g' : h.tone === 'bad' ? 'd' : ''
                          }`}
                        >
                          {h.value}
                        </b>
                      </div>
                    ))}
                  </div>
                )}

                {/* Pending new entities (Klent / Ta'minotchi / Xodim / Mahsulot) */}
                {m.pendingEntities && m.pendingEntities.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    {m.pendingEntities.map((ent) => {
                      const done = Boolean(confirmedIds[ent.id]);
                      const kindLabel =
                        ent.kind === 't'
                          ? 'Ta’minotchi'
                          : ent.kind === 'x'
                            ? 'Xodim'
                            : ent.kind === 'p'
                              ? 'Mahsulot'
                              : 'Klent';
                      return (
                        <div
                          key={ent.id}
                          className="rounded-xl p-2.5"
                          style={{
                            background: 'var(--bg)',
                            border: `1.5px solid ${done ? '#10b981' : '#38bdf8'}`,
                          }}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-[10.5px] font-bold uppercase tracking-wide text-sky-400">
                              Yangi {kindLabel}
                            </span>
                            {ent.phone && <small className="text-[10.5px]">{ent.phone}</small>}
                          </div>
                          <b className="block text-[13px]">{ent.name}</b>
                          {ent.telegram && (
                            <small className="block text-[11px] opacity-80">TG: {ent.telegram}</small>
                          )}
                          <button
                            type="button"
                            className={`w-full mt-2 font-bold text-[12px] flex items-center justify-center gap-1.5 ${
                              done ? '' : 'p'
                            }`}
                            style={{
                              minHeight: 34,
                              padding: '5px 10px',
                              borderColor: done ? '#10b981' : undefined,
                              color: done ? '#10b981' : undefined,
                            }}
                            disabled={done}
                            onClick={() => void confirmEntityAction(ent)}
                          >
                            <UserPlus className="w-4 h-4" />
                            {done ? `${kindLabel} qo‘shildi` : `${kindLabel} sifatida qo‘shish`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Pending customer balance / debt updates (strictly isolated from orders) */}
                {m.pendingDebtActions && m.pendingDebtActions.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    {m.pendingDebtActions.map((d) => {
                      const done = Boolean(confirmedIds[d.id]);
                      const isPay = d.direction === 'debt_pay';
                      return (
                        <div
                          key={d.id}
                          className="rounded-xl p-2.5"
                          style={{
                            background: 'var(--bg)',
                            border: `1.5px solid ${done ? '#10b981' : isPay ? '#22c55e' : '#f43f5e'}`,
                          }}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span
                              className="text-[10.5px] font-bold uppercase tracking-wide"
                              style={{ color: isPay ? '#22c55e' : '#f43f5e' }}
                            >
                              {d.targetKind === 't' ? 'Ta’minotchi' : d.targetKind === 'x' ? 'Xodim' : 'Mijoz'} · {isPay ? 'To‘lov' : 'Qarz yozish'}
                            </span>
                            <small className="text-[10px] opacity-75">buyurtmaga tegmaydi</small>
                          </div>
                          <b className="block text-[13px]">
                            {d.customerName}{' '}
                            <span className="font-mono">
                              {isPay ? '−' : '+'}
                              {fmt(d.amount)} {d.currency}
                            </span>
                          </b>
                          {failedActionErrors[d.id] && (
                            <small className="block text-[11px] font-semibold" style={{ color: '#f43f5e' }}>
                              ❌ {failedActionErrors[d.id]}
                            </small>
                          )}
                          {d.customerId && (
                            <small className="block text-[10.5px] opacity-70">ID: {d.customerId}</small>
                          )}
                          {d.note && <small className="block text-[11px] opacity-80">{d.note}</small>}
                          <button
                            type="button"
                            className={`w-full mt-2 font-bold text-[12px] flex items-center justify-center gap-1.5 ${
                              done ? '' : 'p'
                            }`}
                            style={{
                              minHeight: 34,
                              padding: '5px 10px',
                              borderColor: done ? '#10b981' : undefined,
                              color: done ? '#10b981' : undefined,
                            }}
                            disabled={done}
                            onClick={() => void confirmDebtAction(d)}
                          >
                            <Wallet className="w-4 h-4" />
                            {done ? 'Balans yangilandi' : 'Tasdiqlash (Balans/Qarz)'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Pending cashbox / order confirmations */}
                {m.pendingActions && m.pendingActions.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    {m.pendingActions.map((act) => {
                      const done = Boolean(confirmedIds[act.id]);
                      const isOrder = act.type === 'order';
                      return (
                        <div
                          key={act.id}
                          className="rounded-xl p-2.5"
                          style={{
                            background: 'var(--bg)',
                            border: `1.5px solid ${done ? '#10b981' : isOrder ? '#2f6fe0' : 'var(--main)'}`,
                          }}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-[11px] font-bold uppercase tracking-wide opacity-80">
                              {isOrder
                                ? '📦 Buyurtma'
                                : act.type === 'cash_in'
                                  ? '↓ Kirim'
                                  : '↑ Chiqim'}
                            </span>
                            <b
                              className={`text-[13px] ${
                                act.type === 'cash_in' ? 'g' : act.type === 'cash_out' ? 'd' : 'v'
                              }`}
                            >
                              {fmt(act.amount, act.currency)}
                            </b>
                          </div>
                          <b className="block text-[13px]">{act.summary}</b>
                          <small className="block text-[11px] mt-0.5">
                            {act.category} · {act.date}
                            {act.customer ? ` · ${act.customer}` : ''}
                            {act.qty ? ` · ${act.qty} ta` : ''}
                          </small>
                          <button
                            type="button"
                            className={`w-full mt-2 font-bold text-[12.5px] flex items-center justify-center gap-1.5 ${
                              done ? '' : 'p'
                            }`}
                            style={{
                              minHeight: 34,
                              padding: '5px 10px',
                              borderColor: done ? '#10b981' : undefined,
                              color: done ? '#10b981' : undefined,
                            }}
                            disabled={done}
                            onClick={() => void confirmFinanceAction(act)}
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            {done ? 'Saqlandi' : 'Tasdiqlash va saqlash'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Pending employee tasks */}
                {m.pendingTasks && m.pendingTasks.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    {m.pendingTasks.map((t) => {
                      const done = Boolean(confirmedIds[t.id]);
                      return (
                        <div
                          key={t.id}
                          className="rounded-xl p-2.5"
                          style={{
                            background: 'var(--bg)',
                            border: `1.5px solid ${done ? '#10b981' : '#f59e0b'}`,
                          }}
                        >
                          <b className="block text-[13px]">{t.title}</b>
                          <small className="block text-[11px] mt-0.5">
                            {t.workerName ? `Xodim: ${t.workerName}` : 'Umumiy vazifa'}
                            {t.due ? ` · Muddat: ${t.due}` : ''}
                          </small>
                          <button
                            type="button"
                            className={`w-full mt-2 font-bold text-[12.5px] flex items-center justify-center gap-1.5 ${
                              done ? '' : 'p'
                            }`}
                            style={{
                              minHeight: 34,
                              padding: '5px 10px',
                              borderColor: done ? '#10b981' : undefined,
                              color: done ? '#10b981' : undefined,
                            }}
                            disabled={done}
                            onClick={() => void confirmTaskAction(t)}
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            {done ? 'Vazifa qo‘shildi' : 'Vazifa sifatida qo‘shish'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Interactive Presentation & Video Exporter */}
                {m.presentation && (
                  <PresentationPlayer
                    deck={m.presentation}
                    records={records}
                    workspaceName={workspaceName}
                    onNotify={onNotify}
                  />
                )}

                {/* Gmail Draft Cards (require explicit confirmation modal before sending) */}
                {m.emailDrafts && m.emailDrafts.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    {m.emailDrafts.map((em) => {
                      const edited = emailDraftEdits[em.id] || {
                        to: em.to,
                        subject: em.subject,
                        body: em.body,
                      };
                      const sent = Boolean(sentEmailIds[em.id]);
                      return (
                        <div
                          key={em.id}
                          className="rounded-xl p-2.5 space-y-1.5"
                          style={{
                            background: 'var(--bg)',
                            border: `1.5px solid ${sent ? '#10b981' : '#f43f5e'}`,
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wide flex items-center gap-1 text-[#fb7185]">
                              <Mail className="w-3.5 h-3.5" /> Gmail qoralamasi
                            </span>
                            {sent && (
                              <span className="text-[10.5px] font-bold text-[#10b981]">Yuborildi ✓</span>
                            )}
                          </div>
                          <input
                            type="email"
                            placeholder="Email manzili (example@gmail.com)"
                            value={edited.to}
                            disabled={sent}
                            onChange={(e) =>
                              setEmailDraftEdits((prev) => ({
                                ...prev,
                                [em.id]: { ...edited, to: e.target.value },
                              }))
                            }
                            style={{ marginBottom: 0, minHeight: 34, fontSize: 12.5, padding: '4px 8px' }}
                          />
                          <input
                            type="text"
                            placeholder="Mavzu"
                            value={edited.subject}
                            disabled={sent}
                            onChange={(e) =>
                              setEmailDraftEdits((prev) => ({
                                ...prev,
                                [em.id]: { ...edited, subject: e.target.value },
                              }))
                            }
                            style={{ marginBottom: 0, minHeight: 34, fontSize: 12.5, padding: '4px 8px' }}
                          />
                          <textarea
                            rows={3}
                            value={edited.body}
                            disabled={sent}
                            onChange={(e) =>
                              setEmailDraftEdits((prev) => ({
                                ...prev,
                                [em.id]: { ...edited, body: e.target.value },
                              }))
                            }
                            style={{ marginBottom: 0, fontSize: 12.5, padding: '6px 8px' }}
                          />
                          <button
                            type="button"
                            className={`w-full font-bold text-[12px] flex items-center justify-center gap-1.5 ${
                              sent ? '' : 'p'
                            }`}
                            style={{
                              minHeight: 34,
                              padding: '5px 10px',
                              borderColor: sent ? '#10b981' : undefined,
                              color: sent ? '#10b981' : undefined,
                            }}
                            disabled={sent}
                            onClick={() => {
                              if (!edited.to.trim() || !edited.to.includes('@')) {
                                onNotify('Avval to‘g‘ri email manzilini kiriting.');
                                return;
                              }
                              setConfirmEmailModal({
                                id: em.id,
                                to: edited.to.trim(),
                                subject: edited.subject.trim() || 'Daftarim Business',
                                body: edited.body,
                                recipientName: em.recipientName,
                              });
                            }}
                          >
                            <Mail className="w-3.5 h-3.5" />
                            {sent ? 'Gmail’dan yuborildi' : 'Tasdiqlab Gmail’dan yuborish'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* SMS Draft Cards (native sms: handoff) */}
                {m.smsDrafts && m.smsDrafts.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    {m.smsDrafts.map((sm) => {
                      const phoneVal = smsPhoneEdits[sm.id] ?? sm.phone;
                      return (
                        <div
                          key={sm.id}
                          className="rounded-xl p-2.5 space-y-1.5"
                          style={{
                            background: 'var(--bg)',
                            border: '1.5px solid #10b981',
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wide flex items-center gap-1 text-[#10b981]">
                              <MessageSquare className="w-3.5 h-3.5" /> SMS · {sm.recipientName}
                            </span>
                          </div>
                          <input
                            type="tel"
                            placeholder="Telefon raqami (+998...)"
                            value={phoneVal}
                            onChange={(e) =>
                              setSmsPhoneEdits((prev) => ({ ...prev, [sm.id]: e.target.value }))
                            }
                            style={{ marginBottom: 0, minHeight: 34, fontSize: 12.5, padding: '4px 8px' }}
                          />
                          <div
                            className="rounded-lg p-2 text-[12px] whitespace-pre-wrap"
                            style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
                          >
                            {sm.body}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <a
                              href={buildSmsUrl(phoneVal, sm.body)}
                              className="flex-1 rounded-xl px-2.5 py-2 text-[12px] font-bold text-white flex items-center justify-center gap-1 no-underline"
                              style={{ background: '#10b981' }}
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              SMS ilovasini ochish
                            </a>
                            <button
                              type="button"
                              className="bare rounded-xl px-2.5 py-2 text-[12px] font-bold flex items-center gap-1"
                              style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
                              onClick={() => void copyText(sm.id, sm.body)}
                            >
                              {copiedId === sm.id ? (
                                <Check className="w-3.5 h-3.5 text-[#10b981]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              Nusxa
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Telegram Draft Cards (safe t.me handoff) */}
                {m.telegramDrafts && m.telegramDrafts.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    {m.telegramDrafts.map((tg) => {
                      const handleVal = tgHandleEdits[tg.id] ?? tg.handleOrPhone;
                      return (
                        <div
                          key={tg.id}
                          className="rounded-xl p-2.5 space-y-1.5"
                          style={{
                            background: 'var(--bg)',
                            border: '1.5px solid #38bdf8',
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wide flex items-center gap-1 text-[#38bdf8]">
                              <Send className="w-3.5 h-3.5" /> Telegram · {tg.recipientName}
                            </span>
                          </div>
                          <input
                            type="text"
                            placeholder="@username yoki +998..."
                            value={handleVal}
                            onChange={(e) =>
                              setTgHandleEdits((prev) => ({ ...prev, [tg.id]: e.target.value }))
                            }
                            style={{ marginBottom: 0, minHeight: 34, fontSize: 12.5, padding: '4px 8px' }}
                          />
                          <div
                            className="rounded-lg p-2 text-[12px] whitespace-pre-wrap"
                            style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
                          >
                            {tg.body}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <a
                              href={buildTelegramUrl(handleVal, tg.body)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex-1 rounded-xl px-2.5 py-2 text-[12px] font-bold text-white flex items-center justify-center gap-1 no-underline"
                              style={{ background: '#0ea5e9' }}
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Telegram’da ochish
                            </a>
                            <button
                              type="button"
                              className="bare rounded-xl px-2.5 py-2 text-[12px] font-bold flex items-center gap-1"
                              style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
                              onClick={() => void copyText(tg.id, tg.body)}
                            >
                              {copiedId === tg.id ? (
                                <Check className="w-3.5 h-3.5 text-[#10b981]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              Nusxa
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Telegram Bot direct notification cards */}
                {m.telegramBotMessages && m.telegramBotMessages.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    {m.telegramBotMessages.map((bm) => {
                      const sent = Boolean(sentTgBotIds[bm.id]);
                      return (
                        <div
                          key={bm.id}
                          className="rounded-xl p-2.5 space-y-1.5"
                          style={{
                            background: 'var(--bg)',
                            border: `1.5px solid ${sent ? '#10b981' : '#0ea5e9'}`,
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wide flex items-center gap-1 text-[#38bdf8]">
                              <Bot className="w-3.5 h-3.5" /> Telegram Bot bildirishnoma
                            </span>
                            {sent && (
                              <span className="text-[10.5px] font-bold text-[#10b981]">Yuborildi ✓</span>
                            )}
                          </div>
                          <div
                            className="rounded-lg p-2 text-[12px] whitespace-pre-wrap"
                            style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
                          >
                            {bm.text}
                          </div>
                          <button
                            type="button"
                            className={`w-full font-bold text-[12px] flex items-center justify-center gap-1.5 ${
                              sent ? '' : 'p'
                            }`}
                            style={{
                              minHeight: 34,
                              padding: '5px 10px',
                              borderColor: sent ? '#10b981' : undefined,
                              color: sent ? '#10b981' : undefined,
                            }}
                            disabled={sent || tgBusy}
                            onClick={() => void handleSendTelegramBot(bm.id, bm.text, bm.chatId)}
                          >
                            {tgBusy && !sent ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            {sent ? 'Botdan yuborildi' : 'Telegram Botdan yuborish'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Code change suggestions from Boshliq Code Architect */}
                {m.codeChanges && m.codeChanges.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    {m.codeChanges.map((cc) => (
                      <div
                        key={cc.id}
                        className="rounded-xl p-2.5 space-y-1.5"
                        style={{
                          background: 'var(--bg)',
                          border: '1.5px solid #22c55e',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold flex items-center gap-1 text-[#4ade80] truncate">
                            <Code2 className="w-3.5 h-3.5 shrink-0" /> {cc.file}
                          </span>
                        </div>
                        <small className="block text-[11px] text-[var(--mute)]">{cc.summary}</small>
                        <pre
                          className="rounded-lg p-2 text-[11px] font-mono whitespace-pre-wrap break-words max-h-[210px] overflow-y-auto m-0"
                          style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
                        >
                          {cc.code}
                        </pre>
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            className="flex-1 p font-bold text-[12px] flex items-center justify-center gap-1.5"
                            style={{ minHeight: 34, padding: '5px 10px' }}
                            onClick={() =>
                              void copyText(
                                `code_${cc.id}`,
                                `Fayl: ${cc.file}\nVazifa: ${cc.summary}\n\n${cc.code}`,
                              )
                            }
                          >
                            {copiedId === `code_${cc.id}` ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            {copiedId === `code_${cc.id}`
                              ? 'Nusxa olindi!'
                              : 'Kodni nusxa olish'}
                          </button>
                        </div>
                        <small className="block text-[10px] opacity-75">
                          Ushbu kodni AI Studio chatiga tashlab qo‘llasangiz saytga qo‘shiladi.
                        </small>
                      </div>
                    ))}
                  </div>
                )}

                {/* Ready-to-copy AI Studio modification prompt card */}
                {m.aiStudioPrompt && (
                  <div
                    className="mt-2.5 rounded-xl p-2.5 space-y-2"
                    style={{
                      background: 'var(--bg)',
                      border: '1.5px solid #8b5cf6',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wide flex items-center gap-1 text-[#a78bfa]">
                        <Sparkles className="w-3.5 h-3.5" /> AI Studio uchun tayyor topshiriq
                      </span>
                    </div>
                    <pre
                      className="rounded-lg p-2 text-[11.5px] font-mono whitespace-pre-wrap break-words m-0"
                      style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
                    >
                      {m.aiStudioPrompt}
                    </pre>
                    <button
                      type="button"
                      className="w-full p font-bold text-[12px] flex items-center justify-center gap-1.5"
                      style={{ minHeight: 34, padding: '5px 10px' }}
                      onClick={() => void copyText(`prompt_${m.id}`, m.aiStudioPrompt!)}
                    >
                      {copiedId === `prompt_${m.id}` ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedId === `prompt_${m.id}`
                        ? 'Nusxa olindi — chatga tashlang!'
                        : 'Topshiriqni nusxa olish'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))
        )}

        {busy && (
          <div className="flex justify-start">
            <div
              className="rounded-2xl px-3.5 py-2 text-[13px] text-[var(--mute)] flex items-center gap-2"
              style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--main)]" />
              {tab === 'live'
                ? 'Aziz, Malika va Javohir muhokama qilmoqda...'
                : tab === 'boss'
                  ? 'Boshliq tez bajarmoqda...'
                  : 'Agent o‘ylamoqda...'}
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Text + Voice Input Bar */}
      <div
        className="mt-2 px-2 py-1.5 rounded-2xl flex items-center gap-1.5 shrink-0 relative"
        style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
      >
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void handleMediaFile(e.target.files?.[0], 'image');
            e.target.value = '';
            setAttachMenuOpen(false);
          }}
        />
        <input
          ref={videoInputRef}
          type="file"
          accept="video/*"
          className="hidden"
          onChange={(e) => {
            void handleMediaFile(e.target.files?.[0], 'video');
            e.target.value = '';
            setAttachMenuOpen(false);
          }}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.txt,.doc,.docx,.xls,.xlsx,.csv"
          className="hidden"
          onChange={(e) => {
            void handleMediaFile(e.target.files?.[0], 'document');
            e.target.value = '';
            setAttachMenuOpen(false);
          }}
        />
        {pendingMedia && (
          <div
            className="absolute bottom-[48px] left-2 right-2 z-20 rounded-xl px-3 py-2 flex items-center gap-2"
            style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
          >
            {pendingMedia.type === 'image' ? (
              <Camera className="w-4 h-4 text-[var(--main)]" />
            ) : pendingMedia.type === 'video' ? (
              <Film className="w-4 h-4 text-[var(--main)]" />
            ) : (
              <Paperclip className="w-4 h-4 text-[var(--main)]" />
            )}
            <span className="text-[12px] font-semibold flex-1 truncate">{pendingMedia.name}</span>
            <button type="button" className="bare text-[11px]" onClick={() => setPendingMedia(null)}>
              O‘chirish
            </button>
          </div>
        )}
        {attachMenuOpen && (
          <div
            className="absolute bottom-[48px] left-2 z-30 rounded-xl p-1.5 grid grid-cols-3 gap-1"
            style={{ background: 'var(--card)', border: '1px solid var(--line)', width: 210 }}
          >
            <button type="button" className="bare text-[11px] py-2" onClick={() => imageInputRef.current?.click()}>
              <Camera className="w-4 h-4 mx-auto mb-1" />Rasm
            </button>
            <button type="button" className="bare text-[11px] py-2" onClick={() => videoInputRef.current?.click()}>
              <Film className="w-4 h-4 mx-auto mb-1" />Video
            </button>
            <button type="button" className="bare text-[11px] py-2" onClick={() => fileInputRef.current?.click()}>
              <Paperclip className="w-4 h-4 mx-auto mb-1" />Fayl
            </button>
          </div>
        )}
        {recording ? (
          <>
            <button
              type="button"
              className="bare px-2.5 py-2 text-[#f43f5e] font-semibold text-[13px]"
              onClick={() => stopRecording(true)}
            >
              Bekor
            </button>
            <div className="flex-1 flex items-center justify-center gap-2 font-mono font-bold text-[#f43f5e] text-[13.5px]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#f43f5e] animate-pulse" />
              0:{String(recSec).padStart(2, '0')}
            </div>
            <button
              type="button"
              className="p rounded-xl flex items-center gap-1 px-3"
              style={{ minHeight: 38, flex: 'none' }}
              onClick={() => stopRecording(false)}
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Yuborish
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="bare shrink-0 flex items-center justify-center"
              style={{ width: 38, height: 38 }}
              disabled={busy}
              aria-label="Fayl biriktirish"
              onClick={() => setAttachMenuOpen((open) => !open)}
            >
              <Paperclip className="w-4 h-4" />
            </button>
            <input
              type="text"
              placeholder="Istalgan tilda yozing yoki mikrofonni bosing..."
              value={draft}
              disabled={busy}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendToAgent({
                    text: draft,
                    mediaBase64: pendingMedia?.base64,
                    mediaMime: pendingMedia?.mime,
                    mediaName: pendingMedia?.name,
                    mediaType: pendingMedia?.type,
                  });
                }
              }}
              style={{
                marginBottom: 0,
                border: 'none',
                background: 'transparent',
                minHeight: 38,
                padding: '6px 6px',
              }}
            />
            {draft.trim() || pendingMedia ? (
              <button
                type="button"
                className="p rounded-xl shrink-0 flex items-center justify-center"
                style={{ width: 40, height: 38, minHeight: 38, padding: 0, flex: 'none' }}
                disabled={busy}
                aria-label="Yuborish"
                onClick={() => void sendToAgent({
                  text: draft,
                  mediaBase64: pendingMedia?.base64,
                  mediaMime: pendingMedia?.mime,
                  mediaName: pendingMedia?.name,
                  mediaType: pendingMedia?.type,
                })}
              >
                <Send className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                className="p rounded-xl shrink-0 flex items-center justify-center"
                style={{ width: 40, height: 38, minHeight: 38, padding: 0, flex: 'none' }}
                disabled={busy}
                aria-label="Ovozli buyruq"
                onClick={() => void startRecording()}
              >
                <Mic className="w-4 h-4" />
              </button>
            )}
          </>
        )}
      </div>

      {/* Explicit confirmation dialog before sending any email through Gmail */}
      {confirmEmailModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.68)', backdropFilter: 'blur(4px)' }}
        >
          <div
            className="w-full max-w-[420px] rounded-2xl p-4 space-y-3"
            style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <b className="text-[15px] flex items-center gap-1.5">
                <Mail className="w-4 h-4 text-[#f43f5e]" />
                Gmail’dan yuborishni tasdiqlang
              </b>
              <button
                type="button"
                className="bare p-1"
                disabled={sendingEmail}
                onClick={() => setConfirmEmailModal(null)}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              className="rounded-xl p-3 space-y-1.5 text-[12.5px]"
              style={{ background: 'var(--bg)', border: '1px solid var(--line)' }}
            >
              <div>
                <small className="text-[var(--mute)] block">Kimga:</small>
                <b className="break-all">{confirmEmailModal.to}</b>
              </div>
              <div>
                <small className="text-[var(--mute)] block">Mavzu:</small>
                <b>{confirmEmailModal.subject}</b>
              </div>
              <div>
                <small className="text-[var(--mute)] block">Matn:</small>
                <div className="whitespace-pre-wrap break-words max-h-[160px] overflow-y-auto mt-0.5">
                  {confirmEmailModal.body}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="flex-1 font-bold"
                disabled={sendingEmail}
                onClick={() => setConfirmEmailModal(null)}
              >
                Bekor qilish
              </button>
              <button
                type="button"
                className="flex-1 p font-bold flex items-center justify-center gap-1.5"
                disabled={sendingEmail}
                onClick={() => void handleConfirmSendEmail()}
              >
                {sendingEmail ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                {sendingEmail ? 'Yuborilmoqda...' : 'Ha, yuborish'}
              </button>
            </div>
          </div>
        </div>
      )}

      <GoogleWorkspaceModal
        open={wsModalOpen}
        workspaceName={workspaceName}
        onClose={() => setWsModalOpen(false)}
        onNotify={onNotify}
      />
    </div>
  );
}
