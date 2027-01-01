import { useCallback, useEffect, useState } from 'react';
import {
  ExternalLink,
  FileText,
  Loader2,
  Plus,
  Presentation,
  RefreshCw,
  StickyNote,
  X,
} from 'lucide-react';
import { connectGoogleWorkspace, getWorkspaceAccessToken } from '../lib/firebase';
import {
  createGoogleForm,
  createGoogleSlideDeck,
  extractGoogleFileId,
  listDriveForms,
  listDriveSlides,
  listGoogleFormResponses,
  rememberFormMeta,
  rememberSlideMeta,
  WorkspaceApiDisabledError,
  WorkspaceAuthError,
  type DriveFileSummary,
  type GoogleFormResponseRow,
} from '../lib/workspaceExtras';

interface GoogleWorkspaceModalProps {
  open: boolean;
  workspaceName: string;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

type WsTab = 'forms' | 'slides' | 'keep';

function GoogleSignInButton({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className="mx-auto flex items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 active:scale-[0.98] disabled:opacity-60"
    >
      <svg viewBox="0 0 48 48" className="h-5 w-5 shrink-0">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
      <span>{busy ? 'Ulanmoqda...' : 'Sign in with Google'}</span>
    </button>
  );
}

export function GoogleWorkspaceModal({
  open,
  workspaceName,
  onClose,
  onNotify,
}: GoogleWorkspaceModalProps) {
  const [tab, setTab] = useState<WsTab>('forms');
  const [token, setToken] = useState<string | null>(() => getWorkspaceAccessToken());
  const [authBusy, setAuthBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [apiEnableLink, setApiEnableLink] = useState<{ apiName: string; url: string } | null>(null);
  const [driveInfoBanner, setDriveInfoBanner] = useState<string | null>(null);

  // Forms state
  const [forms, setForms] = useState<DriveFileSummary[]>([]);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formQuestions, setFormQuestions] = useState('Ismingiz?\nTelefon raqamingiz?\nBuyurtma yoki savolingiz?');
  const [formIdInput, setFormIdInput] = useState('');
  const [creatingForm, setCreatingForm] = useState(false);
  const [activeFormResponses, setActiveFormResponses] = useState<{
    formName: string;
    rows: GoogleFormResponseRow[];
  } | null>(null);

  // Slides state
  const [slides, setSlides] = useState<DriveFileSummary[]>([]);
  const [slideTitle, setSlideTitle] = useState('');
  const [slideHeading, setSlideHeading] = useState('Biznes holati');
  const [slideBullets, setSlideBullets] = useState('Savdo natijalari\nKassa va qarzlar\nKeyingi rejalar');
  const [slideIdInput, setSlideIdInput] = useState('');
  const [creatingSlide, setCreatingSlide] = useState(false);

  // Explicit confirmation modal state
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    action: () => Promise<void>;
  } | null>(null);

