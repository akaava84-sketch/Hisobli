import { useMemo, useRef, useState } from 'react';
import { uploadMediaApi, type ChatAuthContext } from '../lib/chatClient';
import {
  assetTotals,
  fmt,
  getOps,
  getPeopleByKind,
  stampRu,
  uid,
  type AssetRow,
  type Cur,
} from '../lib/daftarEngine';
import type { DaftarRecord } from '../lib/types';
import { compressImageFileToBase64, ImageLightbox, MediaThumb } from './MediaThumb';

export function AssetsTab({
  records,
  authCtx,
  onSaveRecord,
  onOpenScanner,
  onNotify,
}: {
  records: DaftarRecord[];
  authCtx: ChatAuthContext | null;
  onSaveRecord: (id: string, payload: Record<string, unknown>) => Promise<void>;
  onOpenScanner?: () => void;
  onNotify: (msg: string) => void;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [val, setVal] = useState('');
  const [cur, setCur] = useState<Cur>('UZS');
  const [qty, setQty] = useState('1');
  const [code, setCode] = useState('');
  const [location, setLocation] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [note, setNote] = useState('');
  const [imgId, setImgId] = useState('');
  const [imgPreview, setImgPreview] = useState('');
  const [imgB64, setImgB64] = useState('');
  const [imgMime, setImgMime] = useState('image/jpeg');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [lightbox, setLightbox] = useState<{ url: string; title: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const info = useMemo(() => assetTotals(records), [records]);
  const workers = useMemo(() => getPeopleByKind(records, 'x'), [records]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return info.list;
    return info.list.filter((a) =>
      `${a.n} ${a.code || ''} ${a.location || ''} ${a.ownerName || ''}`.toLowerCase().includes(q),
    );
  }, [info.list, search]);

  const openNew = () => {
    setEditId(null);
    setName('');
    setVal('');
    setCur('UZS');
    setQty('1');
    setCode('');
    setLocation('');
    setOwnerName('');
    setNote('');
    setImgId('');
    setImgPreview('');
    setImgB64('');
    setFormOpen(true);
  };

  const openEdit = (a: AssetRow) => {
    setEditId(a.id);
    setName(a.n);
    setVal(String(a.val || ''));
    setCur(a.u);
    setQty(String(a.q || 1));
    setCode(a.code || '');
    setLocation(a.location || '');
    setOwnerName(a.ownerName || '');
    setNote(a.note || '');
    setImgId(a.itemImageId || '');
    setImgPreview('');
    setImgB64('');
    setFormOpen(true);
  };

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const comp = await compressImageFileToBase64(file, 1024, 0.78);
      setImgB64(comp.dataBase64);
      setImgMime(comp.mimeType);
      setImgPreview(comp.dataUrl);
      onNotify('Asset rasmi tayyor ✓');
    } catch {
      onNotify('Rasmni yuklab bo‘lmadi');
    }
  };

  const handleSave = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      onNotify('Asset nomini kiriting');
      return;
    }
    setBusy(true);
    try {
      let finalImgId = imgId || undefined;
      if (imgB64 && authCtx) {
        try {
          const up = await uploadMediaApi(authCtx, {
            dataBase64: imgB64,
            mimeType: imgMime,
            fileName: `asset-${Date.now()}.jpg`,
          });
          finalImgId = up.id;
        } catch {
          onNotify('Rasm yuklanmadi, ma’lumot saqlanmoqda');
        }
      }
      const doc = records.find((r) => r.id === 'asset');
      const ops = [...getOps(doc)];
      const matchedW = workers.find((w) => w.n === ownerName.trim());
      const entry = {
        id: editId || uid(),
        n: cleanName,
        a: Math.max(0, Number(String(val).replace(/\s+/g, '')) || 0),
        u: cur,
        q: Math.max(1, Number(qty) || 1),
        code: code.trim() || undefined,
        location: location.trim() || undefined,
        ownerName: ownerName.trim() || undefined,
        workerId: matchedW?.id,
        note: note.trim() || undefined,
        itemImageId: finalImgId,
        d: stampRu(),
      };
      if (editId) {
        const idx = ops.findIndex((o) => String(o.id || '') === editId);
        if (idx >= 0) ops[idx] = { ...ops[idx], ...entry };
        else ops.push(entry);
      } else {
        ops.push(entry);
      }
      await onSaveRecord('asset', {
        k: 'as',
        n: 'Asosiy vositalar',
        ph: '',
        ops,
        at: Date.now(),
      });
      setFormOpen(false);
      onNotify(editId ? 'Asset yangilandi' : 'Asset qo‘shildi ✓');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    try {
      const doc = records.find((r) => r.id === 'asset');
      const ops = getOps(doc).filter((o) => String(o.id || '') !== id);
      await onSaveRecord('asset', {
        k: 'as',
        n: 'Asosiy vositalar',
        ph: '',
        ops,
        at: Date.now(),
      });
      onNotify('Asset o‘chirildi');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-2">
        <div className="card2" style={{ marginBottom: 0, padding: '10px 12px' }}>
          <small className="block">Jami Asset (UZS)</small>
          <b className="text-[15px]">{fmt(info.totalUZS, 'UZS')}</b>
          <small className="block mt-0.5">{info.totalCount} dona</small>
        </div>
        <div className="card2" style={{ marginBottom: 0, padding: '10px 12px' }}>
          <small className="block">Jami Asset (USD)</small>
          <b className="text-[15px] text-emerald-600">{fmt(info.totalUSD, 'USD')}</b>
          <small className="block mt-0.5">
            {info.mostExpensive ? `Eng qimmat: ${info.mostExpensive.n}` : '—'}
          </small>
        </div>
      </div>

      <div className="flex gap-2">
        <button type="button" className="p flex-1" onClick={openNew}>
          + Yangi Asset
        </button>
        {onOpenScanner && (
          <button type="button" className="flex-none px-4 font-bold" onClick={onOpenScanner}>
            📷 Skaner
          </button>
        )}
      </div>

      {formOpen && (
        <div className="card2 space-y-2">
          <div className="flex items-center justify-between">
            <b className="text-[14px]">{editId ? 'Asset tahrirlash' : 'Yangi asosiy vosita (Asset)'}</b>
            <button type="button" className="bare text-[12px]" onClick={() => setFormOpen(false)}>
              Yopish
            </button>
          </div>
          <input
            placeholder="Nomi (masalan: Sony A7 kamera, MacBook Pro, Cobalt)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ marginBottom: 0 }}
          />
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              placeholder="Qiymati"
              value={val}
              onChange={(e) => setVal(e.target.value)}
              style={{ marginBottom: 0 }}
            />
            <select
              value={cur}
              onChange={(e) => setCur(e.target.value as Cur)}
              style={{ marginBottom: 0 }}
            >
              <option value="UZS">UZS</option>
              <option value="USD">USD</option>
            </select>
            <input
              type="number"
              min="1"
              placeholder="Soni"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              style={{ marginBottom: 0 }}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              placeholder="Shtrix-kod"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              style={{ marginBottom: 0 }}
            />
            <input
              placeholder="Joylashuvi (Ofis, Ombor...)"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              style={{ marginBottom: 0 }}
            />
          </div>
          <input
            list="asset-workers-list"
            placeholder="Mas’ul xodim"
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            style={{ marginBottom: 0 }}
          />
          <datalist id="asset-workers-list">
            {workers.map((w) => (
              <option key={w.id} value={w.n || ''} />
            ))}
          </datalist>
          <input
            placeholder="Izoh (seriya raqami, holati...)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            style={{ marginBottom: 0 }}
          />
          <div className="flex items-center gap-2">
            <button type="button" className="flex-1 text-[12px] font-bold" onClick={() => fileRef.current?.click()}>
              📷 Rasm biriktirish
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => void pickPhoto(e.target.files?.[0])}
            />
            {(imgPreview || imgId) && (
              <button
                type="button"
                className="bare text-[12px] text-rose-500 font-bold"
                onClick={() => {
                  setImgId('');
                  setImgPreview('');
                  setImgB64('');
                }}
              >
                Olib tashlash
              </button>
            )}
          </div>
          {imgPreview ? (
            <img src={imgPreview} alt="Asset" className="max-h-36 rounded-xl object-contain bg-black/5 w-full" />
          ) : imgId ? (
            <MediaThumb
              mediaId={imgId}
              authCtx={authCtx}
              alt={name}
              size="md"
              onClick={(url) => setLightbox({ url, title: name })}
            />
          ) : null}
          <button type="button" className="p w-full" disabled={busy} onClick={() => void handleSave()}>
            {busy ? 'Saqlanmoqda...' : 'Saqlash'}
          </button>
        </div>
      )}

      <input
        placeholder="Asset qidirish (nomi, kod, joylashuv, mas’ul)..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      {filtered.length === 0 ? (
        <div className="empty">Hozircha asset (asosiy vosita) kiritilmagan</div>
      ) : (
        <div className="space-y-2">
          {filtered.map((a) => (
            <div key={a.id} className="card2 flex items-start gap-2.5" style={{ marginBottom: 0, padding: '10px 12px' }}>
              {a.itemImageId ? (
                <MediaThumb
                  mediaId={a.itemImageId}
                  authCtx={authCtx}
                  alt={a.n}
                  size="md"
                  onClick={(url) => setLightbox({ url, title: a.n })}
                />
              ) : (
                <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-xl">
                  🏷️
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <b className="text-[14px] leading-snug">{a.n}</b>
                  <b className="text-[13.5px] text-violet-600 shrink-0">{fmt(a.val * (a.q || 1), a.u)}</b>
                </div>
                <small className="block mt-0.5">
                  {a.q} dona × {fmt(a.val, a.u)}
                  {a.code ? ` · Kod: ${a.code}` : ''}
                </small>
                <small className="block mt-0.5 text-[var(--mute)]">
                  📍 {a.location || 'Joylashuv ko‘rsatilmagan'}
                  {a.ownerName ? ` · 👤 ${a.ownerName}` : ''}
                </small>
                <div className="flex gap-2 mt-2">
                  <button type="button" className="text-[12px] py-1 px-2.5" onClick={() => openEdit(a)}>
                    ✏️ Tahrirlash
                  </button>
                  <button
                    type="button"
                    className="trash text-[12px] py-1 px-2.5"
                    disabled={busy}
                    onClick={() => void handleDelete(a.id)}
                  >
                    🗑 O‘chirish
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      <ImageLightbox
        url={lightbox?.url ?? null}
        title={lightbox?.title}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}
