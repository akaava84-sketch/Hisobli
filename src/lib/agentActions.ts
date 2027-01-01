import {
  sendChatMessage,
  type ChatAuthContext,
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
} from './chatClient';
import {
  akCalc,
  akTotal,
  allSales,
  assetTotals,
  bal,
  cu,
  dmy,
  generateWorkerCode,
  getAks,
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
} from './daftarEngine';
import { makeId } from './format';
import {
  clearActionFingerprint,
  getRecentExecutedActions,
  isDuplicateAction,
  recordExecutedAction,
} from './liveSessionGuard';
import type { DaftarRecord } from './types';

function hashSaleNo(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (Math.imul(31, h) + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(h % 900000) + 100000;
}

function nowDT(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function opDateOnly(d?: string): string {
  const s = String(d || '').trim();
  const m = s.match(/^(\d{2}\.\d{2}\.\d{4})/);
  if (m) return m[1];
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return dmy(iso[1]);
  return s.slice(0, 10);
}

function opSignature(o: RawOp): string {
  const kind = o.av
    ? 'av'
    : o.avq
      ? 'avq'
      : o.fine
        ? 'fine'
        : o.fp
          ? 'fp'
          : Number(o.a ?? 0) < 0
            ? 'neg'
            : 'pos';
  return `${kind}|${r2(Math.abs(Number(o.a ?? 0)))}|${cu(o)}|${opDateOnly(o.d)}`;
}

export function findDuplicateOpIndices(ops: RawOp[]): number[] {
  const seen = new Map<string, number>();
  const dups: number[] = [];
  ops.forEach((o, idx) => {
    if (o.x || !Number.isFinite(Number(o.a ?? NaN)) || Number(o.a ?? 0) === 0) return;
    const sig = opSignature(o);
    if (seen.has(sig)) {
      dups.push(idx);
    } else {
      seen.set(sig, idx);
    }
  });
  return dups;
}

function opTypeLabel(o: RawOp, recKind?: string): string {
  if (o.av) return 'Avans berildi';
  if (o.avq) return 'Avans qoplandi';
  if (o.fine) return 'Jarima';
  if (o.fp) return 'Jarima qoplandi';
  if (recKind === 'x') return Number(o.a ?? 0) >= 0 ? 'Ishlab topilgan' : 'To‘lov';
  if (recKind === 't') return Number(o.a ?? 0) >= 0 ? 'Qarz olindi' : 'Pul berildi';
  if (recKind === 'm') return Number(o.a ?? 0) >= 0 ? 'Qarz' : 'To‘lov';
  return Number(o.a ?? 0) >= 0 ? 'Kirim' : 'Chiqim';
}

export function buildBusinessSnapshot(
  records: DaftarRecord[],
  workspaceName: string,
): Record<string, unknown> {
  const h = holat(records);
  const kOps = kassaAll(records).filter((o) => !o.x && cu(o) === 'UZS');
  const kIn = r2(kOps.filter((o) => Number(o.a ?? 0) > 0).reduce((s, o) => s + Number(o.a ?? 0), 0));
  const kOut = r2(kOps.filter((o) => Number(o.a ?? 0) < 0).reduce((s, o) => s + Math.abs(Number(o.a ?? 0)), 0));
  const prods = getProds(records);
  const stockVal = Math.round(prods.reduce((s, o) => s + o.q * (o.c || 0), 0));
  const aks = getAks(records);
  const akVal = akTotal(records);
  const assetsInfo = assetTotals(records);
  const sales = allSales(records);
  const salesTotal = r2(sales.reduce((s, sl) => s + Number(sl.total || 0), 0));
  const orders = ordersList(records);
  const openOrders = orders.filter((o) => (o.st || 0) < 2);
  const lossDoc = records.find((r) => r.id === 'yoqotish');
  const lossOps = getOps(lossDoc).filter((o) => !o.x);

  const clients = getPeopleByKind(records, 'm')
    .map((p) => ({
      id: p.id,
      kind: 'm' as const,
      name: p.n || 'Mijoz',
      debtUzs: bal(p, 'UZS'),
      debtUsd: bal(p, 'USD'),
      phone: p.ph || '',
      telegram: p.tg || '',
      dupCount: findDuplicateOpIndices(getOps(p)).length,
    }))
    .sort((a, b) => Math.abs(b.debtUzs) + Math.abs(b.debtUsd) - (Math.abs(a.debtUzs) + Math.abs(a.debtUsd)))
    .slice(0, 50);

  const suppliers = getPeopleByKind(records, 't')
    .map((p) => ({
      id: p.id,
      kind: 't' as const,
      name: p.n || 'Ta’minotchi',
      debtUzs: bal(p, 'UZS'),
      debtUsd: bal(p, 'USD'),
      phone: p.ph || '',
      telegram: p.tg || '',
      dupCount: findDuplicateOpIndices(getOps(p)).length,
    }))
    .sort((a, b) => Math.abs(b.debtUzs) + Math.abs(b.debtUsd) - (Math.abs(a.debtUzs) + Math.abs(a.debtUsd)))
    .slice(0, 50);

  const workers = getPeopleByKind(records, 'x').map((w) => ({
    id: w.id,
    kind: 'x' as const,
    name: w.n || 'Xodim',
    salaryDue: bal(w, 'UZS'),
    salaryDueUsd: bal(w, 'USD'),
    advanceDue: workerAdvDue(w),
    finesDue: workerDueFines(w),
    phone: w.ph || '',
    telegram: w.tg || '',
    dupCount: findDuplicateOpIndices(getOps(w)).length,
  }));

  const catTotals: Record<string, number> = {};
  kOps
    .filter((o) => Number(o.a ?? 0) < 0)
    .forEach((o) => {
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
      accessoriesCount: aks.length,
      accessoriesValue: akVal,
      totalWarehouse: stockVal + akVal,
      topProducts: prods.slice(0, 40).map((p) => ({
        name: p.n,
        qty: p.q,
        unit: p.u || 'dona',
        cost: p.c,
        sell: p.s,
        code: p.code || '',
        location: p.location || '',
      })),
      accessories: aks.slice(0, 40).map((a) => ({
        id: a.id,
        name: a.n,
        qty: akCalc(a).q,
        unit: a.u || 'dona',
        code: a.code || '',
        location: a.location || '',
      })),
    },
    assets: {
      count: assetsInfo.totalCount,
      rows: assetsInfo.itemRows,
      totalUZS: assetsInfo.totalUZS,
      totalUSD: assetsInfo.totalUSD,
      mostExpensive: assetsInfo.mostExpensive
        ? {
            name: assetsInfo.mostExpensive.n,
            value: assetsInfo.mostExpensive.val,
            currency: assetsInfo.mostExpensive.u,
            location: assetsInfo.mostExpensive.location || '',
          }
        : null,
      byLocation: assetsInfo.byLocation,
      list: assetsInfo.list.slice(0, 30).map((a) => ({
        name: a.n,
        qty: a.q,
        value: a.val,
        currency: a.u,
        code: a.code || '',
        location: a.location || '',
        ownerName: a.ownerName || '',
      })),
    },
    brak: {
      count: lossOps.length,
      recent: lossOps.slice(-8).map((o) => ({
        name: o.bName || o.c || 'Brak',
        qty: o.bQty ?? 0,
        loss: o.a ?? 0,
        currency: cu(o),
        date: o.d || '',
      })),
    },
    sales: {
      receiptCount: sales.length,
      totalRevenue: salesTotal,
      recent: sales.slice(-8).map((s) => ({
        no: s.no,
        who: s.who || '',
        total: s.total || 0,
        debt: s.debt || 0,
        currency: cu(s),
        date: s.d || '',
        items: s.c || '',
      })),
    },
    orders: {
      total: orders.length,
      openCount: openOrders.length,
      openRecent: openOrders.slice(0, 10).map((o) => ({
        id: o.id || '',
        name: o.name,
        when: o.when,
        note: o.note,
        items: o.items || [],
      })),
    },
    topExpenseCategories: Object.entries(catTotals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([category, amount]) => ({ category, amount })),
    topCustomersWithDebt: clients,
    topSuppliersWithDebt: suppliers,
    employees: workers,
    recentAgentActions: getRecentExecutedActions().slice(0, 6),
  };
}

function normalizeKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/['‘’ʻ`"]/g, '')
    .replace(/\b(aka|opa|uka|singil|mijoz|klent|taminotchi|ta'minotchi|xodim|mahsulot|tovar|yuk|aksessuar|asesuar|asset)\b/g, '')
    .replace(/[^a-z0-9а-яё]/gi, '');
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[b.length];
}

function bestFuzzyIndex<T>(
  items: T[],
  getName: (item: T) => string,
  getCode: ((item: T) => string) | undefined,
  query: string,
): { index: number; candidates: T[] } {
  const qRaw = String(query || '').trim().toLowerCase();
  const qNorm = normalizeKey(qRaw);
  if (!items.length || !qRaw) return { index: -1, candidates: items.slice(0, 5) };

  if (getCode) {
    const codeIdx = items.findIndex((it) => {
      const c = String(getCode(it) || '').trim().toLowerCase();
      return c && c === qRaw;
    });
    if (codeIdx >= 0) return { index: codeIdx, candidates: [items[codeIdx]] };
  }

  const exactIdx = items.findIndex((it) => String(getName(it) || '').trim().toLowerCase() === qRaw);
  if (exactIdx >= 0) return { index: exactIdx, candidates: [items[exactIdx]] };

  const normIdx = items.findIndex((it) => normalizeKey(getName(it)) === qNorm && qNorm.length > 0);
  if (normIdx >= 0) return { index: normIdx, candidates: [items[normIdx]] };

  const subIndices = items
    .map((it, idx) => ({ idx, n: normalizeKey(getName(it)) }))
    .filter(({ n }) => n && qNorm && (n.includes(qNorm) || (n.length >= 3 && qNorm.includes(n))));
  if (subIndices.length === 1) {
    return { index: subIndices[0].idx, candidates: [items[subIndices[0].idx]] };
  }
  if (subIndices.length > 1) {
    return { index: -1, candidates: subIndices.slice(0, 5).map((s) => items[s.idx]) };
  }

  const scored = items
    .map((it, idx) => {
      const n = normalizeKey(getName(it));
      if (!n || !qNorm) return { idx, ratio: 0, dist: 99 };
      const dist = levenshtein(qNorm, n);
      const ratio = 1 - dist / Math.max(qNorm.length, n.length, 1);
      return { idx, ratio, dist };
    })
    .filter((x) => x.ratio >= 0.58 || x.dist <= 2)
    .sort((a, b) => b.ratio - a.ratio);

  if (scored.length === 1 && scored[0].ratio >= 0.62) {
    return { index: scored[0].idx, candidates: [items[scored[0].idx]] };
  }
  if (scored.length > 1 && scored[0].ratio >= 0.72 && scored[0].ratio - scored[1].ratio >= 0.12) {
    return { index: scored[0].idx, candidates: scored.slice(0, 5).map((s) => items[s.idx]) };
  }
  return { index: -1, candidates: scored.slice(0, 5).map((s) => items[s.idx]) };
}

export function findPersonByFuzzyQuery(
  records: DaftarRecord[],
  query: string,
  preferredKind?: 'm' | 't' | 'x',
  explicitId?: string,
): { matched?: DaftarRecord; candidates: DaftarRecord[] } {
  const pool = preferredKind
    ? getPeopleByKind(records, preferredKind)
    : [...getPeopleByKind(records, 'm'), ...getPeopleByKind(records, 't'), ...getPeopleByKind(records, 'x')];

  const idClean = (explicitId || '').trim();
  if (idClean) {
    const byId =
      pool.find((p) => p.id === idClean) ||
      records.find((r) => (r.k === 'm' || r.k === 't' || r.k === 'x') && r.id === idClean);
    if (byId) return { matched: byId, candidates: [byId] };
  }

  const res = bestFuzzyIndex(pool, (p) => p.n || '', (p) => p.ph || '', query);
  return {
    matched: res.index >= 0 ? pool[res.index] : undefined,
    candidates: res.candidates,
  };
}

export function searchAllBusinessRecords(
  records: DaftarRecord[],
  query: string,
  targetKind?: string,
): Record<string, unknown> {
  const q = String(query || '').trim();
  const kind = String(targetKind || '').toLowerCase();
  const results: Array<Record<string, unknown>> = [];

  if (!kind || kind === 'm' || kind === 't' || kind === 'x') {
    const peoplePool =
      kind === 'm' || kind === 't' || kind === 'x'
        ? getPeopleByKind(records, kind)
        : [...getPeopleByKind(records, 'm'), ...getPeopleByKind(records, 't'), ...getPeopleByKind(records, 'x')];
    const qNorm = normalizeKey(q);
    peoplePool
      .map((p) => {
        const pn = normalizeKey(p.n || '');
        let score = 0;
        if (!qNorm) score = 1;
        else if (p.id === q || (p.ph && p.ph.includes(q))) score = 100;
        else if (pn === qNorm) score = 99;
        else if (pn.includes(qNorm) || (pn.length >= 3 && qNorm.includes(pn))) score = 85;
        else {
          const dist = levenshtein(qNorm, pn);
          const ratio = 1 - dist / Math.max(qNorm.length, pn.length, 1);
          if (ratio >= 0.55 || dist <= 2) score = Math.round(ratio * 80);
        }
        return { p, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .forEach(({ p }) => {
        const ops = getOps(p);
        const dupIndices = findDuplicateOpIndices(ops);
        results.push({
          id: p.id,
          kind: p.k,
          name: p.n,
          phone: p.ph || '',
          balanceUZS: bal(p, 'UZS'),
          balanceUSD: bal(p, 'USD'),
          ...(p.k === 'x' ? { advanceDue: workerAdvDue(p), finesDue: workerDueFines(p) } : {}),
          duplicateCount: dupIndices.length,
          recentOps: ops
            .map((o, idx) => ({
              opIndex: idx,
              type: opTypeLabel(o, p.k),
              amount: Number(o.a ?? 0),
              currency: cu(o),
              date: o.d || '',
              note: o.c || '',
              isDuplicate: dupIndices.includes(idx),
            }))
            .slice(-8),
        });
      });
  }

  if (!kind || kind === 'p') {
    const prods = getProds(records);
    const qNorm = normalizeKey(q);
    prods
      .filter((p) => !qNorm || normalizeKey(p.n).includes(qNorm) || (p.code || '').toLowerCase().includes(q.toLowerCase()) || levenshtein(qNorm, normalizeKey(p.n)) <= 2)
      .slice(0, 8)
      .forEach((p) => {
        results.push({ kind: 'p', name: p.n, qty: p.q, unit: p.u || 'dona', cost: p.c, sell: p.s, code: p.code || '', location: p.location || '' });
      });
  }

  if (!kind || kind === 'ak') {
    const aks = getAks(records);
    const qNorm = normalizeKey(q);
    aks
      .filter((a) => !qNorm || normalizeKey(a.n).includes(qNorm) || (a.code || '').toLowerCase().includes(q.toLowerCase()) || levenshtein(qNorm, normalizeKey(a.n)) <= 2)
      .slice(0, 8)
      .forEach((a) => {
        results.push({ kind: 'ak', id: a.id, name: a.n, qty: akCalc(a).q, unit: a.u || 'dona', code: a.code || '', location: a.location || '' });
      });
  }

  if (!kind || kind === 'as') {
    const assets = assetTotals(records).list;
    const qNorm = normalizeKey(q);
    assets
      .filter((a) => !qNorm || normalizeKey(a.n).includes(qNorm) || (a.code || '').toLowerCase().includes(q.toLowerCase()) || levenshtein(qNorm, normalizeKey(a.n)) <= 2)
      .slice(0, 8)
      .forEach((a) => {
        results.push({ kind: 'as', id: a.id, name: a.n, qty: a.q, value: a.val, currency: a.u, code: a.code || '', location: a.location || '' });
      });
  }

  if (kind === 'y' || kind === 'brak') {
    const lossOps = getOps(records.find((r) => r.id === 'yoqotish')).filter((o) => !o.x);
    results.push({
      kind: 'y',
      count: lossOps.length,
      recentOps: lossOps.map((o, idx) => ({ opIndex: idx, name: o.bName || o.c, qty: o.bQty, loss: o.a, currency: cu(o), date: o.d })).slice(-10),
    });
  }

  if (kind === 'c' || kind === 'kassa') {
    const kDoc = records.find((r) => r.id === `kassa-${ymd().slice(0, 7)}`);
    const kOps = getOps(kDoc).filter((o) => !o.x);
    const dupIdx = findDuplicateOpIndices(kOps);
    results.push({
      kind: 'c',
      docId: kDoc?.id || `kassa-${ymd().slice(0, 7)}`,
      duplicateCount: dupIdx.length,
      recentOps: kOps.map((o, idx) => ({ opIndex: idx, amount: o.a, currency: cu(o), category: o.g, note: o.c, date: o.d, isDuplicate: dupIdx.includes(idx) })).slice(-10),
    });
  }

  return { found: results.length, matches: results };
}

export async function executeFinanceAction(
  act: PendingFinanceAction,
  records: DaftarRecord[],
  onSaveRecord: (id: string, payload: Record<string, unknown>) => Promise<void>,
): Promise<string> {
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(act.date) ? act.date : ymd();

  if (act.type === 'cash_in' || act.type === 'cash_out') {
    const fp = `cash|${act.type}|${r2(Math.abs(act.amount))}|${act.currency || 'UZS'}|${targetDate}|${normalizeKey(act.note || act.summary)}`;
    if (isDuplicateAction(fp, 15000)) {
      return `Takroriy amal bloklandi (allaqachon kiritilgan): ${act.summary}`;
    }
    const docId = `kassa-${targetDate.slice(0, 7)}`;
    const existingDoc = records.find((r) => r.id === docId);
    const beforeOps = getOps(existingDoc);
    const signedAmt = act.type === 'cash_in' ? Math.abs(act.amount) : -Math.abs(act.amount);
    const entry: RawOp = {
      a: r2(signedAmt),
      u: act.currency || 'UZS',
      g: act.category || (act.type === 'cash_in' ? 'Umumiy kirimlar' : 'Boshqa'),
      m: 'Naqd',
      c: act.note || act.summary,
      d: dmy(targetDate),
    };
    const nextOps = [...beforeOps, entry];
    try {
      await onSaveRecord(docId, {
        k: 'c',
        n: '',
        ph: '',
        ops: nextOps,
        at: Date.now(),
      });
      recordExecutedAction({ docId, docKind: 'c', opIndex: nextOps.length - 1, label: act.summary, amount: signedAmt, currency: act.currency || 'UZS' });
    } catch (err) {
      clearActionFingerprint(fp);
      throw err;
    }
    const dups = findDuplicateOpIndices(nextOps);
    const dupWarn = dups.includes(nextOps.length - 1) ? ' ⚠️ Diqqat: shunga o‘xshash yozuv bugun allaqachon bor!' : '';
    return (act.type === 'cash_in' ? `Kirim kassaga saqlandi: ${act.summary}` : `Chiqim kassaga saqlandi: ${act.summary}`) + dupWarn;
  }

  // Buyurtma (supports single or multi-item!)
  const whenDate = /^\d{4}-\d{2}-\d{2}$/.test(act.when || '') ? act.when! : targetDate;
  const orderItems =
    Array.isArray(act.items) && act.items.length > 0
      ? act.items
          .filter((it) => it && String(it.name || '').trim())
          .map((it) => ({
            n: String(it.name).trim(),
            q: Math.max(0.01, Number(it.qty) || 1),
            price: Math.max(0, Number(it.unitPrice) || 0),
          }))
      : [
          {
            n: act.itemName || act.summary || 'Buyurtma',
            q: act.qty && act.qty > 0 ? act.qty : 1,
            price:
              act.unitPrice && act.unitPrice > 0
                ? act.unitPrice
                : act.amount > 0
                  ? r2(act.amount / (act.qty && act.qty > 0 ? act.qty : 1))
                  : 0,
          },
        ];

  const custLookup = act.customer ? findPersonByFuzzyQuery(records, act.customer, 'm') : { matched: undefined };
  const custName = custLookup.matched?.n || act.customer || act.summary || 'Buyurtma';
  const totalOrderAmt = r2(orderItems.reduce((s, it) => s + it.q * it.price, 0));
  const fp = `order|${normalizeKey(custName)}|${totalOrderAmt}|${whenDate}|${orderItems.map((i) => `${normalizeKey(i.n)}${i.q}`).join(',')}`;
  if (isDuplicateAction(fp, 15000)) {
    return `Takroriy buyurtma bloklandi (allaqachon saqlangan): ${custName}`;
  }

  const docId = `buyurtma-${whenDate.slice(0, 7)}`;
  const existingDoc = records.find((r) => r.id === docId);
  const beforeOps = getOps(existingDoc);
  const entry: RawOp = {
    id: uid(),
    name: custName,
    phone: act.phone || custLookup.matched?.ph || '',
    src: 'm',
    when: whenDate,
    addr: act.addr || '',
    note: act.note || act.summary,
    st: 0,
    items: orderItems,
    made: stampRu(),
    u: act.currency || 'UZS',
  };
  const nextOps = [...beforeOps, entry];
  try {
    await onSaveRecord(docId, {
      k: 'o',
      n: '',
      ph: '',
      ops: nextOps,
      at: Date.now(),
    });
    recordExecutedAction({ docId, docKind: 'o', opIndex: nextOps.length - 1, label: `Buyurtma: ${custName} (${orderItems.length} xil)`, amount: totalOrderAmt, currency: act.currency || 'UZS' });
  } catch (err) {
    clearActionFingerprint(fp);
    throw err;
  }
  return `Yangi buyurtma saqlandi: ${custName} — ${orderItems.map((i) => `${i.n} ×${i.q}`).join(', ')} (${totalOrderAmt.toLocaleString('ru-RU')} ${act.currency || 'UZS'})`;
}

/**
 * Worker-specific entries with EXACT WorkerDetailView.tsx flags:
 * - advance_give -> av: 1, a: -amount (NEVER counted in Ishlab topilgan!)
 * - advance_repay -> avq: 1, a: +amount
 * - fine_add -> fine: 1, a: -amount
 * - fine_pay -> fp: 1, a: +amount
 * - earn -> a: +amount (Ishlab topilgan)
 * - pay -> a: -amount (To‘lov)
 */
export async function executeWorkerEntryAction(
  entry: PendingWorkerEntryAction,
  records: DaftarRecord[],
  onSaveRecord: (id: string, payload: Record<string, unknown>) => Promise<void>,
): Promise<string> {
  const lookup = findPersonByFuzzyQuery(records, entry.workerName, 'x', entry.workerId);
  const worker = lookup.matched;
  if (!worker) {
    const hints = lookup.candidates.map((c) => c.n).join(', ');
    throw new Error(
      `Xodim topilmadi: "${entry.workerName}".` + (hints ? ` O‘xshash xodimlar: ${hints}.` : ''),
    );
  }
  const amount = Math.abs(Number(entry.amount) || 0);
  if (amount <= 0) throw new Error('Summa 0 dan katta bo‘lishi kerak.');
  const cur = entry.currency === 'USD' ? 'USD' : 'UZS';
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(entry.date) ? entry.date : ymd();

  const fp = `worker|${worker.id}|${entry.entryType}|${r2(amount)}|${cur}|${targetDate}`;
  if (isDuplicateAction(fp, 15000)) {
    return `Takroriy xodim yozuvi bloklandi (allaqachon saqlangan): ${worker.n} ${amount.toLocaleString('ru-RU')} ${cur}`;
  }

  const dStr = `${dmy(targetDate)} ${stampRu().slice(11) || '12:00'}`;
  const note = (entry.note || '').trim();
  let op: RawOp;
  let label = '';
  if (entry.entryType === 'advance_give') {
    op = { a: -r2(amount), u: cur, av: 1, c: note || 'Avans berildi', d: dStr, m: 'Naqd' };
    label = 'Avans berildi';
  } else if (entry.entryType === 'advance_repay') {
    op = { a: r2(amount), u: cur, avq: 1, c: note || 'Avans qoplandi', d: dStr, m: 'Naqd' };
    label = 'Avans qoplandi';
  } else if (entry.entryType === 'fine_add') {
    op = { a: -r2(amount), u: cur, fine: 1, c: note.startsWith('Jarima:') ? note : `Jarima: ${note || 'Tartib'}`, d: dStr, m: 'Naqd' };
    label = 'Jarima yozildi';
  } else if (entry.entryType === 'fine_pay') {
    op = { a: r2(amount), u: cur, fp: 1, c: note || 'Jarima qoplandi', d: dStr, m: 'Naqd' };
    label = 'Jarima qoplandi';
  } else if (entry.entryType === 'earn') {
    op = { a: r2(amount), u: cur, c: note || 'Ishlab topilgan', d: dStr, m: 'Ish' };
    label = 'Ishlab topilgan';
  } else {
    op = { a: -r2(amount), u: cur, c: note || 'To‘lov berildi', d: dStr, m: 'Naqd' };
    label = 'To‘lov berildi';
  }

  const beforeOps = getOps(worker);
  const nextOps = [...beforeOps, op];
  try {
    await onSaveRecord(worker.id, {
      ...worker,
      k: 'x',
      n: worker.n || entry.workerName,
      ph: worker.ph || '',
      ops: nextOps,
      at: Date.now(),
    });
    recordExecutedAction({ docId: worker.id, docKind: 'x', opIndex: nextOps.length - 1, label: `${worker.n}: ${label}`, amount: op.a, currency: cur });
  } catch (err) {
    clearActionFingerprint(fp);
    throw err;
  }

  const updated = { ...worker, ops: nextOps as unknown as Record<string, unknown>[] };
  if (entry.entryType === 'advance_give' || entry.entryType === 'advance_repay') {
    return `Xodim ${worker.n} — ${label}: ${amount.toLocaleString('ru-RU')} ${cur} (Avans qoldig‘i: ${workerAdvDue(updated).toLocaleString('ru-RU')} ${cur}, Ishlab topilganga qo‘shilmadi!)`;
  }
  if (entry.entryType === 'fine_add' || entry.entryType === 'fine_pay') {
    return `Xodim ${worker.n} — ${label}: ${amount.toLocaleString('ru-RU')} ${cur} (To‘lanmagan jarima: ${workerDueFines(updated).toLocaleString('ru-RU')} ${cur})`;
  }
  return `Xodim ${worker.n} — ${label}: ${amount.toLocaleString('ru-RU')} ${cur} (Olishi kerak: ${bal(updated, cur).toLocaleString('ru-RU')} ${cur})`;
}

/**
 * Debt / balance updates for customer ('m'), supplier ('t'), or worker ('x').
 * Guards against duplicate writes & auto-routes worker avans/fine notes to proper flags!
 */
export async function executeDebtAction(
  debt: PendingDebtAction,
  records: DaftarRecord[],
  onSaveRecord: (id: string, payload: Record<string, unknown>) => Promise<void>,
): Promise<string> {
  const preferredKind: 'm' | 't' | 'x' | undefined =
    debt.targetKind === 't' || debt.targetKind === 'x' || debt.targetKind === 'm'
      ? debt.targetKind
      : undefined;

  let lookup = findPersonByFuzzyQuery(records, debt.customerName, preferredKind, debt.customerId);
  if (!lookup.matched && preferredKind) {
    const anyLookup = findPersonByFuzzyQuery(records, debt.customerName, undefined, debt.customerId);
    if (anyLookup.matched) lookup = anyLookup;
  }

  const matched = lookup.matched;
  if (!matched) {
    const kindWord =
      preferredKind === 't'
        ? 'Ta’minotchi'
        : preferredKind === 'x'
          ? 'Xodim'
          : preferredKind === 'm'
            ? 'Mijoz'
            : 'Mijoz/Ta’minotchi/Xodim';
    const hintNames = lookup.candidates
      .map((c) => `${c.n} (${c.k === 't' ? 'ta’minotchi' : c.k === 'x' ? 'xodim' : 'mijoz'})`)
      .join(', ');
    throw new Error(
      `${kindWord} topilmadi: "${debt.customerName || debt.customerId || 'noma’lum'}".` +
        (hintNames
          ? ` O‘xshash profillar: ${hintNames}. Aniq ism yoki ID ayting.`
          : ' Avval bu profilni yarating yoki aniq ismini yozing.'),
    );
  }

  const recKind: 'm' | 't' | 'x' = matched.k === 't' ? 't' : matched.k === 'x' ? 'x' : 'm';
  const noteLower = String(debt.note || '').toLowerCase();

  // Safety net: if a worker "avans" or "jarima" accidentally hits debtAction, route to exact worker flag!
  if (recKind === 'x') {
    if (/\b(avans|advance)\b/.test(noteLower)) {
      const isRepay = /qopla|qayt|uz/.test(noteLower) || debt.direction === 'debt_pay';
      return executeWorkerEntryAction(
        {
          id: debt.id,
          workerId: matched.id,
          workerName: matched.n || debt.customerName,
          entryType: isRepay ? 'advance_repay' : 'advance_give',
          amount: debt.amount,
          currency: debt.currency,
          note: debt.note,
          date: debt.date,
        },
        records,
        onSaveRecord,
      );
    }
    if (/\b(jarima|fine)\b/.test(noteLower)) {
      const isRepay = /qopla|qayt|tola|to‘la/.test(noteLower) || debt.direction === 'debt_pay';
      return executeWorkerEntryAction(
        {
          id: debt.id,
          workerId: matched.id,
          workerName: matched.n || debt.customerName,
          entryType: isRepay ? 'fine_pay' : 'fine_add',
          amount: debt.amount,
          currency: debt.currency,
          note: debt.note,
          date: debt.date,
        },
        records,
        onSaveRecord,
      );
    }
  }

  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(debt.date) ? debt.date : ymd();
  const cur = debt.currency === 'USD' ? 'USD' : 'UZS';
  const amount = Math.abs(Number(debt.amount) || 0);
  if (amount <= 0) throw new Error('Summa 0 dan katta bo‘lishi kerak.');

  const fp = `debt|${matched.id}|${debt.direction}|${r2(amount)}|${cur}|${targetDate}`;
  if (!debt.allowDuplicate && isDuplicateAction(fp, 15000)) {
    return `Takroriy amal bloklandi (allaqachon saqlangan): ${matched.n} ${amount.toLocaleString('ru-RU')} ${cur}`;
  }

  const beforeOps = getOps(matched);
  const beforeBal = bal(matched, cur);
  const signedAmt = debt.direction === 'debt_pay' ? -r2(amount) : r2(amount);
  const entry: RawOp = {
    a: signedAmt,
    u: cur,
    m:
      debt.direction === 'debt_pay'
        ? 'To‘lov'
        : recKind === 't'
          ? 'Ta’minotchi qarz'
          : recKind === 'x'
            ? 'Ishlab topilgan'
            : 'Qarz',
    c:
      debt.note ||
      (debt.direction === 'debt_pay'
        ? 'To‘lov qilindi (balans yangilandi)'
        : recKind === 't'
          ? 'Ta’minotchi hisobiga yozildi (buyurtmasiz)'
          : 'Qarzga berildi (buyurtmasiz)'),
    d: dmy(targetDate),
  };

  const nextOps = [...beforeOps, entry];
  try {
    await onSaveRecord(matched.id, {
      ...matched,
      k: recKind,
      n: matched.n || debt.customerName,
      ph: matched.ph || '',
      ops: nextOps,
      at: Date.now(),
    });
    recordExecutedAction({ docId: matched.id, docKind: recKind, opIndex: nextOps.length - 1, label: `${matched.n}: ${entry.m}`, amount: signedAmt, currency: cur });
  } catch (err) {
    clearActionFingerprint(fp);
    throw err;
  }

  const afterBal = bal({ ...matched, ops: nextOps as unknown as Record<string, unknown>[] }, cur);
  if (Math.abs(r2(afterBal - beforeBal) - signedAmt) > 0.01) {
    throw new Error(`Tekshiruv xatosi: ${matched.n} balansi kutilganidek o‘zgarmadi (${beforeBal} -> ${afterBal}).`);
  }
  const dups = findDuplicateOpIndices(nextOps);
  const dupWarn = dups.includes(nextOps.length - 1)
    ? ` ⚠️ Diqqat: ${matched.n}da bugun shunday yozuv ${dups.length + 1} ta bo‘lib qoldi! Keraksizini o‘chirishni xohlasangiz ayting.`
    : '';
  const kindLabel = recKind === 't' ? 'Ta’minotchi' : recKind === 'x' ? 'Xodim' : 'Mijoz';
  const dirLabel = debt.direction === 'debt_pay' ? 'to‘lov qilindi' : 'yozildi';
  return `${kindLabel} ${matched.n}: ${amount.toLocaleString('ru-RU')} ${cur} ${dirLabel} (tasdiqlandi: ${beforeBal.toLocaleString('ru-RU')} → ${afterBal.toLocaleString('ru-RU')} ${cur}).${dupWarn}`;
}

/**
 * Record Brak (defect/loss) matching CashboxView.tsx schema (`yoqotish`, k: 'y').
 * Deducts stock from `mahsulot` automatically if matched!
 */
export async function executeBrakAction(
  brak: PendingBrakAction,
  records: DaftarRecord[],
  onSaveRecord: (id: string, payload: Record<string, unknown>) => Promise<void>,
): Promise<string> {
  const name = (brak.productName || '').trim();
  const qty = Math.max(0.01, Number(brak.qty) || 0);
  if (!name || qty <= 0) throw new Error('Brak mahsulot nomi va soni kerak.');
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(brak.date) ? brak.date : ymd();
  const cur = brak.currency === 'USD' ? 'USD' : 'UZS';

  const fp = `brak|${normalizeKey(name)}|${r2(qty)}|${targetDate}`;
  if (isDuplicateAction(fp, 15000)) {
    return `Takroriy brak yozuvi bloklandi: ${name} (${qty})`;
  }

  const pDoc = records.find((r) => r.id === 'mahsulot');
  const pOps = getOps(pDoc).map((o) => ({ ...o }));
  const prodRes = bestFuzzyIndex(pOps, (o) => String(o.n || ''), (o) => String(o.code || ''), name);
  let matchedProd: RawOp | undefined;
  let deductedFromStock = false;
  if (brak.fromWarehouse !== false && prodRes.index >= 0) {
    matchedProd = pOps[prodRes.index];
    const nextQ = r2(Math.max(0, Number(matchedProd.q ?? 0) - qty));
    pOps[prodRes.index] = { ...matchedProd, q: nextQ };
    deductedFromStock = true;
  }

  const unit = brak.unit || String(matchedProd?.u || 'dona');
  const unitPrice =
    Number(brak.unitPrice) > 0
      ? Number(brak.unitPrice)
      : Number(matchedProd?.c ?? 0) > 0
        ? Number(matchedProd?.c)
        : Number(matchedProd?.s ?? 0);
  const lossVal = r2(qty * unitPrice);
  const dispName = String(matchedProd?.n || name);
  const lossDoc = records.find((r) => r.id === 'yoqotish');
  const lossOps = getOps(lossDoc);

  const entry: RawOp = {
    a: lossVal,
    u: cur,
    c: `Brak: ${dispName} ${qty} ${unit}${brak.reason ? ` (${brak.reason})` : ''}`,
    d: targetDate,
    m: deductedFromStock ? 'Ombor' : 'Qo‘shimcha',
    goods: 1,
    bName: dispName,
    bQty: qty,
    bUnit: unit,
    bPrice: unitPrice,
    bCustom: deductedFromStock ? 0 : 1,
  };

  try {
    if (deductedFromStock) {
      await onSaveRecord('mahsulot', { k: 'p', n: '', ph: '', ops: pOps, at: Date.now() });
    }
    const nextLossOps = [...lossOps, entry];
    await onSaveRecord('yoqotish', { k: 'y', n: '', ph: '', ops: nextLossOps, at: Date.now() });
    recordExecutedAction({ docId: 'yoqotish', docKind: 'y', opIndex: nextLossOps.length - 1, label: `Brak: ${dispName} ×${qty}`, amount: lossVal, currency: cur });
  } catch (err) {
    clearActionFingerprint(fp);
    throw err;
  }
  return `Brak yozildi: ${dispName} ${qty} ${unit} (ziyon: ${lossVal.toLocaleString('ru-RU')} ${cur}${deductedFromStock ? ', ombordan ayirildi' : ''}).`;
}

/**
 * Full multi-item Sale matching SalesView.tsx:
 * 1. Deducts stock from `mahsulot`
 * 2. Syncs customer debt if debt > 0
 * 3. Adds margin/revenue entry to `kassa-YYYY-MM` with `ref: sotuv-{no}`
 * 4. Adds receipt to `sotuv-YYYY-MM` (`k: 'h'`)
 */
export async function executeSaleAction(
  sale: PendingSaleAction,
  records: DaftarRecord[],
  onSaveRecord: (id: string, payload: Record<string, unknown>) => Promise<void>,
): Promise<string> {
  const cleanItems = (sale.items || [])
    .filter((i) => i && String(i.name || '').trim() && Number(i.qty) > 0)
    .map((i) => ({
      name: String(i.name).trim(),
      qty: r2(Number(i.qty)),
      price: r2(Math.max(0, Number(i.unitPrice) || 0)),
      cost: Number(i.cost) > 0 ? r2(Number(i.cost)) : 0,
    }));
  if (!cleanItems.length) throw new Error('Sotuv uchun kamida 1 ta tovar (nomi va soni) kerak.');

  const cur = sale.currency === 'USD' ? 'USD' : 'UZS';
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(sale.date) ? sale.date : ymd();
  const dtIso = nowDT();
  const dtStr = `${dmy(targetDate)} ${dtIso.slice(11)}`;
  const custLookup = sale.customerName || sale.customerId
    ? findPersonByFuzzyQuery(records, sale.customerName || '', 'm', sale.customerId)
    : { matched: undefined, candidates: [] };
  const customer = custLookup.matched;

  // Match products in warehouse & compute prices/costs
  const pDoc = records.find((r) => r.id === 'mahsulot');
  const pOps = getOps(pDoc).map((o) => ({ ...o }));
  let changedStock = false;
  const cart = cleanItems.map((it) => {
    const res = bestFuzzyIndex(pOps, (o) => String(o.n || ''), (o) => String(o.code || ''), it.name);
    const matched = res.index >= 0 ? pOps[res.index] : undefined;
    const price = it.price > 0 ? it.price : Number(matched?.s ?? 0);
    const cost = it.cost > 0 ? it.cost : Number(matched?.c ?? 0);
    if (matched) {
      pOps[res.index] = { ...matched, q: r2(Math.max(0, Number(matched.q ?? 0) - it.qty)) };
      changedStock = true;
    }
    return {
      n: String(matched?.n || it.name),
      q: it.qty,
      price,
      c: cost,
      u: String(matched?.u || 'dona'),
    };
  });

  const subTotal = r2(cart.reduce((s, x) => s + x.q * x.price, 0));
  const discNum = Math.max(0, Number(sale.discount) || 0);
  const grandTotal = r2(Math.max(0, subTotal - discNum));
  const payMethod = sale.payMethod || 'Naqd';
  const paidNum =
    payMethod === 'Nasiya'
      ? Math.max(0, Number(sale.paidAmount) || 0)
      : sale.paidAmount !== undefined && Number.isFinite(Number(sale.paidAmount))
        ? Math.max(0, Number(sale.paidAmount))
        : grandTotal;
  const debtNum = r2(Math.max(0, grandTotal - paidNum));

  if (debtNum > 0 && !customer) {
    throw new Error(`Nasiya/qarzga sotish (${debtNum.toLocaleString('ru-RU')} ${cur}) uchun bazadan mijoz topilmadi: "${sale.customerName || 'noma’lum'}".`);
  }

  const saleSummary = cart.map((x) => `${x.n} ${x.q}×${x.price}`).join(', ');
  const fp = `sale|${customer?.id || 'walkin'}|${grandTotal}|${cur}|${cart.map((c) => `${normalizeKey(c.n)}${c.q}`).join(',')}`;
  if (isDuplicateAction(fp, 15000)) {
    return `Takroriy sotuv bloklandi (allaqachon saqlangan): ${saleSummary}`;
  }

  const no = hashSaleNo(dtIso + saleSummary);
  try {
    if (changedStock) {
      await onSaveRecord('mahsulot', { k: 'p', n: '', ph: '', ops: pOps, at: Date.now() });
    }

    let prevBal: number | null = null;
    let nextBal: number | null = null;
    if (customer) {
      prevBal = bal(customer, cur);
      if (debtNum > 0) {
        nextBal = r2(prevBal + debtNum);
        await onSaveRecord(customer.id, {
          ...customer,
          k: 'm',
          ops: [
            ...getOps(customer),
            { a: debtNum, u: cur, c: `${saleSummary}${discNum ? ` (chegirma ${discNum})` : ''}`, m: payMethod, d: dtStr },
          ],
          at: Date.now(),
        });
      } else {
        nextBal = prevBal;
      }
    }

    const totalCost = cart.reduce((s, x) => s + x.q * (x.c || 0), 0);
    const fullMargin = r2(grandTotal - totalCost);
    const kAmt = totalCost > 0 ? fullMargin : paidNum || grandTotal;
    const kDocId = `kassa-${targetDate.slice(0, 7)}`;
    const kDoc = records.find((r) => r.id === kDocId);
    const whoLabel = customer?.n || sale.customerName || 'Tezkor sotuv';
    await onSaveRecord(kDocId, {
      k: 'c',
      n: '',
      ph: '',
      ops: [
        ...getOps(kDoc),
        {
          a: kAmt,
          u: cur,
          g: 'Savdo',
          m: payMethod,
          c:
            totalCost > 0
              ? `Marja: ${fullMargin.toLocaleString('ru-RU')} (tushum ${paidNum.toLocaleString('ru-RU')}/${grandTotal.toLocaleString('ru-RU')}) · ${whoLabel} · ${saleSummary}`
              : `Sotuv (tushum ${paidNum.toLocaleString('ru-RU')}/${grandTotal.toLocaleString('ru-RU')}) · ${whoLabel} · ${saleSummary}`,
          d: dtStr,
          ref: `sotuv-${no}`,
        },
      ],
      at: Date.now(),
    });

    const hDocId = `sotuv-${targetDate.slice(0, 7)}`;
    const hDoc = records.find((r) => r.id === hDocId);
    const nextHOps = [
      ...getOps(hDoc),
      {
        no,
        d: dtIso,
        cid: customer?.id || '',
        who: whoLabel,
        phone: customer?.ph || '',
        c: saleSummary,
        items: cart,
        total: grandTotal,
        debt: debtNum,
        u: cur,
        m: payMethod,
        prev: prevBal,
        next: nextBal,
      },
    ];
    await onSaveRecord(hDocId, { k: 'h', n: '', ph: '', ops: nextHOps, at: Date.now() });
    recordExecutedAction({ docId: hDocId, docKind: 'h', opIndex: nextHOps.length - 1, label: `Sotuv #${no}: ${whoLabel}`, amount: grandTotal, currency: cur });
  } catch (err) {
    clearActionFingerprint(fp);
    throw err;
  }

  return `Sotuv #${no} saqlandi: ${cart.length} xil tovar (${saleSummary}) · Jami ${grandTotal.toLocaleString('ru-RU')} ${cur}${debtNum > 0 ? `, qarzga: ${debtNum.toLocaleString('ru-RU')} ${cur}` : ''}${changedStock ? ' · Ombor kamaytirildi' : ''}.`;
}

/**
 * Full inventory adjustment for Products ('p'), Assets ('as'), and Accessories ('ak').
 * Fixes "aksessuardan ayir desam ayira olmadi" and supports fuzzy lookup + auto-create on add.
 */
export async function executeInventoryAction(
  inv: PendingInventoryAction,
  records: DaftarRecord[],
  onSaveRecord: (id: string, payload: Record<string, unknown>) => Promise<void>,
): Promise<string> {
  const name = (inv.name || '').trim();
  if (!name) throw new Error('Nomi ko‘rsatilmagan.');
  const qty = Math.max(0, Number(inv.qty) || 0);
  const fp = `inv|${inv.targetKind}|${inv.operation}|${normalizeKey(name)}|${r2(qty)}`;
  if (isDuplicateAction(fp, 12000)) {
    return `Takroriy ombor amali bloklandi: ${name} (${inv.operation} ${qty})`;
  }

  try {
    if (inv.targetKind === 'ak') {
      const existing = records.find((r) => r.id === 'aksessuar');
      const ops = (existing ? getOps(existing) : []).map((o) => ({ ...o })) as Array<Record<string, unknown>>;
      const res = bestFuzzyIndex(ops, (o) => String(o.n || ''), (o) => String(o.code || ''), inv.barcode || name);
      if (res.index >= 0) {
        const curItem = ops[res.index];
        if (inv.operation === 'delete') {
          const [removed] = ops.splice(res.index, 1);
          await onSaveRecord('aksessuar', { k: 'ak', n: '', ph: '', ops, at: Date.now() });
          return `Aksessuar o‘chirildi: «${String(removed?.n || name)}».`;
        }
        const curLog = Array.isArray(curItem.log) ? [...(curItem.log as Array<Record<string, unknown>>)] : [];
        const beforeQ = curLog.reduce((s, l) => s + (l.t === 'in' ? Number(l.q || 0) : l.t === 'out' ? -Number(l.q || 0) : 0), 0);
        const fixBase = curLog.filter((l) => l.t === 'fix').pop();
        const realBefore = fixBase ? Number(fixBase.q || 0) : beforeQ;
        if (inv.operation === 'subtract') {
          if (qty <= 0) throw new Error('Ayiriladigan son 0 dan katta bo‘lsin.');
          curLog.push({ t: 'out', q: qty, p: Number(inv.price || 0), d: ymd(), c: inv.note || 'AI orqali ishlatildi/ayirildi' });
        } else if (inv.operation === 'set') {
          curLog.push({ t: 'fix', q: qty, p: Number(inv.price || 0), d: ymd(), c: inv.note || 'AI qoldiq tuzatish' });
        } else if (inv.operation === 'add') {
          curLog.push({ t: 'in', q: qty > 0 ? qty : 1, p: Number(inv.price || 0), d: ymd(), c: inv.note || 'AI kirim' });
        } else if ((inv.operation === 'update' || inv.operation === 'rename') && qty > 0) {
          curLog.push({ t: 'fix', q: qty, p: Number(inv.price || 0), d: ymd(), c: inv.note || 'AI tahrir' });
        }
        const nextName = (inv.newName || '').trim() || String(curItem.n || name);
        ops[res.index] = {
          ...curItem,
          n: nextName,
          ...(inv.location ? { location: inv.location } : {}),
          ...(inv.ownerName ? { ownerName: inv.ownerName } : {}),
          ...(inv.barcode ? { code: inv.barcode } : {}),
          ...(inv.note ? { note: inv.note } : {}),
          log: curLog,
        };
        await onSaveRecord('aksessuar', { k: 'ak', n: '', ph: '', ops, at: Date.now() });
        const afterQ = inv.operation === 'set' || (qty > 0 && (inv.operation === 'update' || inv.operation === 'rename')) ? qty : inv.operation === 'subtract' ? r2(realBefore - qty) : inv.operation === 'add' ? r2(realBefore + (qty > 0 ? qty : 1)) : realBefore;
        recordExecutedAction({ docId: 'aksessuar', docKind: 'ak', opIndex: res.index, label: `Aksessuar ${nextName}: ${inv.operation}` });
        return `Aksessuar yangilandi: «${String(curItem.n)}»${nextName !== String(curItem.n) ? ` → «${nextName}»` : ''} (qoldiq: ~${afterQ} ${String(curItem.u || 'dona')}).`;
      }
      if (inv.operation === 'subtract' || inv.operation === 'delete' || inv.operation === 'rename') {
        const hints = res.candidates.map((c) => String(c.n || '')).join(', ');
        throw new Error(`Aksessuar topilmadi: "${name}".` + (hints ? ` O‘xshashlari: ${hints}.` : ''));
      }
      ops.push({
        id: uid(),
        n: (inv.newName || '').trim() || name,
        u: 'dona',
        ...(inv.barcode ? { code: inv.barcode } : {}),
        ...(inv.location ? { location: inv.location } : {}),
        ...(inv.ownerName ? { ownerName: inv.ownerName } : {}),
        ...(inv.note ? { note: inv.note } : {}),
        log: [{ t: 'in', q: qty > 0 ? qty : 1, p: Number(inv.price || 0), d: ymd(), c: inv.note || 'Boshlang‘ich' }],
      });
      await onSaveRecord('aksessuar', { k: 'ak', n: '', ph: '', ops, at: Date.now() });
      return `Yangi aksessuar qo‘shildi: ${(inv.newName || '').trim() || name} (${qty > 0 ? qty : 1} dona).`;
    }

    if (inv.targetKind === 'p') {
      const existing = records.find((r) => r.id === 'mahsulot');
      const ops = (existing ? getOps(existing) : []).map((o) => ({ ...o })) as Array<Record<string, unknown>>;
      const res = bestFuzzyIndex(ops, (o) => String(o.n || ''), (o) => String(o.code || ''), inv.barcode || name);
      if (res.index >= 0) {
        const cur = ops[res.index];
        if (inv.operation === 'delete') {
          const [removed] = ops.splice(res.index, 1);
          await onSaveRecord('mahsulot', { k: 'p', n: '', ph: '', ops, at: Date.now() });
          return `Yuk/mahsulot o‘chirildi: «${String(removed?.n || name)}».`;
        }
        const beforeName = String(cur.n || name);
        const beforeQ = Number(cur.q ?? 0);
        const nextName = (inv.newName || '').trim() || beforeName;
        const nextQ =
          inv.operation === 'subtract'
            ? r2(Math.max(0, beforeQ - qty))
            : inv.operation === 'set'
              ? r2(qty)
              : inv.operation === 'update' || inv.operation === 'rename'
                ? (qty > 0 ? r2(qty) : beforeQ)
                : r2(beforeQ + qty);
        ops[res.index] = {
          ...cur,
          n: nextName,
          q: nextQ,
          c: inv.price !== undefined && inv.price > 0 ? inv.price : Number(cur.c ?? 0),
          s: inv.sellPrice !== undefined && inv.sellPrice > 0 ? inv.sellPrice : Number(cur.s ?? 0),
          ...(inv.location ? { location: inv.location } : {}),
          ...(inv.ownerName ? { ownerName: inv.ownerName } : {}),
          ...(inv.barcode ? { code: inv.barcode } : {}),
          ...(inv.note ? { note: inv.note } : {}),
        };
        await onSaveRecord('mahsulot', { k: 'p', n: '', ph: '', ops, at: Date.now() });
        recordExecutedAction({ docId: 'mahsulot', docKind: 'p', opIndex: res.index, label: `Yuk ${nextName}: ${beforeQ} → ${nextQ}` });
        const changes: string[] = [];
        if (nextName !== beforeName) changes.push(`nomi: «${beforeName}» → «${nextName}»`);
        if (nextQ !== beforeQ) changes.push(`soni: ${beforeQ} → ${nextQ}`);
        if (inv.price !== undefined && inv.price > 0) changes.push(`tan narx: ${inv.price}`);
        if (inv.sellPrice !== undefined && inv.sellPrice > 0) changes.push(`sotuv narx: ${inv.sellPrice}`);
        if (inv.location) changes.push(`joylashuv: ${inv.location}`);
        if (inv.barcode) changes.push(`kod: ${inv.barcode}`);
        return `Yuk «${nextName}» yangilandi${changes.length ? ` (${changes.join(', ')})` : ''}.`;
      }
      if (inv.operation === 'subtract' || inv.operation === 'delete' || inv.operation === 'rename') {
        const hints = res.candidates.map((c) => String(c.n || '')).join(', ');
        throw new Error(`Yuk/mahsulot topilmadi: "${name}".` + (hints ? ` O‘xshashlari: ${hints}.` : ''));
      }
      const createdName = (inv.newName || '').trim() || name;
      ops.push({
        id: uid(),
        n: createdName,
        q: qty,
        u: 'dona',
        c: Math.max(0, Number(inv.price) || 0),
        s: Math.max(0, Number(inv.sellPrice) || 0),
        ...(inv.location ? { location: inv.location } : {}),
        ...(inv.ownerName ? { ownerName: inv.ownerName } : {}),
        ...(inv.barcode ? { code: inv.barcode } : {}),
        ...(inv.note ? { note: inv.note } : {}),
      });
      await onSaveRecord('mahsulot', { k: 'p', n: '', ph: '', ops, at: Date.now() });
      return `Yangi yuk qo‘shildi: «${createdName}» (${qty} dona).`;
    }

    // Asset ('as')
    const existing = records.find((r) => r.id === 'asset');
    const ops = (existing ? getOps(existing) : []).map((o) => ({ ...o })) as Array<Record<string, unknown>>;
    const res = bestFuzzyIndex(ops, (o) => String(o.n || ''), (o) => String(o.code || ''), inv.barcode || name);
    if (res.index >= 0) {
      const cur = ops[res.index];
      if (inv.operation === 'delete') {
        const [removed] = ops.splice(res.index, 1);
        await onSaveRecord('asset', { k: 'as', n: 'Asosiy vositalar', ph: '', ops, at: Date.now() });
        return `Asset o‘chirildi: «${String(removed?.n || name)}».`;
      }
      const beforeName = String(cur.n || name);
      const beforeQ = Number(cur.q ?? 1);
      const nextName = (inv.newName || '').trim() || beforeName;
      const nextQ =
        inv.operation === 'subtract'
          ? r2(Math.max(0, beforeQ - (qty || 1)))
          : inv.operation === 'set'
            ? r2(qty)
            : inv.operation === 'update' || inv.operation === 'rename'
              ? (qty > 0 ? r2(qty) : beforeQ)
              : r2(beforeQ + (qty || 1));
      ops[res.index] = {
        ...cur,
        n: nextName,
        q: nextQ,
        a: inv.price !== undefined && inv.price > 0 ? inv.price : Number(cur.a ?? 0),
        u: inv.currency === 'USD' ? 'USD' : inv.currency === 'UZS' ? 'UZS' : (cur.u || 'UZS'),
        ...(inv.location ? { location: inv.location } : {}),
        ...(inv.ownerName ? { ownerName: inv.ownerName } : {}),
        ...(inv.barcode ? { code: inv.barcode } : {}),
        ...(inv.note ? { note: inv.note } : {}),
      };
      await onSaveRecord('asset', { k: 'as', n: 'Asosiy vositalar', ph: '', ops, at: Date.now() });
      return `Asset yangilandi: «${beforeName}»${nextName !== beforeName ? ` → «${nextName}»` : ''} (miqdor: ${beforeQ} → ${nextQ}).`;
    }
    if (inv.operation === 'subtract' || inv.operation === 'delete' || inv.operation === 'rename') {
      throw new Error(`Asset topilmadi: "${name}".`);
    }
    const createdName = (inv.newName || '').trim() || name;
    ops.push({
      id: uid(),
      n: createdName,
      q: qty > 0 ? qty : 1,
      a: Math.max(0, Number(inv.price || inv.sellPrice || 0)),
      u: inv.currency === 'USD' ? 'USD' : 'UZS',
      code: inv.barcode || undefined,
      location: inv.location || undefined,
      ownerName: inv.ownerName || undefined,
      note: inv.note || undefined,
      d: stampRu(),
    });
    await onSaveRecord('asset', { k: 'as', n: 'Asosiy vositalar', ph: '', ops, at: Date.now() });
    return `Yangi asset qo‘shildi: «${createdName}».`;
  } catch (err) {
    clearActionFingerprint(fp);
    throw err;
  }
}

/**
 * Full Sale management: append items to latest/specific sale, remove an item, edit customer/paid/discount,
 * OR delete a sale receipt by #code (automatically restoring stock, removing linked kassa op, and reversing debt!).
 */
export async function executeManageSaleAction(
  req: PendingManageSaleAction,
  records: DaftarRecord[],
  onSaveRecord: (id: string, payload: Record<string, unknown>) => Promise<void>,
): Promise<string> {
  const saleDocs = records
    .filter((r) => r.k === 'h' || r.id.startsWith('sotuv-'))
    .sort((a, b) => b.id.localeCompare(a.id));

  let foundDoc: DaftarRecord | undefined;
  let foundIdx = -1;
  const targetNoStr = req.saleNo !== undefined ? String(req.saleNo).replace(/[^\d]/g, '') : '';

  if (targetNoStr) {
    for (const doc of saleDocs) {
      const ops = getOps(doc);
      const idx = ops.findIndex((o) => String(o.no ?? '') === targetNoStr);
      if (idx >= 0) {
        foundDoc = doc;
        foundIdx = idx;
        break;
      }
    }
  } else if (req.customerName) {
    const q = normalizeKey(req.customerName);
    for (const doc of saleDocs) {
      const ops = getOps(doc);
      for (let i = ops.length - 1; i >= 0; i--) {
        if (normalizeKey(String(ops[i].who || '')).includes(q)) {
          foundDoc = doc;
          foundIdx = i;
          break;
        }
      }
      if (foundDoc) break;
    }
  }
  if (!foundDoc) {
    for (const doc of saleDocs) {
      const ops = getOps(doc);
      if (ops.length > 0) {
        foundDoc = doc;
        foundIdx = ops.length - 1;
        break;
      }
    }
  }

  if (!foundDoc || foundIdx < 0) {
    throw new Error(`Sotuv cheki topilmadi${targetNoStr ? ` (#${targetNoStr})` : ''}.`);
  }

  const hOps = [...getOps(foundDoc)];
  const sale = { ...hOps[foundIdx] };
  const saleNo = String(sale.no ?? '');
  const cur: 'UZS' | 'USD' = sale.u === 'USD' ? 'USD' : 'UZS';
  const prevItems = Array.isArray(sale.items)
    ? sale.items.map((it) => ({ ...it }))
    : [];
  const pDoc = records.find((r) => r.id === 'mahsulot');
  const pOps = pDoc ? getOps(pDoc).map((o) => ({ ...o })) : [];

  if (req.action === 'delete') {
    // 1. Restore warehouse stock
    let restoredStock = false;
    for (const it of prevItems) {
      const idx = pOps.findIndex((p) => normalizeKey(String(p.n || '')) === normalizeKey(String(it.n || '')));
      if (idx >= 0) {
        pOps[idx] = { ...pOps[idx], q: r2(Number(pOps[idx].q ?? 0) + Number(it.q || 0)) };
        restoredStock = true;
      }
    }
    if (restoredStock) {
      await onSaveRecord('mahsulot', { k: 'p', n: '', ph: '', ops: pOps, at: Date.now() });
    }
    // 2. Remove linked kassa entry by ref
    if (saleNo) {
      for (const kDoc of records.filter((r) => r.k === 'c' || r.id.startsWith('kassa-'))) {
        const kOps = getOps(kDoc);
        const filtered = kOps.filter((o) => o.ref !== `sotuv-${saleNo}`);
        if (filtered.length !== kOps.length) {
          await onSaveRecord(kDoc.id, { ...kDoc, ops: filtered, at: Date.now() });
        }
      }
    }
    // 3. Reverse customer debt entry if any
    const prevDebt = Number(sale.debt || 0);
    if (prevDebt > 0 && sale.cid) {
      const cDoc = records.find((r) => r.id === sale.cid);
      if (cDoc) {
        await onSaveRecord(cDoc.id, {
          ...cDoc,
          ops: [
            ...getOps(cDoc),
            { a: -Math.abs(prevDebt), u: cur, c: `Sotuv #${saleNo} bekor qilindi`, m: 'Tuzatish', d: `${dmy(ymd())} ${nowDT().slice(11)}` },
          ],
          at: Date.now(),
        });
      }
    }
    // 4. Delete sale receipt
    hOps.splice(foundIdx, 1);
    await onSaveRecord(foundDoc.id, { ...foundDoc, ops: hOps, at: Date.now() });
    return `Sotuv #${saleNo} (${String(sale.who || '')}) to‘liq o‘chirildi${restoredStock ? ', ombor qoldig‘i qaytarildi' : ''}${prevDebt > 0 ? ', mijoz qarzi bekor qilindi' : ''}.`;
  }

  let nextItems = [...prevItems];
  let stockChanged = false;
  if (req.action === 'append_items' && Array.isArray(req.items) && req.items.length > 0) {
    for (const raw of req.items) {
      const iName = String(raw.name || '').trim();
      const iQty = Math.max(0.01, Number(raw.qty) || 1);
      if (!iName) continue;
      const pMatch = bestFuzzyIndex(pOps, (o) => String(o.n || ''), (o) => String(o.code || ''), iName);
      const matched = pMatch.index >= 0 ? pOps[pMatch.index] : undefined;
      const price = Number(raw.unitPrice) > 0 ? Number(raw.unitPrice) : Number(matched?.s ?? 0);
      const cost = Number(raw.cost) > 0 ? Number(raw.cost) : Number(matched?.c ?? 0);
      if (matched) {
        pOps[pMatch.index] = { ...matched, q: r2(Math.max(0, Number(matched.q ?? 0) - iQty)) };
        stockChanged = true;
      }
      const existingIdx = nextItems.findIndex(
        (x) => normalizeKey(String(x.n || '')) === normalizeKey(String(matched?.n || iName)),
      );
      if (existingIdx >= 0) {
        nextItems[existingIdx] = {
          ...nextItems[existingIdx],
          q: r2(Number(nextItems[existingIdx].q || 0) + iQty),
          ...(price > 0 ? { price } : {}),
        };
      } else {
        nextItems.push({ n: String(matched?.n || iName), q: iQty, price, c: cost, u: String(matched?.u || 'dona') });
      }
    }
  } else if (req.action === 'remove_item' && req.itemName) {
    const rmKey = normalizeKey(req.itemName);
    const rmIdx = nextItems.findIndex((x) => normalizeKey(String(x.n || '')).includes(rmKey));
    if (rmIdx < 0) throw new Error(`Sotuv #${saleNo} ichida "${req.itemName}" topilmadi.`);
    const [removed] = nextItems.splice(rmIdx, 1);
    const pIdx = pOps.findIndex((p) => normalizeKey(String(p.n || '')) === normalizeKey(String(removed.n || '')));
    if (pIdx >= 0) {
      pOps[pIdx] = { ...pOps[pIdx], q: r2(Number(pOps[pIdx].q ?? 0) + Number(removed.q || 0)) };
      stockChanged = true;
    }
  }

  if (stockChanged) {
    await onSaveRecord('mahsulot', { k: 'p', n: '', ph: '', ops: pOps, at: Date.now() });
  }

  const nextSummary = nextItems.map((x) => `${x.n} ${x.q}×${x.price}`).join(', ');
  const subTotal = r2(nextItems.reduce((s, x) => s + Number(x.q || 0) * Number(x.price || 0), 0));
  const discNum = req.discount !== undefined ? Math.max(0, Number(req.discount)) : 0;
  const nextTotal = req.action === 'update' && !req.items && req.discount === undefined ? Number(sale.total ?? subTotal) : r2(Math.max(0, subTotal - discNum));
  const nextPayMethod = req.payMethod || (sale.m as string) || 'Naqd';
  const nextDebt =
    req.paidAmount !== undefined
      ? r2(Math.max(0, nextTotal - Math.max(0, Number(req.paidAmount))))
      : nextPayMethod === 'Nasiya'
        ? nextTotal
        : Number(sale.debt ?? 0);

  hOps[foundIdx] = {
    ...sale,
    ...(req.customerName ? { who: req.customerName } : {}),
    items: nextItems,
    c: nextSummary,
    total: nextTotal,
    debt: nextDebt,
    m: nextPayMethod,
  };
  await onSaveRecord(foundDoc.id, { ...foundDoc, ops: hOps, at: Date.now() });

  // Sync linked kassa entry amount
  if (saleNo) {
    const totalCost = nextItems.reduce((s, x) => s + Number(x.q || 0) * Number(x.c || 0), 0);
    const kAmt = totalCost > 0 ? r2(nextTotal - totalCost) : nextTotal;
    for (const kDoc of records.filter((r) => r.k === 'c' || r.id.startsWith('kassa-'))) {
      const kOps = getOps(kDoc).map((o) => ({ ...o }));
      const kIdx = kOps.findIndex((o) => o.ref === `sotuv-${saleNo}`);
      if (kIdx >= 0) {
        kOps[kIdx] = { ...kOps[kIdx], a: kAmt, c: `Sotuv #${saleNo} (${String(hOps[foundIdx].who || '')}) · ${nextSummary}` };
        await onSaveRecord(kDoc.id, { ...kDoc, ops: kOps, at: Date.now() });
      }
    }
  }

  return `Sotuv #${saleNo} yangilandi: ${nextSummary} · Jami ${nextTotal.toLocaleString('ru-RU')} ${cur}.`;
}

/**
 * Full Order management: append items to existing/latest order, remove an item, edit fields, OR delete order.
 */
export async function executeManageOrderAction(
  req: PendingManageOrderAction,
  records: DaftarRecord[],
  onSaveRecord: (id: string, payload: Record<string, unknown>) => Promise<void>,
): Promise<string> {
  const orderDocs = records
    .filter((r) => r.k === 'o' || r.id.startsWith('buyurtma-'))
    .sort((a, b) => b.id.localeCompare(a.id));

  let foundDoc: DaftarRecord | undefined;
  let foundIdx = -1;

  if (req.orderId) {
    for (const doc of orderDocs) {
      const ops = getOps(doc);
      const idx = ops.findIndex((o) => String(o.id ?? '') === req.orderId);
      if (idx >= 0) {
        foundDoc = doc;
        foundIdx = idx;
        break;
      }
    }
  }
  if (!foundDoc && req.customerName) {
    const q = normalizeKey(req.customerName);
    for (const doc of orderDocs) {
      const ops = getOps(doc);
      for (let i = ops.length - 1; i >= 0; i--) {
        if (normalizeKey(String(ops[i].name || '')).includes(q)) {
          foundDoc = doc;
          foundIdx = i;
          break;
        }
      }
      if (foundDoc) break;
    }
  }
  if (!foundDoc) {
    for (const doc of orderDocs) {
      const ops = getOps(doc);
      if (ops.length > 0) {
        foundDoc = doc;
        foundIdx = ops.length - 1;
        break;
      }
    }
  }

  if (!foundDoc || foundIdx < 0) {
    throw new Error(`Buyurtma topilmadi${req.customerName ? ` ("${req.customerName}")` : ''}.`);
  }

  const ops = [...getOps(foundDoc)];
  const curOrder = { ...ops[foundIdx] };
  const label = String(curOrder.name || 'Buyurtma');

  if (req.action === 'delete') {
    ops.splice(foundIdx, 1);
    await onSaveRecord(foundDoc.id, { ...foundDoc, ops, at: Date.now() });
    return `Buyurtma o‘chirildi: «${label}».`;
  }

  let nextItems = Array.isArray(curOrder.items) ? curOrder.items.map((x) => ({ ...x })) : [];
  if (req.action === 'append_items' && Array.isArray(req.items) && req.items.length > 0) {
    const prods = getProds(records);
    for (const raw of req.items) {
      const iName = String(raw.name || '').trim();
      const iQty = Math.max(0.01, Number(raw.qty) || 1);
      if (!iName) continue;
      const pMatch = bestFuzzyIndex(prods, (p) => String(p.n || ''), (p) => String(p.code || ''), iName);
      const matched = pMatch.index >= 0 ? prods[pMatch.index] : undefined;
      const price = Number(raw.unitPrice) > 0 ? Number(raw.unitPrice) : Number(matched?.s ?? 0);
      const existingIdx = nextItems.findIndex(
        (x) => normalizeKey(String(x.n || '')) === normalizeKey(String(matched?.n || iName)),
      );
      if (existingIdx >= 0) {
        nextItems[existingIdx] = {
          ...nextItems[existingIdx],
          q: r2(Number(nextItems[existingIdx].q || 0) + iQty),
          ...(price > 0 ? { price } : {}),
        };
      } else {
        nextItems.push({ n: String(matched?.n || iName), q: iQty, price });
      }
    }
  } else if (req.action === 'remove_item' && req.itemName) {
    const rmKey = normalizeKey(req.itemName);
    const rmIdx = nextItems.findIndex((x) => normalizeKey(String(x.n || '')).includes(rmKey));
    if (rmIdx < 0) throw new Error(`Buyurtma «${label}» ichida "${req.itemName}" topilmadi.`);
    nextItems.splice(rmIdx, 1);
  }

  ops[foundIdx] = {
    ...curOrder,
    ...(req.customerName ? { name: req.customerName } : {}),
    ...(req.phone ? { phone: req.phone } : {}),
    ...(req.addr ? { addr: req.addr } : {}),
    ...(req.when ? { when: req.when } : {}),
    ...(typeof req.status === 'number' ? { st: req.status } : {}),
    ...(req.note ? { note: req.note } : {}),
    items: nextItems,
  };
  await onSaveRecord(foundDoc.id, { ...foundDoc, ops, at: Date.now() });
  const itemsText = nextItems.map((x) => `${x.n} ${x.q}×${x.price}`).join(', ');
  return `Buyurtma «${String(ops[foundIdx].name || label)}» yangilandi (${nextItems.length} xil tovar: ${itemsText || 'bo‘sh'}).`;
}

/**
 * Sends a real message straight into an employee's INTERNAL app chat thread (NOT Telegram Bot!).
 */
export async function executeInternalChatAction(
  msg: PendingInternalChatAction,
  records: DaftarRecord[],
  authCtx: ChatAuthContext | null,
): Promise<{ workerId: string; workerName: string; summary: string }> {
  const lookup = findPersonByFuzzyQuery(records, msg.workerName || '', 'x', msg.workerId);
  const worker = lookup.matched;
  if (!worker) {
    const hints = lookup.candidates.map((c) => c.n).filter(Boolean).slice(0, 4).join(', ');
    throw new Error(`Xodim topilmadi: "${msg.workerName}".` + (hints ? ` O‘xshashlari: ${hints}.` : ''));
  }
  const text = (msg.text || '').trim();
  if (!text) {
    return {
      workerId: worker.id,
      workerName: worker.n || 'Xodim',
      summary: `${worker.n || 'Xodim'} bilan ichki chat ochildi.`,
    };
  }
  if (!authCtx) {
    throw new Error('Ichki chat uchun sessiya topilmadi.');
  }
  await sendChatMessage(authCtx, worker.id, { text, msgType: 'text' });
  return {
    workerId: worker.id,
    workerName: worker.n || 'Xodim',
    summary: `${worker.n || 'Xodim'} ga ichki chat orqali xabar yuborildi: "${text.slice(0, 80)}"`,
  };
}

/**
 * Easy Delete / Deduplicate / Undo / Edit across ALL Daftarim sections!
 * Fixes: "3000000 kirit desam 2 marta kiritdi ochirib tashla ortiqchani desam ochir olmayapti".
 */
export async function executeManageOpAction(
  req: PendingManageOpAction,
  records: DaftarRecord[],
  onSaveRecord: (id: string, payload: Record<string, unknown>) => Promise<void>,
): Promise<string> {
  let doc: DaftarRecord | undefined;

  if (req.targetKind === 'last' || req.action === 'undo_last') {
    const last = getRecentExecutedActions()[0];
    if (last && !req.targetName && !req.targetId) {
      doc = records.find((r) => r.id === last.docId);
      if (doc) {
        const ops = [...getOps(doc)];
        const idx = last.opIndex >= 0 && last.opIndex < ops.length ? last.opIndex : ops.length - 1;
        if (idx >= 0) {
          const [removed] = ops.splice(idx, 1);
          await onSaveRecord(doc.id, { ...doc, ops, at: Date.now() });
          return `Oxirgi amal bekor qilindi va o‘chirildi: ${last.label} (${String(removed?.c || removed?.n || '')}).`;
        }
      }
    }
  }

  if (req.targetId) {
    doc = records.find((r) => r.id === req.targetId);
  }
  if (!doc) {
    if (req.targetKind === 'm' || req.targetKind === 't' || req.targetKind === 'x') {
      doc = findPersonByFuzzyQuery(records, req.targetName || '', req.targetKind, req.targetId).matched;
    } else if (req.targetKind === 'c') {
      const m = (req.matchDate || ymd()).slice(0, 7);
      doc = records.find((r) => r.id === `kassa-${m}`) || records.find((r) => r.id.startsWith('kassa-'));
    } else if (req.targetKind === 'y') {
      doc = records.find((r) => r.id === 'yoqotish');
    } else if (req.targetKind === 'h') {
      const m = (req.matchDate || ymd()).slice(0, 7);
      doc = records.find((r) => r.id === `sotuv-${m}`) || records.find((r) => r.id.startsWith('sotuv-'));
    } else if (req.targetKind === 'o') {
      const m = (req.matchDate || ymd()).slice(0, 7);
      doc = records.find((r) => r.id === `buyurtma-${m}`) || records.find((r) => r.id.startsWith('buyurtma-'));
    } else if (req.targetKind === 'p') {
      doc = records.find((r) => r.id === 'mahsulot');
    } else if (req.targetKind === 'ak') {
      doc = records.find((r) => r.id === 'aksessuar');
    } else if (req.targetKind === 'as') {
      doc = records.find((r) => r.id === 'asset');
    } else if (req.targetKind === 'l') {
      doc = records.find((r) => r.id === 'todo');
    } else if (req.targetName) {
      doc = findPersonByFuzzyQuery(records, req.targetName, undefined, req.targetId).matched;
    }
  }

  // Last resort: scan people with duplicates when user says "ortiqchasini o‘chir"
  if (!doc && req.action === 'delete_duplicates') {
    const recent = getRecentExecutedActions()[0];
    if (recent) doc = records.find((r) => r.id === recent.docId);
    if (!doc) {
      doc = records.find(
        (r) => (r.k === 'm' || r.k === 't' || r.k === 'x' || r.k === 'c') && findDuplicateOpIndices(getOps(r)).length > 0,
      );
    }
  }

  if (!doc) {
    throw new Error(`O‘zgartiriladigan yozuv/profil topilmadi (${req.targetKind}: "${req.targetName || ''}").`);
  }

  const ops = [...getOps(doc)];
  if (!ops.length) throw new Error(`${doc.n || doc.id} ichida o‘chirish/tahrirlash uchun yozuv yo‘q.`);

  if (req.action === 'delete_duplicates') {
    let dupIndices = findDuplicateOpIndices(ops);
    if (req.matchAmount && req.matchAmount > 0) {
      const targetAmt = r2(Math.abs(req.matchAmount));
      dupIndices = dupIndices.filter((idx) => Math.abs(r2(Math.abs(Number(ops[idx]?.a ?? 0))) - targetAmt) < 0.01);
    }
    if (!dupIndices.length) {
      return `${doc.n || doc.id} ichida takroriy yozuv topilmadi.`;
    }
    const nextOps = ops.filter((_, idx) => !dupIndices.includes(idx));
    const removedAmt = dupIndices.reduce((s, i) => s + Math.abs(Number(ops[i]?.a ?? 0)), 0);
    await onSaveRecord(doc.id, { ...doc, ops: nextOps, at: Date.now() });
    return `${doc.n || doc.id} dan ${dupIndices.length} ta ortiqcha (takroriy) yozuv o‘chirildi (jami ${removedAmt.toLocaleString('ru-RU')}). Yangi balans: ${bal({ ...doc, ops: nextOps as unknown as Record<string, unknown>[] }, 'UZS').toLocaleString('ru-RU')} UZS.`;
  }

  // Locate single target op (opIndex > matchAmount/note/date > latest)
  let targetIdx = -1;
  if (typeof req.opIndex === 'number' && req.opIndex >= 0 && req.opIndex < ops.length) {
    targetIdx = req.opIndex;
  } else {
    const matchAmt = req.matchAmount !== undefined && req.matchAmount > 0 ? r2(Math.abs(req.matchAmount)) : null;
    const matchNote = (req.matchNote || '').trim().toLowerCase();
    const matchDate = req.matchDate ? opDateOnly(req.matchDate) : '';
    for (let i = ops.length - 1; i >= 0; i--) {
      const o = ops[i];
      if (matchAmt !== null && Math.abs(r2(Math.abs(Number(o.a ?? o.total ?? 0))) - matchAmt) > 0.01) continue;
      if (matchNote && !`${o.c || ''} ${o.n || ''} ${o.bName || ''} ${o.name || ''}`.toLowerCase().includes(matchNote)) continue;
      if (matchDate && opDateOnly(o.d || o.when) !== matchDate) continue;
      targetIdx = i;
      break;
    }
  }

  if (targetIdx < 0) {
    throw new Error(`${doc.n || doc.id} ichida mos yozuv topilmadi.`);
  }

  if (req.action === 'delete_matching' || req.action === 'undo_last') {
    const [removed] = ops.splice(targetIdx, 1);
    await onSaveRecord(doc.id, { ...doc, ops, at: Date.now() });
    const afterBal = doc.k === 'm' || doc.k === 't' || doc.k === 'x' ? ` Yangi balans: ${bal({ ...doc, ops: ops as unknown as Record<string, unknown>[] }, cu(removed)).toLocaleString('ru-RU')} ${cu(removed)}.` : '';
    return `${doc.n || doc.id} dan yozuv o‘chirildi: ${opTypeLabel(removed, doc.k)} ${Math.abs(Number(removed.a ?? removed.total ?? 0)).toLocaleString('ru-RU')} ${cu(removed)}.${afterBal}`;
  }

  // edit_matching (also supports reclassifying worker ops e.g. earn -> advance_give!)
  const orig = { ...ops[targetIdx] };
  const absAmt = req.newAmount !== undefined && req.newAmount > 0 ? r2(Math.abs(req.newAmount)) : Math.abs(Number(orig.a ?? 0));
  if (req.reclassifyWorkerTo && doc.k === 'x') {
    delete orig.av;
    delete orig.avq;
    delete orig.fine;
    delete orig.fp;
    if (req.reclassifyWorkerTo === 'advance_give') {
      orig.av = 1;
      orig.a = -absAmt;
    } else if (req.reclassifyWorkerTo === 'advance_repay') {
      orig.avq = 1;
      orig.a = absAmt;
    } else if (req.reclassifyWorkerTo === 'fine_add') {
      orig.fine = 1;
      orig.a = -absAmt;
    } else if (req.reclassifyWorkerTo === 'fine_pay') {
      orig.fp = 1;
      orig.a = absAmt;
    } else if (req.reclassifyWorkerTo === 'earn') {
      orig.a = absAmt;
    } else {
      orig.a = -absAmt;
    }
  } else if (req.newAmount !== undefined && req.newAmount > 0) {
    orig.a = Number(orig.a ?? 0) < 0 ? -absAmt : absAmt;
  }
  if (req.newNote) orig.c = req.newNote;
  if (req.newDate && /^\d{4}-\d{2}-\d{2}$/.test(req.newDate)) orig.d = dmy(req.newDate);
  ops[targetIdx] = orig;
  await onSaveRecord(doc.id, { ...doc, ops, at: Date.now() });
  return `${doc.n || doc.id} yozuvi yangilandi: ${opTypeLabel(orig, doc.k)} ${Math.abs(Number(orig.a ?? 0)).toLocaleString('ru-RU')} ${cu(orig)}.`;
}

export async function executeTaskAction(
  task: PendingTaskAction,
  records: DaftarRecord[],
  onSaveRecord: (id: string, payload: Record<string, unknown>) => Promise<void>,
): Promise<string> {
  const doc = records.find((r) => r.id === 'todo') ?? { id: 'todo', k: 'l', n: '', ph: '', ops: [] };
  const workers = getPeopleByKind(records, 'x');
  const wNameLower = (task.workerName || '').trim().toLowerCase();
  const matchedWorker = wNameLower
    ? workers.find((w) => String(w.n || '').toLowerCase().includes(wNameLower))
    : undefined;
  const fp = `task|${normalizeKey(task.title)}|${matchedWorker?.id || normalizeKey(task.workerName || '')}`;
  if (isDuplicateAction(fp, 15000)) {
    return `Takroriy vazifa bloklandi: ${task.title}`;
  }
  const label = [
    task.title,
    matchedWorker?.n
      ? `(Xodim: ${matchedWorker.n})`
      : task.workerName
        ? `(Xodim: ${task.workerName})`
        : '',
    task.due ? `· ${task.due}` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const nextOps = [
    ...getOps(doc),
    {
      n: label,
      done: false,
      workerId: matchedWorker?.id,
      workerName: matchedWorker?.n || task.workerName || '',
      d: stampRu(),
    },
  ];
  try {
    await onSaveRecord('todo', { k: 'l', ops: nextOps, at: Date.now() });
    recordExecutedAction({ docId: 'todo', docKind: 'l', opIndex: nextOps.length - 1, label: `Vazifa: ${task.title}` });
  } catch (err) {
    clearActionFingerprint(fp);
    throw err;
  }
  return `Vazifa ro‘yxatga qo‘shildi: ${task.title}`;
}

export async function executeEntityAction(
  entity: PendingEntityAction,
  records: DaftarRecord[],
  onSaveRecord: (id: string, payload: Record<string, unknown>) => Promise<void>,
): Promise<string> {
  const name = (entity.name || '').trim();
  if (!name) throw new Error('Nomi ko‘rsatilmagan.');

  if (entity.kind === 'p' || entity.kind === 'as' || entity.kind === 'ak') {
    return executeInventoryAction(
      {
        id: entity.id,
        targetKind: entity.kind,
        operation: 'add',
        name,
        barcode: entity.barcode,
        qty: Number(entity.qty) || (entity.kind === 'p' ? 0 : 1),
        price: entity.costPrice,
        sellPrice: entity.sellPrice,
        currency: entity.currency,
        location: entity.location,
        ownerName: entity.ownerName,
      },
      records,
      onSaveRecord,
    );
  }

  const kind: 'm' | 't' | 'x' =
    entity.kind === 't' || entity.kind === 'x' ? entity.kind : 'm';

  const existingPerson = records.find(
    (r) => r.k === kind && String(r.n || '').trim().toLowerCase() === name.toLowerCase(),
  );
  if (existingPerson) {
    return `${name} allaqachon ro‘yxatda mavjud.`;
  }

  const payload: Record<string, unknown> = {
    k: kind,
    n: name,
    ph: (entity.phone || '').trim(),
    tg: (entity.telegram || '').trim(),
    bd: (entity.birthday || '').trim(),
    ops: [],
    at: Date.now(),
  };
  if (kind === 'x') {
    payload.code = generateWorkerCode(records);
  }
  await onSaveRecord(makeId(kind), payload);
  const label = kind === 'm' ? 'Klent' : kind === 't' ? 'Ta’minotchi' : 'Xodim';
  return `${label} qo‘shildi: ${name}${kind === 'x' && payload.code ? ` (kod: ${payload.code})` : ''}`;
}
