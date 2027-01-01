import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, BarChart3, Camera, ListTodo, Mic, MicOff, PhoneOff, RefreshCw, Send, Sparkles, Volume2, Square, Wallet, X } from 'lucide-react';
import { auth } from '../lib/firebase';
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
  executeTaskAction,
  executeWorkerEntryAction,
  searchAllBusinessRecords,
} from '../lib/agentActions';
import { acquireLiveSession, releaseLiveSession } from '../lib/liveSessionGuard';
import { beginSpeech, isCurrentSpeech, playExclusive, stopAllSpeech } from '../lib/speechPlayer';
import {
  fetchAgentStatusApi,
  fetchTeamBriefingApi,
  sendTelegramBotApi,
  synthesizeRoundtableTtsApi,
  type AgentKind,
  type PendingBrakAction,
  type PendingDebtAction,
  type PendingEntityAction,
  type PendingFinanceAction,
  type PendingInternalChatAction,
  type PendingInventoryAction,
  type PendingManageOpAction,
  type PendingManageOrderAction,
  type PendingManageSaleAction,
  type PendingSaleAction,
  type PendingTaskAction,
  type PendingWorkerEntryAction,
  type TeamBriefingResult,
  type UiCommand,
} from '../lib/chatClient';
import type { DaftarRecord } from '../lib/types';

type BossStatus = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking';

const BRIEFING_CACHE_PREFIX = 'daftarim_boss_briefing_v1_';
const BRIEFING_TTL_MS = 10 * 60 * 1000;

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

