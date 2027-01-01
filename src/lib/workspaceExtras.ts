import type { PresentationDeck } from './chatClient';

export class WorkspaceAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'WorkspaceAuthError';
    this.status = status;
  }
}

export class WorkspaceApiDisabledError extends Error {
  apiName: string;
  enableUrl: string;
  constructor(message: string, apiName: string, enableUrl: string) {
    super(message);
    this.name = 'WorkspaceApiDisabledError';
    this.apiName = apiName;
    this.enableUrl = enableUrl;
  }
}

export interface DriveFileSummary {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface GoogleFormSummary {
  formId: string;
  title: string;
  responderUri?: string;
  questionCount: number;
}

export interface GoogleFormResponseRow {
  responseId: string;
  createTime?: string;
  answers: Array<{ questionId: string; value: string }>;
}

const LOCAL_FORMS_KEY = 'daftarim_gws_forms_meta_v1';
const LOCAL_SLIDES_KEY = 'daftarim_gws_slides_meta_v1';

function readLocalMeta(key: string): DriveFileSummary[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DriveFileSummary[]) : [];
  } catch {
    return [];
  }
}

function saveLocalMeta(key: string, item: DriveFileSummary): void {
  try {
    const prev = readLocalMeta(key).filter((x) => x.id !== item.id);
    localStorage.setItem(key, JSON.stringify([item, ...prev].slice(0, 40)));
  } catch {
    // ignore storage quota
  }
}

export function getSavedFormsMeta(): DriveFileSummary[] {
  return readLocalMeta(LOCAL_FORMS_KEY);
}

export function getSavedSlidesMeta(): DriveFileSummary[] {
  return readLocalMeta(LOCAL_SLIDES_KEY);
}

export function rememberFormMeta(item: DriveFileSummary): void {
  saveLocalMeta(LOCAL_FORMS_KEY, item);
}

export function rememberSlideMeta(item: DriveFileSummary): void {
  saveLocalMeta(LOCAL_SLIDES_KEY, item);
}

export function extractGoogleFileId(input: string): string {
  const s = (input || '').trim();
  if (!s) return '';
  const m = s.match(/\/d\/([a-zA-Z0-9_-]{12,})/);
  if (m) return m[1];
  const e = s.match(/\/forms\/d\/e\/([a-zA-Z0-9_-]{12,})/);
  if (e) return e[1];
  return /^[a-zA-Z0-9_-]{12,}$/.test(s) ? s : '';
}

function detectDisabledApiError(rawMsg: string): WorkspaceApiDisabledError | null {
  const lower = rawMsg.toLowerCase();
  if (!lower.includes('has not been used in project') && !lower.includes('is disabled')) {
    return null;
  }
  const urlMatch = rawMsg.match(/https:\/\/console\.developers\.google\.com\/apis\/api\/[^\s]+/);
  const nameMatch = rawMsg.match(/^([A-Za-z0-9 ]+API)/);
  return new WorkspaceApiDisabledError(
    rawMsg,
    nameMatch?.[1]?.trim() || 'Google API',
    urlMatch?.[0] || 'https://console.cloud.google.com/apis/library/drive.googleapis.com?project=258105613427',
  );
}

async function wsJson<T>(url: string, accessToken: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401 || res.status === 403) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    const msg = errBody.error?.message || 'Google ruxsati tugagan yoki yetarli emas. Qayta ulaning.';
    // Do NOT sign the user out if a specific Google API simply isn't enabled in Cloud Console!
    const disabledErr = detectDisabledApiError(msg);
    if (disabledErr) throw disabledErr;
    throw new WorkspaceAuthError(msg, res.status);
  }
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(errBody.error?.message || `Google API xatosi (${res.status})`);
  }
  return (await res.json()) as T;
}