  const loadData = useCallback(async (activeToken: string, activeTab: WsTab) => {
    if (activeTab === 'keep') return;
    setLoading(true);
    setError(null);
    setApiEnableLink(null);
    try {
      if (activeTab === 'forms') {
        const res = await listDriveForms(activeToken);
        setForms(res.files);
        setDriveInfoBanner(res.driveDisabled ? res.driveDisabled.enableUrl : null);
      } else if (activeTab === 'slides') {
        const res = await listDriveSlides(activeToken);
        setSlides(res.files);
        setDriveInfoBanner(res.driveDisabled ? res.driveDisabled.enableUrl : null);
      }
    } catch (err) {
      if (err instanceof WorkspaceApiDisabledError) {
        setApiEnableLink({ apiName: err.apiName, url: err.enableUrl });
        setError(`${err.apiName} hozircha o‘chiq.`);
      } else if (err instanceof WorkspaceAuthError) {
        setToken(null);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Google ma’lumotlarini yuklab bo‘lmadi.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const current = getWorkspaceAccessToken();
    setToken(current);
    if (current) {
      void loadData(current, tab);
    }
  }, [open, tab, loadData]);

  if (!open) return null;

  const handleConnect = async () => {
    setAuthBusy(true);
    setError(null);
    setApiEnableLink(null);
    try {
      const res = await connectGoogleWorkspace();
      setToken(res.accessToken);
      await loadData(res.accessToken, tab);
      onNotify('Google Workspace ulandi!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google ulanishi bekor qilindi.');
    } finally {
      setAuthBusy(false);
    }
  };

  const requestCreateForm = () => {
    if (!token) return;
    const title = formTitle.trim() || `${workspaceName} so‘rovnomasi`;
    const qs = formQuestions.split('\n').map((q) => q.trim()).filter(Boolean);
    setConfirmState({
      title: 'Yangi Google Form yaratilsinmi?',
      description: `Google hisobingizda "${title}" nomli ${qs.length} ta savoldan iborat yangi forma yaratiladi.`,
      action: async () => {
        setCreatingForm(true);
        setError(null);
        setApiEnableLink(null);
        try {
          const created = await createGoogleForm(token, { title, description: formDesc, questions: qs });
          onNotify(`Google Form yaratildi: ${created.title}`);
          setFormTitle('');
          setFormDesc('');
          await loadData(token, 'forms');
        } catch (err) {
          if (err instanceof WorkspaceApiDisabledError) {
            setApiEnableLink({ apiName: err.apiName, url: err.enableUrl });
            setError(`${err.apiName} yoqilmagan — quyidagi havola orqali 1 bosishda yoqib, qayta urinib ko‘ring.`);
          } else if (err instanceof WorkspaceAuthError) {
            setToken(null);
            setError(err.message);
          } else {
            const msg = err instanceof Error ? err.message : 'Forma yaratilmadi';
            setError(msg);
            onNotify(msg);
          }
        } finally {
          setCreatingForm(false);
        }
      },
    });
  };

  const handleOpenResponses = async (f: DriveFileSummary) => {
    if (!token) return;
    setLoading(true);
    setError(null);
    setApiEnableLink(null);
    try {
      const rows = await listGoogleFormResponses(token, f.id);
      setActiveFormResponses({ formName: f.name, rows });
    } catch (err) {
      if (err instanceof WorkspaceApiDisabledError) {
        setApiEnableLink({ apiName: err.apiName, url: err.enableUrl });
        setError(`${err.apiName} yoqilmagan.`);
      } else {
        setError(err instanceof Error ? err.message : 'Javoblarni o‘qib bo‘lmadi');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAddFormByUrl = () => {
    const id = extractGoogleFileId(formIdInput);
    if (!id) return onNotify('To‘g‘ri Google Form havolasi yoki ID kiriting.');
    const item: DriveFileSummary = {
      id,
      name: `Google Form (${id.slice(0, 8)}…)`,
      modifiedTime: new Date().toISOString(),
      webViewLink: `https://docs.google.com/forms/d/${encodeURIComponent(id)}/edit`,
    };
    rememberFormMeta(item);
    setForms((prev) => [item, ...prev.filter((x) => x.id !== id)]);
    setFormIdInput('');
    if (token) void handleOpenResponses(item);
  };

  const requestCreateSlide = () => {
    if (!token) return;
    const title = slideTitle.trim() || `${workspaceName} hisobot taqdimoti`;
    const bullets = slideBullets.split('\n').map((b) => b.trim()).filter(Boolean);
    setConfirmState({
      title: 'Yangi Google Slides taqdimoti yaratilsinmi?',
      description: `Google hisobingizda "${title}" nomli yangi taqdimot yaratiladi.`,
      action: async () => {
        setCreatingSlide(true);
        setError(null);
        setApiEnableLink(null);
        try {
          const created = await createGoogleSlideDeck(
            token,
            {
              title,
              subtitle: workspaceName,
              slides: [
                {
                  heading: slideHeading.trim() || title,
                  bullets,
                  metricLabel: 'Biznes',
                  metricValue: workspaceName,
                  accent: '#6a35e8',
                  narration: '',
                },
              ],
            },
            workspaceName,
          );
          onNotify(`Google Slides yaratildi: ${created.title}`);
          setSlideTitle('');
          await loadData(token, 'slides');
        } catch (err) {
          if (err instanceof WorkspaceApiDisabledError) {
            setApiEnableLink({ apiName: err.apiName, url: err.enableUrl });
            setError(`${err.apiName} yoqilmagan — quyidagi havola orqali 1 bosishda yoqib, qayta urinib ko‘ring.`);
          } else if (err instanceof WorkspaceAuthError) {
            setToken(null);
            setError(err.message);
          } else {
            const msg = err instanceof Error ? err.message : 'Taqdimot yaratilmadi';
            setError(msg);
            onNotify(msg);
          }
        } finally {
          setCreatingSlide(false);
        }
      },
    });
  };

  const handleAddSlideByUrl = () => {
    const id = extractGoogleFileId(slideIdInput);
    if (!id) return onNotify('To‘g‘ri Google Slides havolasi yoki ID kiriting.');
    const item: DriveFileSummary = {
      id,
      name: `Google Slides (${id.slice(0, 8)}…)`,
      modifiedTime: new Date().toISOString(),
      webViewLink: `https://docs.google.com/presentation/d/${encodeURIComponent(id)}/edit`,
    };
    rememberSlideMeta(item);
    setSlides((prev) => [item, ...prev.filter((x) => x.id !== id)]);
    setSlideIdInput('');
    onNotify('Taqdimot ro‘yxatga qo‘shildi.');
  };

  return (
    <div
      className="fixed inset-0 z-[105] flex items-end sm:items-center justify-center bg-black/65 p-0 sm:p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[540px] max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--card)] text-[var(--ink)] border border-[var(--line)] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--line)]">
          <div>
            <b className="text-[15.5px] block">Google Workspace (Forms · Slides · Keep)</b>
            <small className="text-[var(--mute)]">Haqiqiy Google hisobingiz bilan ishlaydi</small>
          </div>
          <button type="button" className="bare p-1.5" onClick={onClose} aria-label="Yopish">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 px-4 pt-3">
          {([
            ['forms', 'Forms', FileText],
            ['slides', 'Slides', Presentation],
            ['keep', 'Keep', StickyNote],
          ] as const).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              className={`flex items-center justify-center gap-1.5 text-[12.5px] font-bold ${tab === key ? 'p' : ''}`}
              style={{ minHeight: 38 }}
              onClick={() => {
                setTab(key);
                setActiveFormResponses(null);
              }}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === 'keep' ? (
            <div className="rounded-2xl p-4 space-y-2" style={{ background: 'var(--bg)', border: '1px solid var(--line)' }}>
              <b className="block text-[14px]">Google Keep haqida muhim ma’lumot</b>
              <p className="text-[12.5px] leading-relaxed text-[var(--mute)]">
                Google Keep API faqat korporativ Google Workspace (Enterprise domain-wide delegation) akkauntlari uchun ochiq. Oddiy <b>@gmail.com</b> hisoblarida Google bu ruxsatni bermaydi.
              </p>
              <p className="text-[12.5px] leading-relaxed text-[var(--mute)]">
                Tezkor eslatma va vazifalar uchun ilova ichidagi <b>Vazifalar (Javohir)</b> bo‘limidan foydalanishingiz mumkin.
              </p>
            </div>
          ) : !token ? (
            <div className="rounded-2xl p-5 text-center space-y-3" style={{ background: 'var(--bg)', border: '1px solid var(--line)' }}>
              <b className="block text-[14.5px]">Google hisobingizni ulang</b>
              <p className="text-[12.5px] text-[var(--mute)]">
                Ruxsatingiz bilan Google Forms yaratish, javoblarni ko‘rish va Google Slides taqdimotlarini ochish imkoniyati yoqiladi.
              </p>
              <GoogleSignInButton onClick={() => void handleConnect()} busy={authBusy} />
              {error && <p className="text-[12px] text-[#f43f5e] font-semibold break-words">{error}</p>}
              {apiEnableLink && (
                <a
                  href={apiEnableLink.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-bold text-white"
                  style={{ background: '#2563eb' }}
                >
                  {apiEnableLink.apiName}’ni yoqish <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-[var(--mute)]">
                  {tab === 'forms' ? `Google Forms (${forms.length})` : `Google Slides (${slides.length})`}
                </span>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void loadData(token, tab)}
                  className="flex items-center gap-1 text-[12px]"
                  style={{ minHeight: 32, padding: '4px 10px', flex: 'none' }}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Yangilash
                </button>
              </div>

              {driveInfoBanner && (
                <div
                  className="rounded-xl p-2.5 text-[11.5px] flex items-center justify-between gap-2 flex-wrap"
                  style={{ background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.4)' }}
                >
                  <span className="text-[var(--ink)]">
                    <b>Forms</b> va <b>Slides</b> yaratish to‘g‘ridan-to‘g‘ri ishlaydi. Eski fayllarni avtomatik ko‘rish uchun Drive API yoqilishi kerak.
                  </span>
                  <a
                    href={driveInfoBanner}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-bold underline shrink-0"
                    style={{ color: '#f59e0b' }}
                  >
                    Drive API’ni yoqish <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}

              {error && (
                <div className="rounded-xl p-2.5 text-[12px] font-semibold text-[#f43f5e] space-y-2" style={{ background: 'rgba(244,63,94,0.1)', border: '1px solid rgba(244,63,94,0.35)' }}>
                  <div className="break-words">{error}</div>
                  {apiEnableLink && (
                    <a
                      href={apiEnableLink.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11.5px] font-bold text-white"
                      style={{ background: '#2563eb' }}
                    >
                      {apiEnableLink.apiName}’ni yoqish <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              )}

              {tab === 'forms' && (
                <>
                  <div className="rounded-2xl p-3 space-y-2" style={{ background: 'var(--bg)', border: '1px solid var(--line)' }}>
                    <b className="text-[13px] block">Yangi Google Form yaratish</b>
                    <input
                      placeholder="Forma nomi (masalan: Mijozlar so‘rovnomasi)"
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      style={{ marginBottom: 0 }}
                    />
                    <input
                      placeholder="Qisqa tavsif (ixtiyoriy)"
                      value={formDesc}
                      onChange={(e) => setFormDesc(e.target.value)}
                      style={{ marginBottom: 0 }}
                    />
                    <textarea
                      rows={3}
                      placeholder="Har bir qatorda bitta savol..."
                      value={formQuestions}
                      onChange={(e) => setFormQuestions(e.target.value)}
                      style={{ marginBottom: 0 }}
                    />
                    <button
                      type="button"
                      className="p w-full flex items-center justify-center gap-1.5 font-bold"
                      style={{ minHeight: 38 }}
                      disabled={creatingForm}
                      onClick={requestCreateForm}
                    >
                      {creatingForm ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                      Google Form yaratish
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      placeholder="Form URL yoki ID (javoblarni ochish)"
                      value={formIdInput}
                      onChange={(e) => setFormIdInput(e.target.value)}
                      style={{ marginBottom: 0, flex: 1, minHeight: 36 }}
                    />
                    <button
                      type="button"
                      style={{ minHeight: 36, padding: '4px 12px', flex: 'none' }}
                      onClick={handleAddFormByUrl}
                    >
                      Ochish
                    </button>
                  </div>

                  {activeFormResponses && (
                    <div className="rounded-2xl p-3 space-y-2" style={{ background: 'var(--bg)', border: '1px solid var(--main)' }}>
                      <div className="flex items-center justify-between">
                        <b className="text-[13px] truncate">Javoblar: {activeFormResponses.formName}</b>
                        <button type="button" className="bare text-[11px] font-bold" onClick={() => setActiveFormResponses(null)}>
                          Yopish
                        </button>
                      </div>
                      {activeFormResponses.rows.length === 0 ? (
                        <div className="text-[12px] text-[var(--mute)] py-2">Hozircha javoblar yo‘q.</div>
                      ) : (
                        activeFormResponses.rows.slice(0, 15).map((r) => (
                          <div key={r.responseId} className="rounded-lg p-2 text-[12px]" style={{ background: 'var(--card)', border: '1px solid var(--line)' }}>
                            <small className="block text-[var(--mute)]">{r.createTime?.slice(0, 16).replace('T', ' ') || r.responseId}</small>
                            {r.answers.map((a) => (
                              <div key={a.questionId}>{a.value || '—'}</div>
                            ))}
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {loading ? (
                    <div className="text-center py-4 text-[12.5px] text-[var(--mute)]">Yuklanmoqda...</div>
                  ) : forms.length === 0 ? (
                    <div className="text-center py-3 text-[12.5px] text-[var(--mute)]">
                      Hozircha forma yo‘q. Yuqoridan yangi forma yarating yoki havolasini kiriting.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {forms.map((f) => (
                        <div key={f.id} className="item flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <b className="block text-[13px] truncate">{f.name}</b>
                            <small className="text-[var(--mute)]">{f.modifiedTime?.slice(0, 10) || ''}</small>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              style={{ minHeight: 30, padding: '2px 8px', fontSize: 11.5 }}
                              onClick={() => void handleOpenResponses(f)}
                            >
                              Javoblar
                            </button>
                            {f.webViewLink && (
                              <a
                                href={f.webViewLink}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1.5 rounded-lg border border-[var(--line)]"
                                title="Google Forms’da ochish"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {tab === 'slides' && (
                <>
                  <div className="rounded-2xl p-3 space-y-2" style={{ background: 'var(--bg)', border: '1px solid var(--line)' }}>
                    <b className="text-[13px] block">Yangi Google Slides yaratish</b>
                    <input
                      placeholder="Taqdimot nomi"
                      value={slideTitle}
                      onChange={(e) => setSlideTitle(e.target.value)}
                      style={{ marginBottom: 0 }}
                    />
                    <input
                      placeholder="Slayd sarlavhasi"
                      value={slideHeading}
                      onChange={(e) => setSlideHeading(e.target.value)}
                      style={{ marginBottom: 0 }}
                    />
                    <textarea
                      rows={3}
                      placeholder="Har bir qatorda bitta band..."
                      value={slideBullets}
                      onChange={(e) => setSlideBullets(e.target.value)}
                      style={{ marginBottom: 0 }}
                    />
                    <button
                      type="button"
                      className="p w-full flex items-center justify-center gap-1.5 font-bold"
                      style={{ minHeight: 38 }}
                      disabled={creatingSlide}
                      onClick={requestCreateSlide}
                    >
                      {creatingSlide ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                      Google Slides yaratish
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      placeholder="Slides URL yoki ID (ro‘yxatga qo‘shish)"
                      value={slideIdInput}
                      onChange={(e) => setSlideIdInput(e.target.value)}
                      style={{ marginBottom: 0, flex: 1, minHeight: 36 }}
                    />
                    <button
                      type="button"
                      style={{ minHeight: 36, padding: '4px 12px', flex: 'none' }}
                      onClick={handleAddSlideByUrl}
                    >
                      Qo‘shish
                    </button>
                  </div>

                  {loading ? (
                    <div className="text-center py-4 text-[12.5px] text-[var(--mute)]">Yuklanmoqda...</div>
                  ) : slides.length === 0 ? (
                    <div className="text-center py-3 text-[12.5px] text-[var(--mute)]">
                      Hozircha taqdimot yo‘q. Yuqoridan yangi taqdimot yarating yoki havolasini kiriting.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {slides.map((s) => (
                        <div key={s.id} className="item flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <b className="block text-[13px] truncate">{s.name}</b>
                            <small className="text-[var(--mute)]">{s.modifiedTime?.slice(0, 10) || ''}</small>
                          </div>
                          {s.webViewLink && (
                            <a
                              href={s.webViewLink}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 rounded-lg border border-[var(--line)] shrink-0"
                              title="Google Slides’da ochish"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>

      {confirmState && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-[360px] rounded-2xl bg-[var(--card)] text-[var(--ink)] border border-[var(--line)] p-4 shadow-2xl space-y-3">
            <b className="block text-[15px]">{confirmState.title}</b>
            <p className="text-[12.5px] text-[var(--mute)] leading-relaxed">{confirmState.description}</p>
            <div className="two gap-2">
              <button type="button" onClick={() => setConfirmState(null)}>
                Bekor qilish
              </button>
              <button
                type="button"
                className="p font-bold"
                onClick={() => {
                  const fn = confirmState.action;
                  setConfirmState(null);
                  void fn();
                }}
              >
                Tasdiqlash
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
