import { useEffect, useState } from 'react';
import { Image as ImageIcon, X } from 'lucide-react';
import { fetchMediaObjectUrl, type ChatAuthContext } from '../lib/chatClient';

export async function compressImageFileToBase64(
  file: File,
  maxSide = 1280,
  quality = 0.78,
): Promise<{ dataBase64: string; mimeType: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Rasmni o‘qib bo‘lmadi'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Rasm formati noto‘g‘ri'));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas ishlamadi'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const mimeType = 'image/jpeg';
        const dataUrl = canvas.toDataURL(mimeType, quality);
        const dataBase64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
        resolve({ dataBase64, mimeType, dataUrl });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function captureVideoFrameBase64(
  video: HTMLVideoElement,
  maxSide = 1024,
  quality = 0.78,
): { dataBase64: string; mimeType: string; dataUrl: string } | null {
  if (!video.videoWidth || !video.videoHeight) return null;
  const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight, 1));
  const w = Math.max(1, Math.round(video.videoWidth * scale));
  const h = Math.max(1, Math.round(video.videoHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, w, h);
  const mimeType = 'image/jpeg';
  const dataUrl = canvas.toDataURL(mimeType, quality);
  return {
    dataBase64: dataUrl.replace(/^data:[^;]+;base64,/, ''),
    mimeType,
    dataUrl,
  };
}

export function MediaThumb({
  mediaId,
  authCtx,
  alt = 'Rasm',
  size = 'sm',
  onClick,
}: {
  mediaId?: string | null;
  authCtx: ChatAuthContext | null;
  alt?: string;
  size?: 'xs' | 'sm' | 'md';
  onClick?: (url: string) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    if (!mediaId || !authCtx?.workspaceId) {
      setUrl(null);
      return;
    }
    void fetchMediaObjectUrl(authCtx, mediaId).then((res) => {
      if (!active) return;
      if (res) setUrl(res);
      else setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [mediaId, authCtx?.workspaceId, authCtx?.workerToken]);

  if (!mediaId) return null;

  const dims =
    size === 'xs'
      ? 'h-8 w-8 rounded-lg'
      : size === 'md'
        ? 'h-14 w-14 rounded-xl'
        : 'h-10 w-10 rounded-xl';

  if (failed || !url) {
    return (
      <span
        className={`inline-flex ${dims} shrink-0 items-center justify-center border border-slate-200 bg-slate-100 text-slate-400`}
        title={alt}
      >
        <ImageIcon className="h-4 w-4" />
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick?.(url);
      }}
      className={`group relative inline-flex ${dims} shrink-0 overflow-hidden border border-slate-200 bg-slate-100 transition hover:scale-105 hover:border-violet-400`}
      title="Kattalashtirib ko‘rish"
    >
      <img src={url} alt={alt} className="h-full w-full object-cover" />
    </button>
  );
}

export function ImageLightbox({
  url,
  title,
  onClose,
}: {
  url: string | null;
  title?: string;
  onClose: () => void;
}) {
  if (!url) return null;
  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] max-w-2xl overflow-hidden rounded-2xl border border-white/15 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5 text-white">
          <span className="truncate text-sm font-semibold">{title || 'Rasm / Dalil'}</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-white/10 p-1.5 text-white transition hover:bg-white/20"
            aria-label="Yopish"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex max-h-[78vh] items-center justify-center bg-black p-2">
          <img src={url} alt={title || 'Rasm'} className="max-h-[74vh] max-w-full rounded-lg object-contain" />
        </div>
      </div>
    </div>
  );
}