export async function listDriveForms(accessToken: string): Promise<{
  files: DriveFileSummary[];
  driveDisabled?: WorkspaceApiDisabledError;
}> {
  const local = getSavedFormsMeta();
  try {
    const q = encodeURIComponent("mimeType='application/vnd.google-apps.form' and trashed=false");
    const fields = encodeURIComponent('files(id,name,modifiedTime,webViewLink)');
    const data = await wsJson<{ files?: DriveFileSummary[] }>(
      `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=20&orderBy=modifiedTime%20desc&fields=${fields}`,
      accessToken,
    );
    const remote = Array.isArray(data.files) ? data.files : [];
    const merged = [...remote];
    local.forEach((l) => {
      if (!merged.some((r) => r.id === l.id)) merged.push(l);
    });
    return { files: merged };
  } catch (err) {
    if (err instanceof WorkspaceApiDisabledError) {
      return { files: local, driveDisabled: err };
    }
    throw err;
  }
}

export async function createGoogleForm(
  accessToken: string,
  input: { title: string; description?: string; questions: string[] },
): Promise<GoogleFormSummary> {
  const title = input.title.trim() || 'Daftarim Business so‘rovnomasi';
  const created = await wsJson<{
    formId: string;
    info?: { title?: string };
    responderUri?: string;
  }>('https://forms.googleapis.com/v1/forms', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      info: {
        title,
        documentTitle: title,
      },
    }),
  });

  const cleanQuestions = input.questions.map((q) => q.trim()).filter(Boolean);
  const requests: Record<string, unknown>[] = [];
  if (input.description?.trim()) {
    requests.push({
      updateFormInfo: {
        info: { description: input.description.trim() },
        updateMask: 'description',
      },
    });
  }
  cleanQuestions.forEach((qText, idx) => {
    requests.push({
      createItem: {
        item: {
          title: qText,
          questionItem: {
            question: {
              required: idx === 0,
              textQuestion: { paragraph: false },
            },
          },
        },
        location: { index: idx },
      },
    });
  });

  if (requests.length > 0) {
    const safeId = encodeURIComponent(created.formId.trim());
    await wsJson(
      `https://forms.googleapis.com/v1/forms/${safeId}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests }),
      },
    );
  }

  const finalTitle = created.info?.title || title;
  rememberFormMeta({
    id: created.formId,
    name: finalTitle,
    modifiedTime: new Date().toISOString(),
    webViewLink:
      created.responderUri ||
      `https://docs.google.com/forms/d/${encodeURIComponent(created.formId)}/edit`,
  });

  return {
    formId: created.formId,
    title: finalTitle,
    responderUri: created.responderUri,
    questionCount: cleanQuestions.length,
  };
}

export async function listGoogleFormResponses(
  accessToken: string,
  formId: string,
): Promise<GoogleFormResponseRow[]> {
  const safeId = encodeURIComponent(formId.trim());
  const data = await wsJson<{
    responses?: Array<{
      responseId?: string;
      createTime?: string;
      answers?: Record<string, { textAnswers?: { answers?: Array<{ value?: string }> } }>;
    }>;
  }>(`https://forms.googleapis.com/v1/forms/${safeId}/responses`, accessToken);
  if (!Array.isArray(data.responses)) return [];
  return data.responses.map((r) => ({
    responseId: r.responseId || '',
    createTime: r.createTime,
    answers: Object.entries(r.answers || {}).map(([questionId, ans]) => ({
      questionId,
      value: (ans.textAnswers?.answers || []).map((a) => a.value || '').join(', '),
    })),
  }));
}

export async function listDriveSlides(accessToken: string): Promise<{
  files: DriveFileSummary[];
  driveDisabled?: WorkspaceApiDisabledError;
}> {
  const local = getSavedSlidesMeta();
  try {
    const q = encodeURIComponent("mimeType='application/vnd.google-apps.presentation' and trashed=false");
    const fields = encodeURIComponent('files(id,name,modifiedTime,webViewLink)');
    const data = await wsJson<{ files?: DriveFileSummary[] }>(
      `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=20&orderBy=modifiedTime%20desc&fields=${fields}`,
      accessToken,
    );
    const remote = Array.isArray(data.files) ? data.files : [];
    const merged = [...remote];
    local.forEach((l) => {
      if (!merged.some((r) => r.id === l.id)) merged.push(l);
    });
    return { files: merged };
  } catch (err) {
    if (err instanceof WorkspaceApiDisabledError) {
      return { files: local, driveDisabled: err };
    }
    throw err;
  }
}

