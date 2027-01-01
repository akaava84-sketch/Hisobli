export interface GmailMessageSummary {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
}

interface GmailListResponse {
  messages?: Array<{ id?: string; threadId?: string }>;
  error?: { message?: string; code?: number };
}

interface GmailMessageDetail {
  id?: string;
  threadId?: string;
  snippet?: string;
  payload?: {
    headers?: Array<{ name?: string; value?: string }>;
  };
}

function getHeader(
  headers: Array<{ name?: string; value?: string }> | undefined,
  name: string,
): string {
  const lower = name.toLowerCase();
  const found = headers?.find((h) => (h.name || '').toLowerCase() === lower);
  return found?.value || '';
}

function utf8ToBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeHeader(value: string): string {
  const clean = value.replace(/[\r\n]+/g, ' ').trim();
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  const bytes = new TextEncoder().encode(clean);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

export class GmailAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}

export async function fetchGmailMessages(
  accessToken: string,
  query = '',
  maxResults = 8,
): Promise<GmailMessageSummary[]> {
  const params = new URLSearchParams({
    maxResults: String(Math.min(Math.max(1, maxResults), 15)),
  });
  const q = query.trim();
  if (q) params.set('q', q);

  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (listRes.status === 401 || listRes.status === 403) {
    throw new GmailAuthError(
      'Gmail ruxsati eskirgan yoki berilmagan. «Gmail ulash» tugmasini qayta bosing.',
      listRes.status,
    );
  }
  const listData = (await listRes.json().catch(() => ({}))) as GmailListResponse;
  if (!listRes.ok) {
    throw new Error(listData.error?.message || 'Gmail xatlarini o‘qib bo‘lmadi.');
  }

  const ids = (listData.messages || [])
    .map((m) => m.id)
    .filter((id): id is string => Boolean(id))
    .slice(0, maxResults);

  if (ids.length === 0) return [];

  const details = await Promise.all(
    ids.map(async (id): Promise<GmailMessageSummary | null> => {
      try {
        const res = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          },
        );
        if (!res.ok) return null;
        const data = (await res.json()) as GmailMessageDetail;
        const headers = data.payload?.headers;
        return {
          id: data.id || id,
          threadId: data.threadId || '',
          from: getHeader(headers, 'From') || 'Noma’lum yuboruvchi',
          subject: getHeader(headers, 'Subject') || '(Mavzusiz)',
          date: getHeader(headers, 'Date') || '',
          snippet: (data.snippet || '').trim(),
        };
      } catch {
        return null;
      }
    }),
  );

  return details.filter((m): m is GmailMessageSummary => m !== null);
}

export async function sendGmailMessage(
  accessToken: string,
  payload: { to: string; subject: string; body: string },
): Promise<{ id: string }> {
  const toClean = payload.to.replace(/[\r\n]+/g, '').trim();
  if (!toClean || !toClean.includes('@')) {
    throw new Error('To‘g‘ri email manzilini kiriting.');
  }
  const subjectEncoded = encodeMimeHeader(payload.subject || 'Daftarim Business');
  const rawMime = [
    `To: ${toClean}`,
    `Subject: ${subjectEncoded}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    payload.body || '',
  ].join('\r\n');

  const raw = utf8ToBase64Url(rawMime);
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (res.status === 401 || res.status === 403) {
    throw new GmailAuthError(
      'Gmail orqali xat yuborish ruxsati eskirgan. «Gmail ulash» tugmasini qayta bosing.',
      res.status,
    );
  }
  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(data.error?.message || 'Gmail xatini yuborib bo‘lmadi.');
  }
  return { id: data.id || '' };
}

export function buildSmsUrl(phone: string, body: string): string {
  const cleanPhone = (phone || '').replace(/[^\d+]/g, '');
  const encodedBody = encodeURIComponent(body || '');
  return cleanPhone ? `sms:${cleanPhone}?body=${encodedBody}` : `sms:?body=${encodedBody}`;
}

export function buildTelegramUrl(handleOrPhone: string, body: string): string {
  const raw = (handleOrPhone || '').trim();
  const cleanText = encodeURIComponent(body || '');
  if (!raw) {
    return `https://t.me/share/url?url=${encodeURIComponent(' ')}&text=${cleanText}`;
  }
  if (raw.startsWith('@') || /^[A-Za-z][A-Za-z0-9_]{3,}$/.test(raw)) {
    const username = raw.replace(/^@+/, '').replace(/[^A-Za-z0-9_]/g, '');
    return cleanText
      ? `https://t.me/${username}?text=${cleanText}`
      : `https://t.me/${username}`;
  }
  const digits = raw.replace(/[^\d+]/g, '');
  if (digits.length >= 7) {
    const normalized = digits.startsWith('+') ? digits : `+${digits}`;
    return cleanText
      ? `https://t.me/${normalized}?text=${cleanText}`
      : `https://t.me/${normalized}`;
  }
  return `https://t.me/share/url?url=${encodeURIComponent(' ')}&text=${cleanText}`;
}