function readCachedBriefing(workspaceId: string): TeamBriefingResult | null {
  if (!workspaceId) return null;
  try {
    const raw = localStorage.getItem(`${BRIEFING_CACHE_PREFIX}${workspaceId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TeamBriefingResult;
    if (!parsed || typeof parsed.generatedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedBriefing(workspaceId: string, briefing: TeamBriefingResult) {
  if (!workspaceId) return;
  try {
    localStorage.setItem(`${BRIEFING_CACHE_PREFIX}${workspaceId}`, JSON.stringify(briefing));
  } catch {
    // ignore storage quota
  }
}

export interface GlobalBossState {
  status: BossStatus;
  connected: boolean;
  connecting: boolean;
  lastTranscript: string;
  error: string | null;
  briefing: TeamBriefingResult | null;
  briefingBusy: boolean;
  ttsPlaying: boolean;
  ttsBusy: boolean;
  startCall: () => Promise<void>;
  stopCall: () => void;
  toggleCall: () => void;
  refreshBriefing: (force?: boolean) => Promise<void>;
  speakBriefing: () => Promise<void>;
  stopBriefingAudio: () => void;
  applyBriefingTask: (task: PendingTaskAction) => Promise<void>;
  sendBriefingTelegram: () => Promise<void>;
}

export function useGlobalBoss(params: {
  enabled: boolean;
  workspaceId: string;
  workspaceName: string;
  records: DaftarRecord[];
  onSaveRecord: (id: string, payload: Record<string, unknown>) => Promise<void>;
  onNotify: (msg: string) => void;
  onUiCommand?: (cmd: UiCommand) => void;
}): GlobalBossState {
  const { enabled, workspaceId, workspaceName, records, onSaveRecord, onNotify, onUiCommand } = params;
  const [status, setStatus] = useState<BossStatus>('idle');
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [lastTranscript, setLastTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [briefing, setBriefing] = useState<TeamBriefingResult | null>(() =>
    readCachedBriefing(workspaceId),
  );
  const [briefingBusy, setBriefingBusy] = useState(false);
  const [ttsPlaying, setTtsPlaying] = useState(false);
  const [ttsBusy, setTtsBusy] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef(0);
  const speakEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const handledActionIdsRef = useRef<Set<string>>(new Set());
  const sessionGreetedRef = useRef(false);

  const recordsRef = useRef(records);
  const onSaveRef = useRef(onSaveRecord);
  const onNotifyRef = useRef(onNotify);
  const onUiCommandRef = useRef(onUiCommand);
  useEffect(() => {
    recordsRef.current = records;
  }, [records]);
  useEffect(() => {
    onSaveRef.current = onSaveRecord;
  }, [onSaveRecord]);
  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);
  useEffect(() => {
    onUiCommandRef.current = onUiCommand;
  }, [onUiCommand]);

  const contextSnapshot = useMemo(
    () => (enabled ? buildBusinessSnapshot(records, workspaceName) : {}),
    [enabled, records, workspaceName],
  );
  const snapshotRef = useRef(contextSnapshot);
  useEffect(() => {
    snapshotRef.current = contextSnapshot;
  }, [contextSnapshot]);

  const clearScheduledAudio = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // ignore
      }
    });
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = outputCtxRef.current ? outputCtxRef.current.currentTime : 0;
    if (speakEndTimerRef.current) {
      clearTimeout(speakEndTimerRef.current);
      speakEndTimerRef.current = null;
    }
  }, []);

  const stopBriefingAudio = useCallback(() => {
    if (ttsAudioRef.current) {
      stopAllSpeech();
      ttsAudioRef.current = null;
    }
    setTtsPlaying(false);
  }, []);

  const stopCall = useCallback(() => {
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
      micStreamRef.current.getTracks().forEach((t) => t.stop());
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
    releaseLiveSession('global_boss');
    setConnecting(false);
    setConnected(false);
    setStatus('idle');
  }, [clearScheduledAudio]);

  useEffect(() => {
    return () => {
      stopBriefingAudio();
      stopCall();
    };
  }, [stopBriefingAudio, stopCall]);

  // Keep open persistent Boshliq live session updated with fresh records
  useEffect(() => {
    if (connected && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'context', contextSnapshot }));
    }
  }, [contextSnapshot, connected]);

  const refreshBriefing = useCallback(
    async (force = false) => {
      if (!enabled || !workspaceId || !auth.currentUser) return;
      const cached = readCachedBriefing(workspaceId);
      if (!force && cached && Date.now() - cached.generatedAt < BRIEFING_TTL_MS) {
        setBriefing(cached);
        return;
      }
      setBriefingBusy(true);
      try {
        const res = await fetchTeamBriefingApi({
          workspaceId,
          contextSnapshot: snapshotRef.current,
        });
        setBriefing(res);
        writeCachedBriefing(workspaceId, res);
      } catch {
        // stay quiet in background refresh
        if (force) {
          onNotifyRef.current('Ichki majlis yangilanmadi. Birozdan keyin urinib ko‘ring.');
        }
      } finally {
        setBriefingBusy(false);
      }
    },
    [enabled, workspaceId],
  );

  // Auto-load autonomous briefing when owner enters the workspace
  useEffect(() => {
    if (!enabled || !workspaceId) return;
    const cached = readCachedBriefing(workspaceId);
    if (cached) {
      setBriefing(cached);
    }
    if (records.length === 0) return;
    const timer = setTimeout(() => {
      void refreshBriefing(false);
    }, 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, workspaceId, records.length > 0]);

  const playLivePcmChunk = useCallback((b64: string) => {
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
      setStatus('speaking');
      src.onended = () => {
        activeSourcesRef.current.delete(src);
        if (activeSourcesRef.current.size === 0) {
          if (speakEndTimerRef.current) clearTimeout(speakEndTimerRef.current);
          speakEndTimerRef.current = setTimeout(() => {
            if (activeSourcesRef.current.size === 0) {
              setStatus((cur) => (cur === 'speaking' ? 'listening' : cur));
            }
          }, 250);
        }
      };
    } catch {
      // ignore malformed chunk
    }
  }, []);

  const startCall = useCallback(async () => {
    if (!enabled || connected || connecting) return;
    stopBriefingAudio();
    setError(null);
    const user = auth.currentUser;
    if (!user) {
      onNotifyRef.current('Boshliq bilan jonli gaplashish uchun qayta tizimga kiring.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      onNotifyRef.current('Bu qurilmada mikrofon qo‘llab-quvvatlanmaydi.');
      return;
    }

    setConnecting(true);
    setStatus('connecting');
    try {
      const st = await fetchAgentStatusApi();
      if (!st.serverReachable) {
        throw new Error('Agentlar serveriga ulanib bo‘lmadi.');
      }
      if (!st.geminiConfigured) {
        throw new Error('GEMINI_API_KEY sozlanmagan.');
      }
      if (!st.liveSocket) {
        throw new Error('Jonli qo‘ng‘iroq bu serverda mavjud emas. Agentlar bo‘limida yozib yoki ovozli xabar bilan gaplashing.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = stream;

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const inputCtx = new AudioCtx({ sampleRate: 16000 });
      const outputCtx = new AudioCtx({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;
      if (inputCtx.state === 'suspended') await inputCtx.resume().catch(() => {});
      if (outputCtx.state === 'suspended') await outputCtx.resume().catch(() => {});

      acquireLiveSession('global_boss', stopCall);
      const idToken = await user.getIdToken();
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/api/agents/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'init',
            mode: 'boss',
            idToken,
            workspaceId,
            contextSnapshot: snapshotRef.current,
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
        if (type === 'ready') {
          setConnecting(false);
          setConnected(true);
          setStatus('listening');
          onNotifyRef.current('Boshliq jonli rejimda — gapiring!');

          // Start streaming PCM mic frames
          const srcNode = inputCtx.createMediaStreamSource(stream);
          const proc = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = proc;
          proc.onaudioprocess = (ev) => {
            if (ws.readyState !== WebSocket.OPEN) return;
            const channel = ev.inputBuffer.getChannelData(0);
            ws.send(JSON.stringify({ type: 'audio', data: float32ToPcm16Base64(channel) }));
          };
          srcNode.connect(proc);
          proc.connect(inputCtx.destination);

          // Proactive greeting only once per workspace mount to prevent repetition
          if (briefing?.readySummary && !sessionGreetedRef.current) {
            sessionGreetedRef.current = true;
            ws.send(
              JSON.stringify({
                type: 'text',
                text: `Salom! Faqat bir marta qisqa (1 gap) xulosa ayt va keyin takrorlama: ${briefing.readySummary}`,
              }),
            );
          }
        } else if (type === 'status') {
          const s = String(msg.status || 'listening');
          if (s === 'thinking') setStatus('thinking');
          else if (s === 'listening') setStatus((cur) => (cur === 'speaking' ? cur : 'listening'));
        } else if (type === 'outputTranscript' && typeof msg.text === 'string' && msg.text) {
          setLastTranscript((prev) => `${prev}${msg.text}`.slice(-220));
        } else if (type === 'inputTranscript') {
          setLastTranscript('');
        } else if (type === 'audio' && typeof msg.data === 'string' && msg.data) {
          playLivePcmChunk(msg.data);
        } else if (type === 'interrupted') {
          clearScheduledAudio();
          setStatus('listening');
        } else if (type === 'action' && msg.action && typeof msg.action === 'object') {
          const act = msg.action as PendingFinanceAction;
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : act.id;
          if (handledActionIdsRef.current.has(actionId)) return;
          handledActionIdsRef.current.add(actionId);
          void executeFinanceAction(act, recordsRef.current, onSaveRef.current)
            .then((note) => {
              onNotifyRef.current(`✅ ${note}`);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: true, verified: true, message: note, afterSnapshot: buildBusinessSnapshot(recordsRef.current, workspaceName) }));
              }
            })
            .catch((err) => {
              const errMsg = err instanceof Error ? err.message : 'Buyruqni saqlashda xatolik.';
              onNotifyRef.current(`❌ ${errMsg}`);
              setError(errMsg);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: false, verified: false, error: errMsg }));
              }
            });
        } else if (type === 'task' && msg.task && typeof msg.task === 'object') {
          const t = msg.task as PendingTaskAction;
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : t.id;
          if (handledActionIdsRef.current.has(actionId)) return;
          handledActionIdsRef.current.add(actionId);
          void executeTaskAction(t, recordsRef.current, onSaveRef.current)
            .then((note) => {
              onNotifyRef.current(`✅ ${note}`);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: true, verified: true, message: note }));
              }
            })
            .catch((err) => {
              const errMsg = err instanceof Error ? err.message : 'Vazifa saqlashda xatolik.';
              onNotifyRef.current(`❌ ${errMsg}`);
              setError(errMsg);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: false, verified: false, error: errMsg }));
              }
            });
        } else if (type === 'entity' && msg.entity && typeof msg.entity === 'object') {
          const ent = msg.entity as PendingEntityAction;
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : ent.id;
          if (handledActionIdsRef.current.has(actionId)) return;
          handledActionIdsRef.current.add(actionId);
          void executeEntityAction(ent, recordsRef.current, onSaveRef.current)
            .then((note) => {
              onNotifyRef.current(`✅ ${note}`);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: true, verified: true, message: note, afterSnapshot: buildBusinessSnapshot(recordsRef.current, workspaceName) }));
              }
            })
            .catch((err) => {
              const errMsg = err instanceof Error ? err.message : 'Yangi yozuv ochishda xatolik.';
              onNotifyRef.current(`❌ ${errMsg}`);
              setError(errMsg);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: false, verified: false, error: errMsg }));
              }
            });
        } else if (type === 'debtAction' && msg.debtAction && typeof msg.debtAction === 'object') {
          const debt = msg.debtAction as PendingDebtAction;
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : debt.id;
          if (handledActionIdsRef.current.has(actionId)) return;
          handledActionIdsRef.current.add(actionId);
          void executeDebtAction(debt, recordsRef.current, onSaveRef.current)
            .then((note) => {
              onNotifyRef.current(`✅ ${note}`);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: true, verified: true, message: note, afterSnapshot: buildBusinessSnapshot(recordsRef.current, workspaceName) }));
              }
            })
            .catch((err) => {
              const errMsg = err instanceof Error ? err.message : 'Balans/qarz yangilab bo‘lmadi.';
              onNotifyRef.current(`❌ ${errMsg}`);
              setError(errMsg);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: false, verified: false, error: errMsg }));
              }
            });
        } else if (type === 'workerEntry' && msg.entry && typeof msg.entry === 'object') {
          const entry = msg.entry as PendingWorkerEntryAction;
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : entry.id;
          if (handledActionIdsRef.current.has(actionId)) return;
          handledActionIdsRef.current.add(actionId);
          void executeWorkerEntryAction(entry, recordsRef.current, onSaveRef.current)
            .then((note) => {
              onNotifyRef.current(`✅ ${note}`);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: true, verified: true, message: note, afterSnapshot: buildBusinessSnapshot(recordsRef.current, workspaceName) }));
              }
            })
            .catch((err) => {
              const errMsg = err instanceof Error ? err.message : 'Xodim yozuvini saqlab bo‘lmadi.';
              onNotifyRef.current(`❌ ${errMsg}`);
              setError(errMsg);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: false, verified: false, error: errMsg }));
              }
            });
        } else if (type === 'brakAction' && msg.brak && typeof msg.brak === 'object') {
          const brak = msg.brak as PendingBrakAction;
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : brak.id;
          if (handledActionIdsRef.current.has(actionId)) return;
          handledActionIdsRef.current.add(actionId);
          void executeBrakAction(brak, recordsRef.current, onSaveRef.current)
            .then((note) => {
              onNotifyRef.current(`✅ ${note}`);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: true, verified: true, message: note, afterSnapshot: buildBusinessSnapshot(recordsRef.current, workspaceName) }));
              }
            })
            .catch((err) => {
              const errMsg = err instanceof Error ? err.message : 'Brak yozuvini saqlab bo‘lmadi.';
              onNotifyRef.current(`❌ ${errMsg}`);
              setError(errMsg);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: false, verified: false, error: errMsg }));
              }
            });
        } else if (type === 'saleAction' && msg.sale && typeof msg.sale === 'object') {
          const sale = msg.sale as PendingSaleAction;
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : sale.id;
          if (handledActionIdsRef.current.has(actionId)) return;
          handledActionIdsRef.current.add(actionId);
          void executeSaleAction(sale, recordsRef.current, onSaveRef.current)
            .then((note) => {
              onNotifyRef.current(`✅ ${note}`);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: true, verified: true, message: note, afterSnapshot: buildBusinessSnapshot(recordsRef.current, workspaceName) }));
              }
            })
            .catch((err) => {
              const errMsg = err instanceof Error ? err.message : 'Sotuvni saqlab bo‘lmadi.';
              onNotifyRef.current(`❌ ${errMsg}`);
              setError(errMsg);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: false, verified: false, error: errMsg }));
              }
            });
        } else if (type === 'inventoryAction' && msg.inventory && typeof msg.inventory === 'object') {
          const inv = msg.inventory as PendingInventoryAction;
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : inv.id;
          if (handledActionIdsRef.current.has(actionId)) return;
          handledActionIdsRef.current.add(actionId);
          void executeInventoryAction(inv, recordsRef.current, onSaveRef.current)
            .then((note) => {
              onNotifyRef.current(`✅ ${note}`);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: true, verified: true, message: note, afterSnapshot: buildBusinessSnapshot(recordsRef.current, workspaceName) }));
              }
            })
            .catch((err) => {
              const errMsg = err instanceof Error ? err.message : 'Ombor/aksessuar/asset yangilab bo‘lmadi.';
              onNotifyRef.current(`❌ ${errMsg}`);
              setError(errMsg);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: false, verified: false, error: errMsg }));
              }
            });
        } else if (type === 'manageSaleAction' && msg.manageSale && typeof msg.manageSale === 'object') {
          const req = msg.manageSale as PendingManageSaleAction;
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : req.id;
          if (handledActionIdsRef.current.has(actionId)) return;
          handledActionIdsRef.current.add(actionId);
          void executeManageSaleAction(req, recordsRef.current, onSaveRef.current)
            .then((note) => {
              onNotifyRef.current(`✅ ${note}`);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: true, verified: true, message: note, afterSnapshot: buildBusinessSnapshot(recordsRef.current, workspaceName) }));
              }
            })
            .catch((err) => {
              const errMsg = err instanceof Error ? err.message : 'Sotuvni tahrirlash/o‘chirishda xatolik.';
              onNotifyRef.current(`❌ ${errMsg}`);
              setError(errMsg);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: false, verified: false, error: errMsg }));
              }
            });
        } else if (type === 'manageOrderAction' && msg.manageOrder && typeof msg.manageOrder === 'object') {
          const req = msg.manageOrder as PendingManageOrderAction;
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : req.id;
          if (handledActionIdsRef.current.has(actionId)) return;
          handledActionIdsRef.current.add(actionId);
          void executeManageOrderAction(req, recordsRef.current, onSaveRef.current)
            .then((note) => {
              onNotifyRef.current(`✅ ${note}`);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: true, verified: true, message: note, afterSnapshot: buildBusinessSnapshot(recordsRef.current, workspaceName) }));
              }
            })
            .catch((err) => {
              const errMsg = err instanceof Error ? err.message : 'Buyurtmani tahrirlash/o‘chirishda xatolik.';
              onNotifyRef.current(`❌ ${errMsg}`);
              setError(errMsg);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: false, verified: false, error: errMsg }));
              }
            });
        } else if (type === 'internalChatAction' && msg.internalChat && typeof msg.internalChat === 'object') {
          const req = msg.internalChat as PendingInternalChatAction;
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : req.id;
          if (handledActionIdsRef.current.has(actionId)) return;
          handledActionIdsRef.current.add(actionId);
          void executeInternalChatAction(req, recordsRef.current, { workspaceId, workerToken: null })
            .then((res) => {
              onNotifyRef.current(`✅ ${res.summary}`);
              onUiCommandRef.current?.('open_chat');
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: true, verified: true, message: res.summary }));
              }
            })
            .catch((err) => {
              const errMsg = err instanceof Error ? err.message : 'Ichki chatga xabar yuborib bo‘lmadi.';
              onNotifyRef.current(`❌ ${errMsg}`);
              setError(errMsg);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: false, verified: false, error: errMsg }));
              }
            });
        } else if (type === 'manageOp' && msg.manageOp && typeof msg.manageOp === 'object') {
          const mng = msg.manageOp as PendingManageOpAction;
          const actionId = typeof msg.actionId === 'string' ? msg.actionId : mng.id;
          if (handledActionIdsRef.current.has(actionId)) return;
          handledActionIdsRef.current.add(actionId);
          void executeManageOpAction(mng, recordsRef.current, onSaveRef.current)
            .then((note) => {
              onNotifyRef.current(`✅ ${note}`);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clientToolResult', actionId, ok: true, verified: true, message: note, afterSnapshot: buildBusinessSnapshot(recordsRef.current, workspaceName) }));
              }
            })
            .catch((err) => {
              const errMsg = err instanceof Error ? err.message : 'Yozuvni o‘chirish/tahrirlashda xatolik.';
              onNotifyRef.current(`❌ ${errMsg}`);
              setError(errMsg);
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
        } else if (type === 'uiCommand' && typeof msg.command === 'string') {
          onUiCommandRef.current?.(msg.command as UiCommand);
        } else if (type === 'telegramResult') {
          onNotifyRef.current(
            msg.ok
              ? 'Telegram Botga xabar yuborildi!'
              : `Telegram Bot: ${String(msg.error || 'ulanmagan')}`,
          );
        } else if (type === 'error') {
          const errText = String(msg.error || 'Jonli aloqa xatosi.');
          setError(errText);
          onNotifyRef.current(errText);
          stopCall();
        } else if (type === 'closed') {
          stopCall();
        }
      };

      ws.onerror = () => {
        setError('Jonli aloqa serveriga ulanib bo‘lmadi.');
        stopCall();
      };
      ws.onclose = () => {
        if (wsRef.current === ws) stopCall();
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Mikrofon ulanmadi.';
      setError(msg);
      onNotifyRef.current(msg);
      stopCall();
    }
  }, [enabled, connected, connecting, workspaceId, briefing?.readySummary, clearScheduledAudio, playLivePcmChunk, stopBriefingAudio, stopCall]);

  const toggleCall = useCallback(() => {
    if (connected || connecting) {
      stopCall();
    } else {
      void startCall();
    }
  }, [connected, connecting, startCall, stopCall]);

  const speakBriefing = useCallback(async () => {
    if (ttsPlaying) {
      stopBriefingAudio();
      return;
    }
    if (!briefing) return;
    stopBriefingAudio();
    const token = beginSpeech();
    setTtsBusy(true);
    try {
      const turns: Array<{ speaker: AgentKind; text: string }> =
        briefing.dialogue.length >= 2
          ? briefing.dialogue.slice(0, 6).map((d) => ({ speaker: d.speaker, text: d.text }))
          : [{ speaker: 'boss', text: briefing.readySummary || briefing.headline }];
      const { audioBase64, mimeType } = await synthesizeRoundtableTtsApi(turns);
      if (!isCurrentSpeech(token)) return;
      const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
      ttsAudioRef.current = audio;
      setTtsPlaying(true);
      audio.onended = () => {
        if (ttsAudioRef.current === audio) ttsAudioRef.current = null;
        setTtsPlaying(false);
      };
      audio.onerror = () => {
        if (ttsAudioRef.current === audio) ttsAudioRef.current = null;
        setTtsPlaying(false);
      };
      await playExclusive(audio, token);
    } catch (err) {
      if (!isCurrentSpeech(token)) return;
      setTtsPlaying(false);
      onNotifyRef.current(err instanceof Error ? err.message : 'Ovoz yaratib bo‘lmadi.');
    } finally {
      setTtsBusy(false);
    }
  }, [briefing, ttsPlaying, stopBriefingAudio]);

  const applyBriefingTask = useCallback(async (task: PendingTaskAction) => {
    try {
      const note = await executeTaskAction(task, recordsRef.current, onSaveRef.current);
      onNotifyRef.current(`✅ ${note}`);
    } catch {
      onNotifyRef.current('Vazifani qo‘shib bo‘lmadi.');
    }
  }, []);

  const sendBriefingTelegram = useCallback(async () => {
    if (!briefing?.recommendedBotText) return;
    try {
      await sendTelegramBotApi(briefing.recommendedBotText);
      onNotifyRef.current('Xulosa Telegram Botga yuborildi!');
    } catch (err) {
      onNotifyRef.current(err instanceof Error ? err.message : 'Telegram Bot ulanmagan.');
    }
  }, [briefing?.recommendedBotText]);

  return {
    status,
    connected,
    connecting,
    lastTranscript,
    error,
    briefing,
    briefingBusy,
    ttsPlaying,
    ttsBusy,
    startCall,
    stopCall,
    toggleCall,
    refreshBriefing,
    speakBriefing,
    stopBriefingAudio,
    applyBriefingTask,
    sendBriefingTelegram,
  };
}

const SPEAKER_BADGE_COLORS: Record<AgentKind, string> = {
  boss: '#f43f5e',
  ops: '#6a35e8',
  stats: '#10b981',
  tasks: '#f59e0b',
};

export function BossAsosiyCard({
  boss,
  onOpenAgents,
}: {
  boss: GlobalBossState;
  onOpenAgents: () => void;
}) {
  const statusLabel =
    boss.status === 'speaking'
      ? 'Gapirmoqda...'
      : boss.status === 'thinking'
        ? 'O‘ylamoqda...'
        : boss.status === 'listening'
          ? 'Sizni eshityapti'
          : boss.status === 'connecting'
            ? 'Ulanmoqda...'
            : 'Tayyor — bosing';

  return (
    <div
      className="rounded-2xl p-3 my-2.5 text-white relative overflow-hidden"
      style={{
        background: boss.connected
          ? 'linear-gradient(135deg, #be123c, #6a35e8 60%, #0f172a)'
          : 'linear-gradient(135deg, #1e1b4b, #4c1d95 58%, #be123c)',
        border: boss.connected ? '1.5px solid #fb7185' : '1px solid rgba(255,255,255,0.16)',
        boxShadow: boss.connected
          ? '0 8px 26px rgba(244,63,94,0.35)'
          : '0 6px 20px rgba(76,29,149,0.28)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className="bare flex items-center gap-2.5 text-left min-w-0 flex-1"
          onClick={boss.toggleCall}
        >
          <span
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
              boss.connected ? 'animate-pulse' : ''
            }`}
            style={{
              background: boss.connected
                ? 'rgba(255,255,255,0.22)'
                : 'linear-gradient(135deg, #f43f5e, #f59e0b)',
            }}
          >
            {boss.connected ? <Mic className="w-5 h-5" /> : <Crown className="w-5 h-5" />}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <b className="text-[14.5px] leading-tight truncate">Agentlar Boshlig‘i</b>
              {boss.connected && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              )}
            </div>
            <small className="text-white/80 text-[11px] block truncate">
              {statusLabel} · hamma bo‘limda birga
            </small>
          </div>
        </button>

        <button
          type="button"
          className={`bare rounded-xl px-3 py-2 text-[11.5px] font-bold flex items-center gap-1 shrink-0 ${
            boss.connected ? 'bg-rose-500/90 text-white' : 'bg-white text-[#1e1b4b]'
          }`}
          onClick={boss.toggleCall}
          disabled={boss.connecting}
        >
          {boss.connected ? (
            <>
              <PhoneOff className="w-3.5 h-3.5" /> Stop
            </>
          ) : (
            <>
              <Mic className="w-3.5 h-3.5" /> Gaplash
            </>
          )}
        </button>
      </div>

      {/* Live transcript while speaking */}
      {boss.connected && boss.lastTranscript && (
        <div className="mt-2 rounded-xl bg-black/25 px-2.5 py-1.5 text-[11.5px] text-white/90">
          {boss.lastTranscript}
        </div>
      )}

      {/* Autonomous Team Briefing */}
      {boss.briefing ? (
        <div className="mt-2.5 rounded-xl bg-black/25 p-2.5 border border-white/10">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1 truncate">
              <Sparkles className="w-3 h-3 shrink-0" />
              {boss.briefing.headline}
            </span>
            <button
              type="button"
              className="bare text-white/70 hover:text-white p-0.5 shrink-0"
              onClick={() => void boss.refreshBriefing(true)}
              disabled={boss.briefingBusy}
              title="Ichki majlisni yangilash"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${boss.briefingBusy ? 'animate-spin' : ''}`} />
            </button>
          </div>
          {boss.briefing.readySummary && (
            <p className="text-[11.5px] leading-snug text-white/90 m-0">
              {boss.briefing.readySummary}
            </p>
          )}
          {boss.briefing.dialogue.length > 0 && (
            <div className="mt-1.5 space-y-1">
              {boss.briefing.dialogue.slice(0, 6).map((d, i) => (
                <div key={i} className="text-[10.5px] leading-tight text-white/80">
                  <b style={{ color: SPEAKER_BADGE_COLORS[d.speaker] }}>{d.name}:</b> {d.text}
                </div>
              ))}
            </div>
          )}
          <div className="flex items-center gap-1.5 mt-2 flex-wrap">
            <button
              type="button"
              className="bare rounded-lg px-2 py-1 text-[10.5px] font-semibold bg-white/15 hover:bg-white/25 text-white flex items-center gap-1"
              onClick={() => void boss.speakBriefing()}
              disabled={boss.ttsBusy}
            >
              {boss.ttsPlaying ? (
                <>
                  <Square className="w-3 h-3 fill-current" /> To‘xtatish
                </>
              ) : (
                <>
                  <Volume2 className="w-3 h-3" /> {boss.ttsBusy ? 'Yuklanmoqda...' : '4 ovozda eshitish'}
                </>
              )}
            </button>
            {boss.briefing.recommendedBotText && (
              <button
                type="button"
                className="bare rounded-lg px-2 py-1 text-[10.5px] font-semibold bg-sky-500/25 hover:bg-sky-500/35 text-sky-100 flex items-center gap-1"
                onClick={() => void boss.sendBriefingTelegram()}
              >
                <Send className="w-3 h-3" /> Botga
              </button>
            )}
            <button
              type="button"
              className="bare rounded-lg px-2 py-1 text-[10.5px] font-semibold bg-white/10 hover:bg-white/20 text-white/90 ml-auto"
              onClick={onOpenAgents}
            >
              Xona ›
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-white/75">
          <span>
            {boss.briefingBusy
              ? 'Jamoa ichki tahlil tayyorlamoqda...'
              : 'Mijoz, kirim-chiqim, vazifa — ovozda ayting, darhol bajaraman.'}
          </span>
          <button
            type="button"
            className="bare text-white/90 underline shrink-0"
            onClick={onOpenAgents}
          >
            Xona ›
          </button>
        </div>
      )}
    </div>
  );
}

export function BossFloatingOrb({
  boss,
  onOpenBossRoom,
  onSelectAgent,
  onOpenScanner,
}: {
  boss: GlobalBossState;
  onOpenBossRoom: () => void;
  onSelectAgent?: (agent: AgentKind) => void;
  onOpenScanner?: () => void;
}) {
  const [open, setOpen] = useState(false);

  const label =
    boss.status === 'speaking'
      ? 'Gapirmoqda'
      : boss.status === 'thinking'
        ? 'O‘ylamoqda'
        : boss.status === 'listening'
          ? 'Tinglamoqda'
          : boss.status === 'connecting'
            ? 'Ulanmoqda'
            : 'Boshliq';

  const pickAgent = (agent: AgentKind) => {
    setOpen(false);
    if (onSelectAgent) onSelectAgent(agent);
    else onOpenBossRoom();
  };

  return (
    <div
      className="fixed z-40 flex flex-col items-end gap-2"
      style={{ right: 14, bottom: 78 }}
    >
      {open && (
        <div
          className="rounded-2xl p-2 shadow-2xl flex flex-col gap-1 min-w-[178px]"
          style={{
            background: 'rgba(15, 23, 42, 0.96)',
            border: '1px solid rgba(148, 163, 184, 0.25)',
            backdropFilter: 'blur(12px)',
          }}
        >
          <div className="flex items-center justify-between px-2 py-1 text-[10.5px] font-bold text-white/60 uppercase tracking-wide">
            <span>Agentlar paneli</span>
            <button type="button" className="bare text-white/60 hover:text-white" onClick={() => setOpen(false)}>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            className="bare rounded-xl px-2.5 py-2 text-[12px] font-semibold text-white flex items-center gap-2 hover:bg-white/10 text-left"
            onClick={() => pickAgent('boss')}
          >
            <Crown className="w-4 h-4 text-[#f43f5e] shrink-0" />
            <span>Boshliq</span>
          </button>
          <button
            type="button"
            className="bare rounded-xl px-2.5 py-2 text-[12px] font-semibold text-white flex items-center gap-2 hover:bg-white/10 text-left"
            onClick={() => pickAgent('ops')}
          >
            <Wallet className="w-4 h-4 text-[#10b981] shrink-0" />
            <span>Aziz (Sotuv/Kassa)</span>
          </button>
          <button
            type="button"
            className="bare rounded-xl px-2.5 py-2 text-[12px] font-semibold text-white flex items-center gap-2 hover:bg-white/10 text-left"
            onClick={() => pickAgent('stats')}
          >
            <BarChart3 className="w-4 h-4 text-[#38bdf8] shrink-0" />
            <span>Malika (Tahlil)</span>
          </button>
          <button
            type="button"
            className="bare rounded-xl px-2.5 py-2 text-[12px] font-semibold text-white flex items-center gap-2 hover:bg-white/10 text-left"
            onClick={() => pickAgent('tasks')}
          >
            <ListTodo className="w-4 h-4 text-[#f59e0b] shrink-0" />
            <span>Javohir (Vazifa)</span>
          </button>
          {onOpenScanner && (
            <button
              type="button"
              className="bare rounded-xl px-2.5 py-2 text-[12px] font-semibold text-white flex items-center gap-2 hover:bg-white/10 text-left"
              onClick={() => {
                setOpen(false);
                onOpenScanner();
              }}
            >
              <Camera className="w-4 h-4 text-[#a78bfa] shrink-0" />
              <span>Kamera / Skaner</span>
            </button>
          )}
          <div className="border-t border-white/10 mt-0.5 pt-1.5 flex flex-col gap-1.5">
            <div className="px-2 py-1 rounded-lg text-[10px] text-white/75 flex items-center justify-between gap-1.5" style={{ background: 'rgba(255,255,255,0.06)' }}>
              <span>Uyg‘otish: <b className="text-white">"Agent Boshlig‘i"</b></span>
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: boss.connected ? '#10b981' : 'rgba(148,163,184,0.6)' }}
                title={boss.connected ? 'Faol tinglamoqda' : 'Faqat chaqirilganda ishlaydi'}
              />
            </div>
            <button
              type="button"
              className="bare w-full rounded-xl px-2.5 py-2 text-[12px] font-bold text-white flex items-center justify-center gap-1.5"
              style={{
                background: boss.connected
                  ? 'linear-gradient(135deg, #f43f5e, #dc2626)'
                  : 'linear-gradient(135deg, #6a35e8, #2f6fe0)',
              }}
              onClick={() => {
                setOpen(false);
                boss.toggleCall();
              }}
            >
              {boss.connected ? (
                <>
                  <PhoneOff className="w-3.5 h-3.5" /> Aloqani uzish
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5" /> Jonli ovoz
                </>
              )}
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center gap-1.5">
        {boss.connected && (
          <button
            type="button"
            className="bare rounded-full px-2.5 py-1.5 text-[11px] font-bold text-white shadow-lg"
            style={{ background: 'rgba(15, 23, 42, 0.92)', border: '1px solid rgba(251,113,133,0.6)' }}
            onClick={onOpenBossRoom}
          >
            {label}
          </button>
        )}
        <button
          type="button"
          aria-label="Agentlar paneli"
          onClick={() => {
            if (boss.connected) {
              boss.toggleCall();
            } else {
              setOpen((v) => !v);
            }
          }}
          className={`bare rounded-full w-12 h-12 flex items-center justify-center text-white shadow-xl transition-transform active:scale-95 ${
            boss.connected ? 'animate-pulse' : ''
          }`}
          style={{
            background: boss.connected
              ? 'linear-gradient(135deg, #f43f5e, #6a35e8)'
              : 'linear-gradient(135deg, #1e1b4b, #f43f5e)',
            border: boss.connected ? '2px solid #fda4af' : '1.5px solid rgba(255,255,255,0.28)',
            boxShadow: boss.connected
              ? '0 6px 24px rgba(244,63,94,0.55)'
              : '0 6px 18px rgba(30,27,75,0.45)',
          }}
        >
          {boss.connected ? (
            boss.status === 'speaking' ? (
              <Volume2 className="w-5 h-5" />
            ) : (
              <Mic className="w-5 h-5" />
            )
          ) : (
            <Crown className="w-5 h-5" />
          )}
        </button>
        {boss.error && !boss.connected && (
          <span className="sr-only">
            <MicOff />
          </span>
        )}
      </div>
    </div>
  );
}
