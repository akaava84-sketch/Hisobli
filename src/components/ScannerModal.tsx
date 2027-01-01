import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  PackagePlus,
  ScanLine,
  Search,
  Sparkles,
  Upload,
  X,
  AlertTriangle,
  MapPin,
  User,
  Wallet,
  ShoppingCart,
} from 'lucide-react';
import {
  classifyItemWithCameraApi,
  uploadMediaApi,
  type ChatAuthContext,
  type ItemClassificationResult,
} from '../lib/chatClient';
import {
  dmy,
  fmt,
  getAks,
  getOps,
  getPeopleByKind,
  getProds,
  r2,
  searchAllItemsByBarcode,
  stampRu,
  uid,
  ymd,
  type Cur,
  type UnifiedBarcodeMatch,
} from '../lib/daftarEngine';
import type { DaftarRecord } from '../lib/types';
import { captureVideoFrameBase64, compressImageFileToBase64, MediaThumb } from './MediaThumb';

type ItemKind = 'yuk' | 'asset' | 'aksessuar';

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
}

export function ScannerModal({
  open,
  onClose,
  records,
  workspaceId,
  authCtx,
  isOwner,
  onSaveRecord,
  onPickForSale,
  onSavedItem,
  toast,
  initialMode = 'scan',
}: {
  open: boolean;
  onClose: () => void;
  records: DaftarRecord[];
  workspaceId: string;
  authCtx: ChatAuthContext | null;
  isOwner: boolean;
  onSaveRecord: (id: string, payload: Record<string, unknown>) => Promise<void>;
  onPickForSale?: (match: UnifiedBarcodeMatch) => void;
  onSavedItem?: (kind: ItemKind, name: string) => void;
  toast: (msg: string) => void;
  initialMode?: 'scan' | 'add';
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const scanTimerRef = useRef<number | null>(null);

  const [camActive, setCamActive] = useState(false);
  const [camErr, setCamErr] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [match, setMatch] = useState<UnifiedBarcodeMatch | null>(null);
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  // Captured photo state
  const [photoBase64, setPhotoBase64] = useState('');
  const [photoMime, setPhotoMime] = useState('image/jpeg');
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState('');

  // New item form fields
  const [itemType, setItemType] = useState<ItemKind>('yuk');
  const [itemName, setItemName] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemSellPrice, setItemSellPrice] = useState('');
  const [itemCurrency, setItemCurrency] = useState<Cur>('UZS');
  const [itemQty, setItemQty] = useState('1');
  const [itemLocation, setItemLocation] = useState('');
  const [itemOwner, setItemOwner] = useState('');
  const [linkToCashbox, setLinkToCashbox] = useState(false);

  // AI vision classification
  const [classifying, setClassifying] = useState(false);
  const [aiHint, setAiHint] = useState<ItemClassificationResult | null>(null);
  const [saving, setSaving] = useState(false);

  const workers = getPeopleByKind(records, 'x');

  const stopCamera = () => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCamActive(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }
    setMatch(null);
    setNotFoundCode(null);
    setAdding(initialMode === 'add');
    setAiHint(null);
    setCamErr('');
    if (initialMode === 'add') {
      setItemName('');
      setItemPrice('');
      setItemSellPrice('');
      setItemQty('1');
      setItemLocation('');
      setItemOwner('');
      setCodeInput('');
      setLinkToCashbox(false);
    }
    return () => stopCamera();
  }, [open, initialMode]);

  const startCamera = async () => {
    setCamErr('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamErr('Brauzer kamerani qo‘llab-quvvatlamaydi.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCamActive(true);

      const BD = (window as unknown as { BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike })
        .BarcodeDetector;
      if (BD) {
        const detector = new BD({
          formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a', 'upc_e'],
        });
        scanTimerRef.current = window.setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const raw = codes?.[0]?.rawValue?.trim();
            if (raw) {
              // Capture frame automatically when barcode hits
              const frame = captureVideoFrameBase64(videoRef.current, 1024, 0.78);
              if (frame) {
                setPhotoBase64(frame.dataBase64);
                setPhotoMime(frame.mimeType);
                setPhotoPreviewUrl(frame.dataUrl);
              }
              setCodeInput(raw);
              handleLookup(raw);
              stopCamera();
            }
          } catch {
            // ignore transient frame errors
          }
        }, 450);
      }
    } catch {
      setCamErr('Kameraga ruxsat berilmadi. Kodni qo‘lda kiriting yoki rasm yuklang.');
    }
  };

  const capturePhotoFromCamera = () => {
    if (!videoRef.current) return;
    const frame = captureVideoFrameBase64(videoRef.current, 1024, 0.78);
    if (!frame) {
      toast('Kadr olib bo‘lmadi.');
      return;
    }
    setPhotoBase64(frame.dataBase64);
    setPhotoMime(frame.mimeType);
    setPhotoPreviewUrl(frame.dataUrl);
    toast('Kadr olindi ✓');
  };

  const handleFilePick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const comp = await compressImageFileToBase64(file, 1024, 0.78);
      setPhotoBase64(comp.dataBase64);
      setPhotoMime(comp.mimeType);
      setPhotoPreviewUrl(comp.dataUrl);
      toast('Rasm biriktirildi ✓');
    } catch {
      toast('Rasmni yuklab bo‘lmadi.');
    }
  };

  const handleLookup = (overrideCode?: string) => {
    const raw = (overrideCode ?? codeInput).trim();
    if (!raw) {
      toast('Shtrix-kod yoki nom kiriting.');
      return;
    }
    const found = searchAllItemsByBarcode(records, raw);
    if (found) {
      setMatch(found);
      setNotFoundCode(null);
      setAdding(false);
    } else {
      setMatch(null);
      setNotFoundCode(raw);
      setItemName('');
    }
  };

  const openAddForm = (codeVal?: string) => {
    setMatch(null);
    if (codeVal !== undefined) setCodeInput(codeVal);
    setNotFoundCode(null);
    setAdding(true);
  };

  const handleClassifyWithAI = async () => {
    let b64 = photoBase64;
    let mime = photoMime;
    if (!b64 && camActive && videoRef.current) {
      const frame = captureVideoFrameBase64(videoRef.current, 1024, 0.78);
      if (frame) {
        b64 = frame.dataBase64;
        mime = frame.mimeType;
        setPhotoBase64(b64);
        setPhotoMime(mime);
        setPhotoPreviewUrl(frame.dataUrl);
      }
    }
    if (!b64) {
      toast('Avval kameradan kadr oling yoki rasm yuklang.');
      return;
    }
    if (!isOwner) {
      toast('AI tahlili faqat rahbar uchun ochiq.');
      return;
    }
    setClassifying(true);
    try {
      const res = await classifyItemWithCameraApi({
        workspaceId,
        imageBase64: b64,
        imageMime: mime,
        hintText: codeInput || itemName || undefined,
      });
      setAiHint(res);
      setItemType(res.itemType);
      if (!itemName && res.name) setItemName(res.name);
      if (!itemPrice && res.estimatedValue > 0) setItemPrice(String(res.estimatedValue));
      setItemCurrency(res.currency);
      if (!itemLocation && res.locationHint) setItemLocation(res.locationHint);
      setAdding(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'AI tahlil xatosi');
    } finally {
      setClassifying(false);
    }
  };

  const handleSaveNewItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = itemName.trim();
    if (!cleanName) {
      toast('Buyum nomini kiriting.');
      return;
    }
    const qty = Math.max(0, Number(itemQty) || 1);
    const val = Math.max(0, Number(itemPrice.replace(/\s+/g, '')) || 0);
    const sell = Math.max(0, Number(itemSellPrice.replace(/\s+/g, '')) || val);
    const cleanCode = codeInput.trim();
    const cleanLoc = itemLocation.trim();
    const cleanOwner = itemOwner.trim();

    setSaving(true);
    try {
      let itemImageId: string | undefined;
      if (photoBase64 && authCtx) {
        try {
          const uploaded = await uploadMediaApi(authCtx, {
            dataBase64: photoBase64,
            mimeType: photoMime,
            fileName: `${itemType}-${Date.now()}.jpg`,
          });
          itemImageId = uploaded.id;
        } catch (upErr) {
          toast(upErr instanceof Error ? upErr.message : 'Rasm saqlanmadi, lekin yozuv davom etadi.');
        }
      }

      if (itemType === 'yuk') {
        const existing = records.find((r) => r.id === 'mahsulot');
        const ops = (existing ? [...getOps(existing)] : []) as Array<Record<string, unknown>>;
        ops.push({
          id: uid(),
          n: cleanName,
          q: qty,
          u: 'dona',
          c: val,
          s: sell,
          ...(cleanCode ? { code: cleanCode } : {}),
          ...(cleanLoc ? { location: cleanLoc } : {}),
          ...(cleanOwner ? { ownerName: cleanOwner } : {}),
          ...(itemImageId ? { itemImageId } : {}),
        });
        await onSaveRecord('mahsulot', { k: 'p', n: '', ph: '', ops, at: Date.now() });
      } else if (itemType === 'asset') {
        const existing = records.find((r) => r.id === 'asset');
        const ops = (existing ? [...getOps(existing)] : []) as Array<Record<string, unknown>>;
        const matchedW = workers.find((w) => w.n === cleanOwner);
        ops.push({
          id: uid(),
          n: cleanName,
          q: Math.max(1, qty),
          a: val,
          u: itemCurrency,
          ...(cleanCode ? { code: cleanCode } : {}),
          ...(cleanLoc ? { location: cleanLoc } : {}),
          ...(cleanOwner ? { ownerName: cleanOwner } : {}),
          ...(matchedW ? { workerId: matchedW.id } : {}),
          ...(itemImageId ? { itemImageId } : {}),
          d: stampRu(),
        });
        await onSaveRecord('asset', {
          k: 'as',
          n: 'Asosiy vositalar',
          ph: '',
          ops,
          at: Date.now(),
        });
      } else {
        const existing = records.find((r) => r.id === 'aksessuar');
        const ops = (existing ? [...getOps(existing)] : []) as Array<Record<string, unknown>>;
        const list = getAks(records);
        const foundIdx = list.findIndex((a) => a.n.trim().toLowerCase() === cleanName.toLowerCase());
        if (foundIdx >= 0) {
          const cur = ops[foundIdx];
          const curLog = Array.isArray(cur.log) ? [...(cur.log as Array<Record<string, unknown>>)] : [];
          curLog.push({ t: 'in', q: qty, p: val, d: ymd(), c: 'Skaner' });
          ops[foundIdx] = {
            ...cur,
            log: curLog,
            ...(cleanCode ? { code: cleanCode } : {}),
            ...(cleanLoc ? { location: cleanLoc } : {}),
            ...(cleanOwner ? { ownerName: cleanOwner } : {}),
            ...(itemImageId ? { itemImageId } : {}),
          };
        } else {
          ops.push({
            id: uid(),
            n: cleanName,
            u: 'dona',
            ...(cleanCode ? { code: cleanCode } : {}),
            ...(cleanLoc ? { location: cleanLoc } : {}),
            ...(cleanOwner ? { ownerName: cleanOwner } : {}),
            ...(itemImageId ? { itemImageId } : {}),
            log: [{ t: 'in', q: qty, p: val, d: ymd(), c: 'Skaner' }],
          });
        }
        await onSaveRecord('aksessuar', { k: 'ak', n: '', ph: '', ops, at: Date.now() });
      }

      // Optionally link same photo as receipt evidence in Kirim-chiqim (Kassa)
      if (linkToCashbox && val > 0 && isOwner) {
        const monthId = `kassa-${ymd().slice(0, 7)}`;
        const kDoc = records.find((r) => r.id === monthId);
        const totalCost = r2(val * Math.max(1, qty));
        await onSaveRecord(monthId, {
          k: 'c',
          n: '',
          ph: '',
          ops: [
            ...getOps(kDoc),
            {
              a: -Math.abs(totalCost),
              u: itemCurrency,
              g: itemType === 'asset' ? 'Asosiy vosita (Asset)' : itemType === 'aksessuar' ? 'Aksessuar' : 'Yuk xaridi',
              m: 'Naqd',
              c: `${itemType.toUpperCase()}: ${cleanName} (${qty} dona)${cleanLoc ? ` · ${cleanLoc}` : ''}`,
              d: dmy(ymd()),
              ...(itemImageId ? { receiptImageId: itemImageId, attachments: [itemImageId] } : {}),
            },
          ],
          at: Date.now(),
        });
      }

      const typeLabel =
        itemType === 'asset' ? 'Asosiy vositalar (Asset)' : itemType === 'aksessuar' ? 'Aksessuarlar' : 'Yuklar (Ombor)';
      toast(`${cleanName} — ${typeLabel} bo‘limiga qo‘shildi ✓`);
      onSavedItem?.(itemType, cleanName);
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Saqlashda xatolik yuz berdi.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const totalCounts = {
    yuk: getProds(records).length,
    asset: records.find((r) => r.id === 'asset')?.ops?.length ?? 0,
    aksessuar: getAks(records).length,
  };

  return (
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-sm sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/15">
              <ScanLine className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-extrabold leading-tight">Skaner va Kamera</h3>
              <p className="text-xs text-white/80">
                Yuk ({totalCounts.yuk}) · Asset ({totalCounts.asset}) · Aksessuar ({totalCounts.aksessuar})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-white/15 p-2 text-white transition hover:bg-white/25"
            aria-label="Yopish"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* Camera preview + actions */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
            <div className="relative flex aspect-[16/9] items-center justify-center">
              {camActive ? (
                <>
                  <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
                  <div className="pointer-events-none absolute inset-x-10 inset-y-6 rounded-2xl border-2 border-emerald-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.3)]" />
                </>
              ) : photoPreviewUrl ? (
                <img src={photoPreviewUrl} alt="Olingan kadr" className="h-full w-full object-contain bg-black" />
              ) : (
                <div className="flex flex-col items-center gap-2 px-4 text-center text-slate-300">
                  <Camera className="h-9 w-9 text-violet-300" />
                  <p className="text-sm font-medium">Shtrix-kodni o‘qing yoki buyumni rasmga oling</p>
                  {camErr ? <p className="text-xs text-rose-300">{camErr}</p> : null}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 bg-slate-900 px-3 py-2.5">
              {!camActive ? (
                <button
                  type="button"
                  onClick={startCamera}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-violet-500"
                >
                  <Camera className="h-3.5 w-3.5" /> Kamerani ochish
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={capturePhotoFromCamera}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-500"
                  >
                    <Camera className="h-3.5 w-3.5" /> Kadr olish
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-600"
                  >
                    To‘xtatish
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
              >
                <Upload className="h-3.5 w-3.5" /> Galereya
              </button>
              {isOwner && (
                <button
                  type="button"
                  onClick={handleClassifyWithAI}
                  disabled={classifying}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {classifying ? 'Aniqlanmoqda...' : 'AI bilan aniqlash'}
                </button>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => void handleFilePick(e.target.files?.[0])}
              />
            </div>
          </div>

          {/* Search bar */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleLookup();
                  }
                }}
                placeholder="Shtrix-kod yoki buyum nomini kiriting..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm font-medium text-slate-900 outline-none transition focus:border-violet-500 focus:bg-white"
              />
            </div>
            <button
              type="button"
              onClick={() => handleLookup()}
              className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-violet-700"
            >
              Qidirish
            </button>
            <button
              type="button"
              onClick={() => openAddForm()}
              className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-sm font-bold text-emerald-800 transition hover:bg-emerald-100"
              title="Yangi buyum qo‘shish"
            >
              <PackagePlus className="h-4 w-4" /> Qo‘shish
            </button>
          </div>

          {/* Found item card */}
          {match && !adding && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="flex items-start gap-3">
                {match.itemImageId ? (
                  <MediaThumb mediaId={match.itemImageId} authCtx={authCtx} alt={match.name} size="md" />
                ) : (
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                    <CheckCircle2 className="h-7 w-7" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                      {match.type === 'asset' ? 'Asset' : match.type === 'aksessuar' ? 'Aksessuar' : 'Yuk'}
                    </span>
                    {match.code && (
                      <span className="font-mono text-xs text-slate-600">#{match.code}</span>
                    )}
                  </div>
                  <h4 className="mt-1 text-base font-extrabold text-slate-900">{match.name}</h4>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-slate-700">
                    <span>Soni: <b>{match.qty}</b> {match.unit}</span>
                    <span>
                      Qiymati/Narxi: <b>{fmt(match.sellPrice ?? match.unitPrice, match.currency)}</b>
                    </span>
                    {match.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-slate-400" /> {match.location}
                      </span>
                    )}
                    {match.ownerName && (
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3.5 w-3.5 text-slate-400" /> {match.ownerName}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {onPickForSale && match.type === 'yuk' && (
                  <button
                    type="button"
                    onClick={() => {
                      onPickForSale(match);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-violet-700"
                  >
                    <ShoppingCart className="h-3.5 w-3.5" /> Savatga qo‘shish
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openAddForm(match.code)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <PackagePlus className="h-3.5 w-3.5" /> Yangisini qo‘shish
                </button>
              </div>
            </div>
          )}

          {/* Not found callout */}
          {notFoundCode && !adding && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div className="flex-1">
                  <p className="text-sm font-bold text-slate-900">
                    “{notFoundCode}” bazadan topilmadi
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Yuklar, Asosiy vositalar (Asset) va Aksessuarlar bo‘limlaridan qidirildi.
                  </p>
                  <button
                    type="button"
                    onClick={() => openAddForm(notFoundCode)}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-700"
                  >
                    <PackagePlus className="h-4 w-4" /> Bazaga Qo‘shish
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Add new item form */}
          {adding && (
            <form onSubmit={handleSaveNewItem} className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              {aiHint && (
                <div
                  className={`flex items-start gap-2 rounded-xl border p-2.5 text-xs ${
                    aiHint.needsBossConfirm
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  }`}
                >
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-bold">
                      AI tavsiyasi: {aiHint.itemType.toUpperCase()} ({Math.round(aiHint.confidence * 100)}%)
                      {aiHint.needsBossConfirm ? ' — Boshliq tasdig‘i tavsiya etiladi!' : ''}
                    </p>
                    <p className="mt-0.5 opacity-90">{aiHint.reason}</p>
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">Bo‘lim (Turi)</label>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    ['yuk', 'Yuk (Ombor)'],
                    ['asset', 'Asset (Mulk)'],
                    ['aksessuar', 'Aksessuar'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setItemType(key)}
                      className={`rounded-xl border px-2 py-2 text-xs font-bold transition ${
                        itemType === key
                          ? 'border-violet-600 bg-violet-600 text-white shadow-sm'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-slate-600">Nomi *</label>
                  <input
                    required
                    type="text"
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder={itemType === 'asset' ? 'Masalan: Sony A7 IV kamera, MacBook Pro' : 'Buyum nomi'}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium outline-none focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    {itemType === 'asset' ? 'Qiymati' : 'Narxi / Tannarxi'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={itemPrice}
                    onChange={(e) => setItemPrice(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-violet-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600">Valyuta</label>
                    <select
                      value={itemCurrency}
                      onChange={(e) => setItemCurrency(e.target.value as Cur)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-sm font-semibold outline-none focus:border-violet-500"
                    >
                      <option value="UZS">UZS</option>
                      <option value="USD">USD</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600">Soni</label>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      value={itemQty}
                      onChange={(e) => setItemQty(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-sm font-semibold outline-none focus:border-violet-500"
                    />
                  </div>
                </div>
                {itemType === 'yuk' && (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600">Sotuv narxi</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={itemSellPrice}
                      onChange={(e) => setItemSellPrice(e.target.value)}
                      placeholder="Ixtiyoriy"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-violet-500"
                    />
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600">Shtrix-kod</label>
                  <input
                    type="text"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value)}
                    placeholder="Ixtiyoriy"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600">Joylashuvi (qayerda)</label>
                  <input
                    type="text"
                    value={itemLocation}
                    onChange={(e) => setItemLocation(e.target.value)}
                    placeholder="Ofis, Ombor, Filial..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600">Mas’ul xodim</label>
                  <input
                    list="scanner-workers-list"
                    type="text"
                    value={itemOwner}
                    onChange={(e) => setItemOwner(e.target.value)}
                    placeholder="Xodim ismi..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500"
                  />
                  <datalist id="scanner-workers-list">
                    {workers.map((w) => (
                      <option key={w.id} value={w.n || ''} />
                    ))}
                  </datalist>
                </div>
              </div>

              {isOwner && (
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-violet-200 bg-violet-50/70 px-3 py-2 text-xs font-semibold text-violet-900">
                  <input
                    type="checkbox"
                    checked={linkToCashbox}
                    onChange={(e) => setLinkToCashbox(e.target.checked)}
                    className="h-4 w-4 accent-violet-600"
                  />
                  <Wallet className="h-3.5 w-3.5 shrink-0" />
                  Kassaga xarajat sifatida ham bog‘lash (shu rasm chek/dalil bo‘ladi)
                </label>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAdding(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  Bekor
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