export async function createGoogleSlideDeck(
  accessToken: string,
  deck: PresentationDeck,
  businessName: string,
): Promise<{ presentationId: string; url: string; title: string }> {
  const title = deck.title?.trim() || `${businessName} taqdimoti`;
  const created = await wsJson<{
    presentationId: string;
    slides?: Array<{ objectId: string }>;
  }>('https://slides.googleapis.com/v1/presentations', accessToken, {
    method: 'POST',
    body: JSON.stringify({ title }),
  });

  const presentationId = created.presentationId;
  const requests: Record<string, unknown>[] = [];
  const defaultSlideId = created.slides?.[0]?.objectId;

  deck.slides.slice(0, 10).forEach((s, i) => {
    const slideId = `daftar_slide_${i}`;
    const titleBoxId = `daftar_title_${i}`;
    const bodyBoxId = `daftar_body_${i}`;
    requests.push({
      createSlide: {
        objectId: slideId,
        insertionIndex: i,
        slideLayoutReference: { predefinedLayout: 'BLANK' },
      },
    });
    requests.push({
      createShape: {
        objectId: titleBoxId,
        shapeType: 'TEXT_BOX',
        elementProperties: {
          pageObjectId: slideId,
          size: { width: { magnitude: 620, unit: 'PT' }, height: { magnitude: 56, unit: 'PT' } },
          transform: { scaleX: 1, scaleY: 1, translateX: 48, translateY: 36, unit: 'PT' },
        },
      },
    });
    requests.push({
      insertText: {
        objectId: titleBoxId,
        insertionIndex: 0,
        text: `${s.heading}${s.metricValue ? ` — ${s.metricLabel}: ${s.metricValue}` : ''}`,
      },
    });
    requests.push({
      updateTextStyle: {
        objectId: titleBoxId,
        style: { bold: true, fontSize: { magnitude: 22, unit: 'PT' } },
        fields: 'bold,fontSize',
      },
    });
    const bodyText = s.bullets.length > 0 ? s.bullets.map((b) => `• ${b}`).join('\n') : s.narration || '';
    if (bodyText) {
      requests.push({
        createShape: {
          objectId: bodyBoxId,
          shapeType: 'TEXT_BOX',
          elementProperties: {
            pageObjectId: slideId,
            size: { width: { magnitude: 620, unit: 'PT' }, height: { magnitude: 240, unit: 'PT' } },
            transform: { scaleX: 1, scaleY: 1, translateX: 48, translateY: 112, unit: 'PT' },
          },
        },
      });
      requests.push({
        insertText: { objectId: bodyBoxId, insertionIndex: 0, text: bodyText },
      });
      requests.push({
        updateTextStyle: {
          objectId: bodyBoxId,
          style: { fontSize: { magnitude: 15, unit: 'PT' } },
          fields: 'fontSize',
        },
      });
    }
  });

  if (defaultSlideId && deck.slides.length > 0) {
    requests.push({ deleteObject: { objectId: defaultSlideId } });
  }

  if (requests.length > 0) {
    const safeId = encodeURIComponent(presentationId.trim());
    await wsJson(
      `https://slides.googleapis.com/v1/presentations/${safeId}:batchUpdate`,
      accessToken,
      { method: 'POST', body: JSON.stringify({ requests }) },
    );
  }

  const url = `https://docs.google.com/presentation/d/${encodeURIComponent(presentationId)}/edit`;
  rememberSlideMeta({
    id: presentationId,
    name: title,
    modifiedTime: new Date().toISOString(),
    webViewLink: url,
  });

  return { presentationId, title, url };
}
