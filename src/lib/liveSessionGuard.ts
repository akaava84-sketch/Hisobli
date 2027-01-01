/**
 * Ensures only ONE live voice WebSocket session runs at a time across GlobalBossController
 * and AgentsView (preventing double speech & double write execution), plus short-window
 * idempotency deduplication for agent actions.
 */

type StopFn = () => void;

let activeLiveOwner: string | null = null;
let activeLiveStop: StopFn | null = null;

export function acquireLiveSession(owner: string, stopFn: StopFn): void {
  if (activeLiveOwner && activeLiveOwner !== owner && activeLiveStop) {
    try {
      activeLiveStop();
    } catch {
      // ignore stale cleanup errors
    }
  }
  activeLiveOwner = owner;
  activeLiveStop = stopFn;
}

export function releaseLiveSession(owner: string): void {
  if (activeLiveOwner === owner) {
    activeLiveOwner = null;
    activeLiveStop = null;
  }
}

export function getActiveLiveOwner(): string | null {
  return activeLiveOwner;
}

const recentFingerprints = new Map<string, number>();

function pruneFingerprints(now: number): void {
  recentFingerprints.forEach((expiresAt, key) => {
    if (expiresAt <= now) recentFingerprints.delete(key);
  });
}

/**
 * Returns true if the exact same action fingerprint was already executed inside ttlMs.
 * Otherwise marks it executed and returns false.
 */
export function isDuplicateAction(fingerprint: string, ttlMs = 15000): boolean {
  const now = Date.now();
  pruneFingerprints(now);
  const existing = recentFingerprints.get(fingerprint);
  if (existing && existing > now) return true;
  recentFingerprints.set(fingerprint, now + ttlMs);
  return false;
}

export function clearActionFingerprint(fingerprint: string): void {
  recentFingerprints.delete(fingerprint);
}

/** Remember recent agent writes for instant undo/verification */
export interface ExecutedActionRecord {
  id: string;
  docId: string;
  docKind: string;
  opIndex: number;
  label: string;
  amount?: number;
  currency?: string;
  at: number;
}

const history: ExecutedActionRecord[] = [];

export function recordExecutedAction(item: Omit<ExecutedActionRecord, 'id' | 'at'>): void {
  history.unshift({
    ...item,
    id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    at: Date.now(),
  });
  if (history.length > 25) history.length = 25;
}

export function getRecentExecutedActions(): ExecutedActionRecord[] {
  return history.slice(0, 10);
}
