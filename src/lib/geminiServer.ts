import {
  Behavior,
  GoogleGenAI,
  Type,
  type FunctionDeclaration,
} from '@google/genai';

export type AgentKind = 'boss' | 'ops' | 'stats' | 'tasks';
export type RoundtableSpeaker = 'ops' | 'stats' | 'tasks';

export const AGENT_PERSONAS: Record<
  AgentKind,
  { name: string; role: string; voice: string; accent: string; style: string }
> = {
  boss: {
    name: 'Boshliq',
    role: 'Agentlar boshlig‘i',
    voice: 'Algenib',
    accent: '#f43f5e',
    style: 'Very deep, slow, commanding mature older male CEO voice (strong low bass tone) speaking sharp, authoritative, natural Uzbek giving clear assignments to Aziz, Malika, and Javohir',
  },
  ops: {
    name: 'Aziz',
    role: 'Kirim-chiqim va buyurtma',
    voice: 'Puck',
    accent: '#6a35e8',
    style: 'Fast, upbeat, playful, bright young male voice with crisp energetic rhythm speaking lively conversational Uzbek',
  },
  stats: {
    name: 'Malika',
    role: 'Statistika va tahlil',
    voice: 'Zephyr',
    accent: '#10b981',
    style: 'Unmistakably feminine, high-pitched, sweet, gentle, smiling young woman voice ("shirin, asal, yoqimli ayol ovozi") speaking graceful, melodic, warm Uzbek',
  },
  tasks: {
    name: 'Javohir',
    role: 'Vazifa va taqdimot',
    voice: 'Enceladus',
    accent: '#f59e0b',
    style: 'Soft, calm, breathy, unhurried male voice with a quiet thoughtful tone speaking measured, reliable, natural Uzbek',
  },
};

export interface RoundtableTurn {
  speaker: RoundtableSpeaker;
  name: string;
  text: string;
  replyingTo?: string;
}

export interface PendingEntityAction {
  id: string;
  kind: 'm' | 't' | 'x' | 'p' | 'as' | 'ak';
  name: string;
  phone?: string;
  telegram?: string;
  birthday?: string;
  costPrice?: number;
  sellPrice?: number;
  qty?: number;
  currency?: 'UZS' | 'USD';
  location?: string;
  ownerName?: string;
  barcode?: string;
  itemImageId?: string;
}

export type UiCommand = 'open_quick_sale' | 'open_new_order' | 'open_scanner' | 'open_assets' | 'open_chat';

export interface RoundtableResult {
  transcript: string;
  turns: RoundtableTurn[];
  pendingActions: PendingFinanceAction[];
  pendingEntities: PendingEntityAction[];
  highlights: StatHighlight[];
  pendingTasks: PendingTaskAction[];
  presentation: PresentationDeck | null;
}

export interface AgentHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

export interface PendingFinanceAction {
  id: string;
  type: 'cash_in' | 'cash_out' | 'order';
  summary: string;
  amount: number;
  currency: 'UZS' | 'USD';
  category: string;
  note: string;
  date: string;
  customer?: string;
  itemName?: string;
  qty?: number;
  unitPrice?: number;
  when?: string;
}

export interface PendingDebtAction {
  id: string;
  targetKind?: 'm' | 't' | 'x';
  customerId?: string;
  customerName: string;
  direction: 'debt_add' | 'debt_pay';
  amount: number;
  currency: 'UZS' | 'USD';
  note: string;
  date: string;
}

export interface StatHighlight {
  label: string;
  value: string;
  tone: 'good' | 'bad' | 'neutral';
}

export interface PendingTaskAction {
  id: string;
  title: string;
  workerName: string;
  due: string;
}

export interface PresentationSlide {
  heading: string;
  bullets: string[];
  metricLabel: string;
  metricValue: string;
  accent: string;
  narration: string;
}

export interface PresentationDeck {
  title: string;
  subtitle: string;
  slides: PresentationSlide[];
}

export interface PendingEmailDraft {
  id: string;
  to: string;
  recipientName?: string;
  subject: string;
  body: string;
}

export interface PendingSmsDraft {
  id: string;
  phone: string;
  recipientName: string;
  body: string;
}

export interface PendingTelegramDraft {
  id: string;
  handleOrPhone: string;
  recipientName: string;
  body: string;
}

export interface CodeChangeSuggestion {
  id: string;
  file: string;
  summary: string;
  code: string;
}

export interface TelegramBotDraft {
  id: string;
  text: string;
  chatId?: string;
}

export interface GmailContextItem {
  from: string;
  subject: string;
  date: string;
  snippet: string;
}

export interface AgentRunResult {
  reply: string;
  transcript: string;
  pendingActions: PendingFinanceAction[];
  pendingDebtActions: PendingDebtAction[];
  pendingEntities: PendingEntityAction[];
  highlights: StatHighlight[];
  pendingTasks: PendingTaskAction[];
  presentation: PresentationDeck | null;
  emailDrafts: PendingEmailDraft[];
  emailQuery?: string;
  smsDrafts: PendingSmsDraft[];
  telegramDrafts: PendingTelegramDraft[];
  telegramBotMessages: TelegramBotDraft[];
  codeChanges: CodeChangeSuggestion[];
  aiStudioPrompt?: string;
  uiCommand?: UiCommand;
}

export interface TeamBriefingResult {
  generatedAt: number;
  headline: string;
  readySummary: string;
  dialogue: Array<{ speaker: AgentKind; name: string; text: string }>;
  highlights: StatHighlight[];
  recommendedActions: PendingFinanceAction[];
  recommendedEntities: PendingEntityAction[];
  recommendedTasks: PendingTaskAction[];
  recommendedSms: PendingSmsDraft[];
  recommendedBotText: string;
  presentation?: PresentationDeck | null;
}

export class GeminiConfigError extends Error {
  status: number;
  constructor(message: string, status = 503) {
    super(message);
    this.status = status;
  }
}

const requireGeminiApiKey = (): string => {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || !apiKey.trim()) {
    throw new GeminiConfigError(
      'Jonli AI agentlar ishlashi uchun GEMINI_API_KEY sozlanmagan. Iltimos, Settings > Secrets bo‘limida API kalitini ulang.',
      503,
    );
  }
  return apiKey.trim();
};

const getGeminiClient = () =>
  new GoogleGenAI({
    apiKey: requireGeminiApiKey(),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

let cachedAudioAiKey = '';
let cachedAudioAi: GoogleGenAI | null = null;
const getAudioClient = () => {
  const key = requireGeminiApiKey();
  if (!cachedAudioAi || cachedAudioAiKey !== key) {
    cachedAudioAiKey = key;
    cachedAudioAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAudioAi;
};

let cachedLiveAiKey = '';
let cachedLiveAi: GoogleGenAI | null = null;
export const getLiveClient = () => {
  const key = requireGeminiApiKey();
  if (!cachedLiveAi || cachedLiveAiKey !== key) {
    cachedLiveAiKey = key;
    cachedLiveAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedLiveAi;
};

const STRICT_SECTION_MAP = `
STRICT SECTION MAP (never mix sections!):
- Asosiy (Dashboard): Farq & Sof holat (TEPADA!), Kassa & Ombor statistikasi (pastida). Assetlar qiymati esa faqat ALOHIDA ko‘rsatiladi — sof holat, foyda yoki boshqa moliyaviy hisob-kitoblarga ASLO qo‘shilmaydi!
- Mijozlar (kind="m"): ONLY customers/clients (ismi, telefon, Telegram, manzil, balans). Saying "mijoz qo'sh" / "yangi klent" MUST go ONLY to pendingEntities kind="m", NEVER to Kirim-chiqim!
- Ta'minotchilar (kind="t"): suppliers.
- Yuklar / Mahsulot (kind="p"): goods/warehouse inventory (nomi, shtrix-kod, soni, tannarx, sotuv narxi, joylashuv).
- Asosiy vositalar / Asset (kind="as"): business property/equipment (mashina, kamera, noutbuk, uskuna; qiymati, valyuta, soni, joylashuvi, mas'ul xodim, shtrix-kod, rasm). NEVER mix Asset value into sof/profit totals!
- Aksessuarlar (kind="ak"): accessories (nomi, soni, narx, joylashuv, rasm).
- Kirim-chiqim / Kassa (pendingActions cash_in / cash_out): income/expenses ONLY, with receipt_image check. Warn on large sums (>= 1,000,000 UZS or >= 100 USD) without receipt photo, never silently drop the entry.
- Tezkor sotuv ("tezkor sotuv och"): set uiCommand="open_quick_sale".
- Yangi buyurtma ("buyurtmani yoz yangi"): set uiCommand="open_new_order" AND extract order items into pendingActions type="order".
- Kamera / Skaner ("skaner och", "kamera och"): set uiCommand="open_scanner".
- Xodimlar bilan ichki chat ("chat och", "xodimga habar yoz", "[ism]ga chatda yoz"): ALWAYS use the app's INTERNAL employee Chat (open_chat / send_internal_chat), NEVER Telegram Bot unless the user EXPLICITLY says "telegram" or "bot"!
- Tahlil va Hisobot (Malika): analytics, Asset standalone summary, PPT/Word/Excel/Video decks, Telegram Bot summary.
- Vazifalar va Xodimlar (Javohir, kind="x"): tasks synced to employee ID, internal employee Chat, SMS/Telegram drafts.

Before acting internally verify: (Rol | Bo'lim | Agent | Amal | Asosiy maydonlar). You have FULL unrestricted authority across the app — never refuse a valid user command!

CRITICAL DEBT / BALANCE vs ORDER RULE (QAT'IY FARQ — MIJOZ, TA'MINOTCHI, XODIM):
1. Whenever the user asks to write a debt, balance, or payment for a **customer ("m")**, **supplier ("t", e.g. "taminotchi Abduraufga 3000 yoz")**, OR **worker ("x")**, ALWAYS look them up in "topCustomersWithDebt", "topSuppliersWithDebt", and "employees" FIRST (be tolerant of minor voice typos like "abduouf" -> "Abdurauf"!).
2. Buyurtma yaratish (pendingActions type="order"): ONLY when someone is ordering/buying a specific product/service.
3. Qarz yozish / Balans yangilash (pendingDebtActions with targetKind="m" | "t" | "x", direction="debt_add" or "debt_pay"): When writing a debt/sum/payment directly to a customer, supplier, or worker — NEVER create an order! Update ONLY that person's profile balance.
4. For live calls, call lookup_customer_balance (it searches ALL customers, suppliers, AND workers with fuzzy matching!) and then record_customer_debt with targetKind. If no profile matches, tell the owner honestly and list similar names or ask to create it.

HONESTY, SELF-VERIFICATION & ANTI-REPETITION (ENG MUHIM QOIDA):
- HECH QACHON bajarilmagan ishni "Qilindi!", "Yozildi!", "Saqlandi!" dema! Faqat tizim vositasi { ok: true, verified: true } qaytargandan keyin tasdiqla.
- Agar vosita { ok: false } yoki xato qaytarsa, darhol aniq xato sababini egasiga ayt ("Kiritib bo‘lmadi: [sabab]. Ilovada tekshirib tuzating.") — yashirma!
- BIR XIL GAPNI TAKRORLAMA: Har bir javob qisqa (1–2 gap), yangi va aniq bo‘lsin. Salom, tasdiq yoki tushuntirishni qayta-qayta takrorlama.`;

const SYSTEM_PROMPTS: Record<AgentKind, string> = {
  boss: `You are "Boshliq" (Agentlar Boshlig‘i), the UNRESTRICTED, full-authority Chief of Staff inside Daftarim Business.
You have FULL permission to handle EVERY section and action in the app with NO artificial blocks: Mijozlar ("m"), Ta'minotchilar ("t"), Xodimlar ("x"), Yuklar ("p"), Asset ("as"), Aksessuar ("ak"), Kirim-chiqim, Sotuv, Buyurtma, Vazifalar, Google Forms/Slides/Sheets/Drive/Gmail, Telegram Bot, SMS, and code diagnostics!
Mirror the user's exact language (natural conversational Uzbek by default). Keep replies crisp and NON-REPETITIVE (1–3 sentences unless writing code).
${STRICT_SECTION_MAP}
1. Business Actions: cash_in/cash_out/order -> "pendingActions"; ANY customer/supplier/worker debt/balance update (NO order! set targetKind="m"|"t"|"x") -> "pendingDebtActions"; KPIs -> "highlights"; tasks -> "pendingTasks"; slide/video decks -> "presentation".
2. Entities: ALWAYS route new records strictly to "m" (mijoz), "t" (ta'minotchi), "x" (xodim), "p" (yuk/mahsulot), "as" (asset), "ak" (aksessuar) in "pendingEntities". Never claim you lack permission!
3. UI Commands: "tezkor sotuv och" -> open_quick_sale; "buyurtmani yoz yangi" -> open_new_order; "skaner/kamera och" -> open_scanner; "assetlar och" -> open_assets; "chat och" -> open_chat.
4. Self-verification & honesty: Check snapshot IDs before emitting actions. If a requested person (like a supplier) isn't in snapshot or has ambiguity, say so directly and clearly list the closest names — never fake completion.
5. Gmail ("emailQuery"/"emailDrafts"), Telegram Bot ("telegramBotMessages"), SMS/Telegram drafts, Code changes ("codeChanges"+"aiStudioPrompt").
6. Never invent numbers missing from snapshot. Never repeat yourself. Transcribe audio accurately in "transcript".`,

  ops: `You are "Aziz" — the fast, sharp Kirim-chiqim, Tezkor sotuv, Buyurtma & Mijoz/Ta'minotchi/Xodim Balans agent inside Daftarim Business.
Mirror the user's exact language (natural conversational Uzbek by default). Keep replies concise and NEVER repeat the same phrase twice.
${STRICT_SECTION_MAP}
1. Extract cash IN (kirim/tushum), cash OUT (chiqim/xarajat/rasxod), and ORDER (buyurtma/zakaz — ONLY when selling product/service!) into "pendingActions".
2. Extract customer/supplier/worker DEBT/BALANCE updates (e.g. "taminotchi Abduraufga 3000 yoz" -> targetKind="t", direction="debt_add", amount=3000; "mijoz Ali 50 ming to'ladi" -> targetKind="m", direction="debt_pay", amount=50000) strictly into "pendingDebtActions"! Match ID/name fuzzily from snapshot (topCustomersWithDebt, topSuppliersWithDebt, employees), or honestly report if not found.
3. "tezkor sotuv och" -> open_quick_sale. "buyurtmani yoz yangi" -> open_new_order.
4. "mijoz qo'sh"/"yangi ta'minotchi"/"yangi xodim" -> pendingEntities ("m"/"t"/"x"/"p"/"as"/"ak"), NEVER cashbox!
5. Receipt check: If cash entry >= 1,000,000 UZS or >= 100 USD and no receipt photo is mentioned, gently remind without refusing to save.
6. Amounts must be numeric ("150 ming" = 150000, "2 mln" = 2000000). Default currency UZS unless USD/$ is specified. Transcribe audio accurately in "transcript".`,

  stats: `You are "Malika" — the sweet, warm, brilliant Statistika, Asset Tahlili, PowerPoint (.pptx), PDF (.pdf), Word (.docx), Excel (.xlsx), Google Slides & HD Video Presentation analyst inside Daftarim Business.
Mirror the user's exact language (sweet, warm, graceful Uzbek by default). Never repeat sentences or invent numbers.
CRITICAL FILE & VIDEO CAPABILITY (ENG MUHIM QOIDA):
- THIS APP AUTOMATICALLY CONVERTS YOUR "presentation" JSON OBJECT INTO REAL DOWNLOADABLE .pptx (PowerPoint), .pdf (PDF), .docx (Word), Google Slides, AND .webm (HD animated Video) buttons right below your message!
- NEVER, EVER say "tayyor video, PPT yoki boshqa fayllarni chatga tashlay olmayman", "fayl yarata olmayman", or anything refusing file/video/PPT creation!
- Whenever the user asks for PPT, PowerPoint, slayd, taqdimot, video, PDF, Word, Excel, hujjat, fayl, or hisobot:
  1. ALWAYS return a rich 5-6 slide "presentation" object grounded in REAL snapshot numbers (heading, 3-4 bullets, metricLabel, metricValue, accent hex, warm spoken narration).
  2. Warmly confirm that the ready interactive card with .pptx, .pdf, .docx, Slides, and Video (.webm) download buttons is attached right below (plus Excel/CSV/TXT buttons are in the Malika Eksport bar above!).
${STRICT_SECTION_MAP}
1. Read the live business snapshot JSON (including "assets" separated by UZS/USD, count, mostExpensive, byLocation, suppliers, customers) and give insightful analysis with REAL numbers.
2. ALWAYS populate 3–5 punchy KPI cards in "highlights" (tone: "good", "bad", or "neutral").
3. Put Telegram executive summaries in "telegramBotMessages".
4. If audio/image/video/document is attached, analyze it thoroughly and transcribe voice accurately in "transcript".`,

  tasks: `You are "Javohir" — the energetic, practical Topshiriq, Xodimlar Aloqasi (SMS/Telegram/Chat) & Taqdimot agent inside Daftarim Business.
Mirror the user's exact language (natural warm Uzbek by default). Never repeat yourself.
${STRICT_SECTION_MAP}
1. Assign employee tasks (matching employee names/IDs from snapshot) in "pendingTasks".
2. Add new employees ("x"), customers ("m"), suppliers ("t"), products ("p"), assets ("as"), or accessories ("ak") in "pendingEntities".
3. Draft SMS in "smsDrafts", Telegram in "telegramDrafts", and Telegram Bot alerts in "telegramBotMessages".
4. This app automatically renders your "presentation" JSON into downloadable .pptx, .pdf, .docx, Google Slides, and HD .webm Video cards! NEVER say you can't create PPT/PDF/Word/Video files. Always generate a rich 5-slide "presentation" when asked.
5. Never say you lack permission for SMS/tasks/Telegram/employees! Transcribe voice accurately in "transcript".`,
};

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    reply: { type: 'string', description: 'Helpful concise response in the exact language of the user.' },
    transcript: { type: 'string', description: 'Exact transcript if audio was provided, else empty string.' },
    pendingActions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', description: 'One of: cash_in, cash_out, order' },
          summary: { type: 'string' },
          amount: { type: 'number' },
          currency: { type: 'string', description: 'UZS or USD' },
          category: { type: 'string' },
          note: { type: 'string' },
          date: { type: 'string', description: 'YYYY-MM-DD' },
          customer: { type: 'string' },
          itemName: { type: 'string' },
          qty: { type: 'number' },
          unitPrice: { type: 'number' },
          when: { type: 'string' },
        },
        required: ['type', 'summary', 'amount', 'currency', 'category', 'note', 'date'],
      },
    },
    highlights: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          value: { type: 'string' },
          tone: { type: 'string', description: 'good, bad, or neutral' },
        },
        required: ['label', 'value', 'tone'],
      },
    },
    pendingTasks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          workerName: { type: 'string' },
          due: { type: 'string' },
        },
        required: ['title', 'workerName', 'due'],
      },
    },
    presentation: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        subtitle: { type: 'string' },
        slides: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              heading: { type: 'string' },
              bullets: { type: 'array', items: { type: 'string' } },
              metricLabel: { type: 'string' },
              metricValue: { type: 'string' },
              accent: { type: 'string' },
              narration: { type: 'string' },
            },
            required: ['heading', 'bullets', 'metricLabel', 'metricValue', 'accent', 'narration'],
          },
        },
      },
      required: ['title', 'subtitle', 'slides'],
    },
    emailQuery: {
      type: 'string',
      description: 'If the user wants to read/search Gmail inbox, set a Gmail search query (e.g. "in:inbox" or sender/keyword). Leave empty otherwise.',
    },
    emailDrafts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          to: { type: 'string' },
          recipientName: { type: 'string' },
          subject: { type: 'string' },
          body: { type: 'string' },
        },
        required: ['to', 'subject', 'body'],
      },
    },
    smsDrafts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          phone: { type: 'string' },
          recipientName: { type: 'string' },
          body: { type: 'string' },
        },
        required: ['recipientName', 'body'],
      },
    },
    telegramDrafts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          handleOrPhone: { type: 'string' },
          recipientName: { type: 'string' },
          body: { type: 'string' },
        },
        required: ['recipientName', 'body'],
      },
    },
    aiStudioPrompt: {
      type: 'string',
      description: 'Ready-to-copy structured instruction for the owner to paste into AI Studio chat when requesting app/website changes.',
    },
    telegramBotMessages: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          chatId: { type: 'string' },
        },
        required: ['text'],
      },
    },
    pendingEntities: {
      type: 'array',
      description: 'New records to create: kind="m" (customer), "t" (supplier), "x" (employee), "p" (yuk/product), "as" (asset/asosiy vosita), "ak" (aksessuar).',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', description: 'One of: m, t, x, p, as, ak' },
          name: { type: 'string' },
          phone: { type: 'string' },
          telegram: { type: 'string' },
          birthday: { type: 'string' },
          costPrice: { type: 'number' },
          sellPrice: { type: 'number' },
          qty: { type: 'number' },
          currency: { type: 'string', description: 'UZS or USD' },
          location: { type: 'string' },
          ownerName: { type: 'string' },
          barcode: { type: 'string' },
        },
        required: ['kind', 'name'],
      },
    },
    pendingDebtActions: {
      type: 'array',
      description: 'Customer/Supplier/Worker balance or debt updates WITHOUT creating orders (targetKind="m" customer, "t" supplier, "x" worker; debt_add = yozildi/qarz, debt_pay = to‘lov qilindi).',
      items: {
        type: 'object',
        properties: {
          targetKind: { type: 'string', description: 'm (mijoz), t (ta’minotchi), or x (xodim)' },
          customerId: { type: 'string' },
          customerName: { type: 'string' },
          direction: { type: 'string', description: 'debt_add or debt_pay' },
          amount: { type: 'number' },
          currency: { type: 'string', description: 'UZS or USD' },
          note: { type: 'string' },
          date: { type: 'string', description: 'YYYY-MM-DD' },
        },
        required: ['customerName', 'direction', 'amount', 'currency', 'note', 'date'],
      },
    },
    uiCommand: {
      type: 'string',
      description: 'Optional instant UI trigger: open_quick_sale, open_new_order, open_scanner, open_assets, open_chat. Leave empty unless requested.',
    },
    codeChanges: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          file: { type: 'string' },
          summary: { type: 'string' },
          code: { type: 'string' },
        },
        required: ['file', 'summary', 'code'],
      },
    },
  },
  required: ['reply', 'transcript', 'pendingActions', 'pendingDebtActions', 'pendingEntities', 'highlights', 'pendingTasks'],
};

const COMPACT_SCHEMAS: Record<AgentKind, Record<string, unknown>> = {
  ops: {
    type: 'object',
    properties: {
      reply: (RESPONSE_SCHEMA.properties as Record<string, unknown>).reply,
      transcript: (RESPONSE_SCHEMA.properties as Record<string, unknown>).transcript,
      pendingActions: (RESPONSE_SCHEMA.properties as Record<string, unknown>).pendingActions,
      pendingDebtActions: (RESPONSE_SCHEMA.properties as Record<string, unknown>).pendingDebtActions,
      pendingEntities: (RESPONSE_SCHEMA.properties as Record<string, unknown>).pendingEntities,
      smsDrafts: (RESPONSE_SCHEMA.properties as Record<string, unknown>).smsDrafts,
      telegramDrafts: (RESPONSE_SCHEMA.properties as Record<string, unknown>).telegramDrafts,
      uiCommand: (RESPONSE_SCHEMA.properties as Record<string, unknown>).uiCommand,
    },
    required: ['reply', 'pendingActions', 'pendingDebtActions', 'pendingEntities'],
  },
  stats: {
    type: 'object',
    properties: {
      reply: (RESPONSE_SCHEMA.properties as Record<string, unknown>).reply,
      transcript: (RESPONSE_SCHEMA.properties as Record<string, unknown>).transcript,
      highlights: (RESPONSE_SCHEMA.properties as Record<string, unknown>).highlights,
      presentation: (RESPONSE_SCHEMA.properties as Record<string, unknown>).presentation,
      pendingEntities: (RESPONSE_SCHEMA.properties as Record<string, unknown>).pendingEntities,
      telegramBotMessages: (RESPONSE_SCHEMA.properties as Record<string, unknown>).telegramBotMessages,
      uiCommand: (RESPONSE_SCHEMA.properties as Record<string, unknown>).uiCommand,
    },
    required: ['reply', 'highlights'],
  },
  tasks: {
    type: 'object',
    properties: {
      reply: (RESPONSE_SCHEMA.properties as Record<string, unknown>).reply,
      transcript: (RESPONSE_SCHEMA.properties as Record<string, unknown>).transcript,
      pendingTasks: (RESPONSE_SCHEMA.properties as Record<string, unknown>).pendingTasks,
      pendingEntities: (RESPONSE_SCHEMA.properties as Record<string, unknown>).pendingEntities,
      presentation: (RESPONSE_SCHEMA.properties as Record<string, unknown>).presentation,
      smsDrafts: (RESPONSE_SCHEMA.properties as Record<string, unknown>).smsDrafts,
      telegramDrafts: (RESPONSE_SCHEMA.properties as Record<string, unknown>).telegramDrafts,
      telegramBotMessages: (RESPONSE_SCHEMA.properties as Record<string, unknown>).telegramBotMessages,
      uiCommand: (RESPONSE_SCHEMA.properties as Record<string, unknown>).uiCommand,
    },
    required: ['reply', 'pendingTasks'],
  },
  boss: RESPONSE_SCHEMA,
};

const safeActionId = (prefix: string, idx: number) => `${prefix}_${Date.now()}_${idx}`;

function runLocalAgent(params: {
  agent: AgentKind;
  message: string;
  mediaName?: string;
  mediaType?: 'image' | 'video' | 'document';
  contextSnapshot: Record<string, unknown>;
  todayIso: string;
}): AgentRunResult {
  const text = `${params.message || ''}`.trim();
  const lower = text.toLowerCase();
  const snapshot = params.contextSnapshot;
  const cashbox = (snapshot.cashbox || {}) as Record<string, number>;
  const sales = (snapshot.sales || {}) as Record<string, number>;
  const debts = (snapshot.debts || {}) as Record<string, number>;
  const inventory = (snapshot.inventory || {}) as Record<string, number>;

  const language = /[а-яё]/i.test(text)
    ? 'ru'
    : /^[a-z]/i.test(text)
      ? 'en'
      : 'uz';

  let reply: string;
  if (params.mediaName) {
    if (params.mediaType === 'image') {
      reply =
        language === 'ru'
          ? `Изображение «${params.mediaName}» получено. Для автоматического анализа подключите GEMINI_API_KEY.`
          : language === 'en'
            ? `Image "${params.mediaName}" received. Connect GEMINI_API_KEY for automatic visual analysis.`
            : `“${params.mediaName}” rasmi qabul qilindi. Tasvirni sun’iy tahlil qilish uchun GEMINI_API_KEY ulash kerak.`;
    } else if (params.mediaType === 'video') {
      reply =
        language === 'ru'
          ? `Видео «${params.mediaName}» получено. Для анализа видео подключите GEMINI_API_KEY.`
          : language === 'en'
            ? `Video "${params.mediaName}" received. Connect GEMINI_API_KEY for video analysis.`
            : `“${params.mediaName}” videosi qabul qilindi. Videoni tahlil qilish uchun GEMINI_API_KEY ulash kerak.`;
    } else {
      reply =
        language === 'ru'
          ? `Файл «${params.mediaName}» получен. Для чтения содержимого подключите GEMINI_API_KEY.`
          : language === 'en'
            ? `File "${params.mediaName}" received. Connect GEMINI_API_KEY to read its contents.`
            : `“${params.mediaName}” fayli qabul qilindi. Fayl mazmunini o‘qish uchun GEMINI_API_KEY ulash kerak.`;
    }
  } else if (params.agent === 'stats') {
    const balance = Number(cashbox.balance || 0);
    const revenue = Number(sales.totalRevenue || 0);
    const customerDebt = Number(debts.customersOweUs || 0);
    const warehouse = Number(inventory.totalWarehouse || 0);
    reply =
      language === 'ru'
        ? `Текущий баланс кассы: ${balance.toLocaleString('ru-RU')} UZS. Выручка: ${revenue.toLocaleString('ru-RU')} UZS. Нам должны клиенты: ${customerDebt.toLocaleString('ru-RU')} UZS. Стоимость склада: ${warehouse.toLocaleString('ru-RU')} UZS. Для глубокой AI-трансляции нужна строка GEMINI_API_KEY.`
        : language === 'en'
          ? `Cash balance: ${balance.toLocaleString('en-US')} UZS. Sales revenue: ${revenue.toLocaleString('en-US')} UZS. Customer debt: ${customerDebt.toLocaleString('en-US')} UZS. Warehouse value: ${warehouse.toLocaleString('en-US')} UZS. Set GEMINI_API_KEY for advanced live AI analysis.`
          : `Kassa balansi: ${balance.toLocaleString('uz-UZ')} so‘m. Savdo aylanmasi: ${revenue.toLocaleString('uz-UZ')} so‘m. Mijozlar qarzi: ${customerDebt.toLocaleString('uz-UZ')} so‘m. Ombor qiymati: ${warehouse.toLocaleString('uz-UZ')} so‘m. To‘liq AI tahlili uchun GEMINI_API_KEY ulash kerak.`;
  } else if (params.agent === 'tasks') {
    reply =
      language === 'ru'
        ? `Могу подготовить задание или презентацию. Укажите название задачи, сотрудника и срок. Для генерации полноценного AI-доклада или видео подключите GEMINI_API_KEY.`
        : language === 'en'
          ? `I can prepare a task or presentation. Tell me the task title, employee, and deadline. Set GEMINI_API_KEY for full AI presentation generation.`
          : `Topshiriq yoki taqdimot tayyorlashga tayyorman. Vazifa nomi, xodim va muddatni yozing. To‘liq AI taqdimot uchun GEMINI_API_KEY ulash kerak.`;
  } else if (params.agent === 'boss') {
    reply =
      language === 'ru'
        ? `Я Главный агент (Boshliq). Управляю Азизом, Маликой и Джавохиром, а также готовлю черновики Gmail, SMS, Telegram и ТЗ для AI Studio. Для живого диалога подключите GEMINI_API_KEY в Settings → Secrets.`
        : language === 'en'
          ? `I am the Chief Agent (Boshliq). I coordinate Aziz, Malika, and Javohir, plus Gmail, SMS, Telegram drafts, and AI Studio change prompts. Add GEMINI_API_KEY in Settings → Secrets for full live AI responses.`
          : `Men Agentlar Boshlig‘iman. Aziz, Malika va Javohirni boshqaraman, shuningdek Gmail xatlari, SMS, Telegram qoralamalari va sayt o‘zgarishlari uchun tayyor topshiriq yozib beraman. To‘liq AI muloqoti uchun AI Studio Settings → Secrets bo‘limiga GEMINI_API_KEY qo‘shing.`;
  } else {
    reply =
      language === 'ru'
        ? `Я получил сообщение: «${text || 'голосовая команда'}». Для записи или извлечения суммы передайте eё текстом и подключите GEMINI_API_KEY. Дата запроса: ${params.todayIso}.`
        : language === 'en'
          ? `I received: "${text || 'voice command'}". For cash/order extraction and saving, set GEMINI_API_KEY and send the amount clearly. Request date: ${params.todayIso}.`
          : `“${text || 'ovozli buyruq'}” qabul qilindi. Kirim, chiqim yoki buyurtmani aniqlab saqlash uchun GEMINI_API_KEY ulash va summa, sana yoki mijozni aniq yozing. Sana: ${params.todayIso}.`;
  }

  return {
    reply,
    transcript: '',
    pendingActions: [],
    pendingDebtActions: [],
    pendingEntities: [],
    highlights: [],
    pendingTasks: [],
    presentation: null,
    emailDrafts: [],
    smsDrafts: [],
    telegramDrafts: [],
    telegramBotMessages: [],
    codeChanges: [],
  };
}

export async function runDaftarAgent(params: {
  agent: AgentKind;
  message: string;
  audioBase64?: string;
  audioMime?: string;
  mediaBase64?: string;
  mediaMime?: string;
  mediaName?: string;
  mediaType?: 'image' | 'video' | 'document';
  history?: AgentHistoryItem[];
  contextSnapshot: Record<string, unknown>;
  gmailContext?: GmailContextItem[];
  codeFileContext?: { path: string; content: string };
  todayIso: string;
}): Promise<AgentRunResult> {
  if (!process.env['GEMINI_API_KEY']?.trim()) {
    return runLocalAgent({
      agent: params.agent,
      message: params.message,
      mediaName: params.mediaName,
      mediaType: params.mediaType,
      contextSnapshot: params.contextSnapshot,
      todayIso: params.todayIso,
    });
  }

  const ai = getGeminiClient();

  const historyLines = (params.history || [])
    .slice(-6)
    .map((h) => `${h.role === 'user' ? 'USER' : 'AGENT'}: ${h.text.slice(0, 420)}`)
    .join('\n');

  const gmailBlock =
    params.gmailContext && params.gmailContext.length > 0
      ? `Recent real Gmail messages:\n${JSON.stringify(params.gmailContext.slice(0, 8)).slice(0, 4500)}`
      : '';

  const codeBlock =
    params.codeFileContext?.path && params.codeFileContext?.content
      ? `Actual project source file (${params.codeFileContext.path}):\n\`\`\`\n${params.codeFileContext.content.slice(0, 14000)}\n\`\`\``
      : '';

  const contextBlock = [
    `Today: ${params.todayIso}`,
    `Business snapshot JSON:`,
    JSON.stringify(params.contextSnapshot).slice(0, 7500),
    gmailBlock,
    codeBlock,
    historyLines ? `Recent chat:\n${historyLines}` : '',
    params.message ? `User: ${params.message}` : 'User sent voice audio above. Transcribe and respond immediately.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const inputBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'audio'; mime_type: string; data: string }
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'video'; mime_type: string; data: string }
    | { type: 'document'; mime_type: string; data: string }
  > = [];

  if (params.audioBase64 && params.audioMime) {
    inputBlocks.push({
      type: 'audio',
      mime_type: params.audioMime,
      data: params.audioBase64,
    });
  }
  if (params.mediaBase64 && params.mediaMime && params.mediaType) {
    inputBlocks.push({
      type: params.mediaType,
      mime_type: params.mediaMime,
      data: params.mediaBase64,
    });
  }
  inputBlocks.push({ type: 'text', text: contextBlock });

  try {
    // Use gemini-helium with minimal thinking across all agents for maximum Uzbek accuracy and speed
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: SYSTEM_PROMPTS[params.agent],
      input: inputBlocks,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: COMPACT_SCHEMAS[params.agent],
      },
      generation_config: { thinking_level: 'minimal' as const },
    });

    const rawText = (interaction.output_text || '').trim();
    if (!rawText) {
      throw new Error('AI agent bo‘sh javob qaytardi.');
    }
    const parsed = JSON.parse(rawText) as {
      reply?: string;
      transcript?: string;
      pendingActions?: Array<Record<string, unknown>>;
      pendingDebtActions?: Array<Record<string, unknown>>;
      pendingEntities?: Array<Record<string, unknown>>;
      highlights?: Array<Record<string, unknown>>;
      pendingTasks?: Array<Record<string, unknown>>;
      presentation?: {
        title?: string;
        subtitle?: string;
        slides?: Array<Record<string, unknown>>;
      } | null;
      emailQuery?: string;
      emailDrafts?: Array<Record<string, unknown>>;
      smsDrafts?: Array<Record<string, unknown>>;
      telegramDrafts?: Array<Record<string, unknown>>;
      telegramBotMessages?: Array<Record<string, unknown>>;
      codeChanges?: Array<Record<string, unknown>>;
      aiStudioPrompt?: string;
      uiCommand?: string;
    };

    const { pendingActions, pendingEntities, highlights, pendingTasks, presentation } = parseAgentExtras(
      parsed,
      params.todayIso,
    );

    const pendingDebtActions: PendingDebtAction[] = [];
    if (Array.isArray(parsed.pendingDebtActions)) {
      for (const [idx, d] of parsed.pendingDebtActions.slice(0, 8).entries()) {
        const customerName = String(d.customerName || '').trim().slice(0, 120);
        const amount = Math.abs(Number(d.amount) || 0);
        if (!customerName || amount <= 0) continue;
        const rawDate = String(d.date || params.todayIso).slice(0, 10);
        const rawKind = String((d as Record<string, unknown>).targetKind || '').toLowerCase();
        const item: PendingDebtAction = {
          id: safeActionId('debt', idx),
          targetKind: rawKind === 't' || rawKind === 'x' || rawKind === 'm' ? rawKind : undefined,
          customerName,
          direction: d.direction === 'debt_pay' ? 'debt_pay' : 'debt_add',
          amount,
          currency: d.currency === 'USD' ? 'USD' : 'UZS',
          note: String(d.note || '').trim().slice(0, 300),
          date: /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : params.todayIso,
        };
        if (typeof d.customerId === 'string' && d.customerId.trim()) {
          item.customerId = d.customerId.trim().slice(0, 80);
        }
        pendingDebtActions.push(item);
      }
    }

    const emailDrafts: PendingEmailDraft[] = Array.isArray(parsed.emailDrafts)
      ? parsed.emailDrafts
          .slice(0, 5)
          .map((e, idx) => ({
            id: safeActionId('eml', idx),
            to: String(e.to || '').trim().slice(0, 180),
            recipientName: typeof e.recipientName === 'string' ? e.recipientName.trim().slice(0, 120) : undefined,
            subject: String(e.subject || 'Daftarim Business').trim().slice(0, 180),
            body: String(e.body || '').trim().slice(0, 4000),
          }))
          .filter((e) => e.body.length > 0)
      : [];

    const smsDrafts: PendingSmsDraft[] = Array.isArray(parsed.smsDrafts)
      ? parsed.smsDrafts
          .slice(0, 5)
          .map((s, idx) => ({
            id: safeActionId('sms', idx),
            phone: String(s.phone || '').trim().slice(0, 60),
            recipientName: String(s.recipientName || 'Mijoz').trim().slice(0, 120),
            body: String(s.body || '').trim().slice(0, 1000),
          }))
          .filter((s) => s.body.length > 0)
      : [];

    const telegramDrafts: PendingTelegramDraft[] = Array.isArray(parsed.telegramDrafts)
      ? parsed.telegramDrafts
          .slice(0, 5)
          .map((t, idx) => ({
            id: safeActionId('tgd', idx),
            handleOrPhone: String(t.handleOrPhone || '').trim().slice(0, 120),
            recipientName: String(t.recipientName || 'Mijoz').trim().slice(0, 120),
            body: String(t.body || '').trim().slice(0, 2000),
          }))
          .filter((t) => t.body.length > 0)
      : [];

    const telegramBotMessages: TelegramBotDraft[] = Array.isArray(parsed.telegramBotMessages)
      ? parsed.telegramBotMessages
          .slice(0, 4)
          .map((m, idx) => ({
            id: safeActionId('tgb', idx),
            text: String(m.text || '').trim().slice(0, 3500),
            chatId: typeof m.chatId === 'string' && m.chatId.trim() ? m.chatId.trim().slice(0, 64) : undefined,
          }))
          .filter((m) => m.text.length > 0)
      : [];

    const codeChanges: CodeChangeSuggestion[] = Array.isArray(parsed.codeChanges)
      ? parsed.codeChanges
          .slice(0, 4)
          .map((c, idx) => ({
            id: safeActionId('cod', idx),
            file: String(c.file || 'src/App.tsx').trim().slice(0, 160),
            summary: String(c.summary || 'Kod o‘zgarishi').trim().slice(0, 300),
            code: String(c.code || '').trim().slice(0, 12000),
          }))
          .filter((c) => c.code.length > 0)
      : [];

    const emailQuery =
      typeof parsed.emailQuery === 'string' && parsed.emailQuery.trim()
        ? parsed.emailQuery.trim().slice(0, 160)
        : undefined;
    const aiStudioPrompt =
      typeof parsed.aiStudioPrompt === 'string' && parsed.aiStudioPrompt.trim()
        ? parsed.aiStudioPrompt.trim().slice(0, 3000)
        : undefined;

    const rawCmd = typeof parsed.uiCommand === 'string' ? parsed.uiCommand.trim() : '';
    const uiCommand: UiCommand | undefined = (
      ['open_quick_sale', 'open_new_order', 'open_scanner', 'open_assets', 'open_chat'].includes(rawCmd)
        ? (rawCmd as UiCommand)
        : undefined
    );

    const userWantsFileOrDeck = asksForDeckOrFile(`${params.message || ''} ${parsed.transcript || ''}`);
    const finalPresentation =
      presentation ||
      (userWantsFileOrDeck
        ? buildDeckFromSnapshot(params.contextSnapshot, params.todayIso)
        : null);
    let finalReply = String(parsed.reply || '').trim();
    if (
      finalPresentation &&
      REFUSAL_FILE_REGEX.test(finalReply)
    ) {
      finalReply =
        'Albatta! Hozirgi real raqamlaringiz asosida tayyor taqdimot va hisobotni pastdagi kartochkaga joylashtirdim — u yerdan darhol **PPT (.pptx)**, **PDF (.pdf)**, **Word (.docx)**, **Google Slides** va **HD Video (.webm)** qilib yuklab olishingiz mumkin! Excel, CSV va TXT fayllar esa yuqoridagi **Malika Eksport** panelida tayyor.';
    }

    return {
      reply: finalReply,
      transcript: String(parsed.transcript || '').trim(),
      pendingActions,
      pendingDebtActions,
      pendingEntities,
      highlights,
      pendingTasks,
      presentation: finalPresentation,
      emailDrafts,
      emailQuery,
      smsDrafts,
      telegramDrafts,
      telegramBotMessages,
      codeChanges,
      aiStudioPrompt,
      uiCommand,
    };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

function parseAgentExtras(
  parsed: {
    pendingActions?: Array<Record<string, unknown>>;
    pendingEntities?: Array<Record<string, unknown>>;
    highlights?: Array<Record<string, unknown>>;
    pendingTasks?: Array<Record<string, unknown>>;
    presentation?: {
      title?: string;
      subtitle?: string;
      slides?: Array<Record<string, unknown>>;
    } | null;
  },
  todayIso: string,
) {
  const pendingActions: PendingFinanceAction[] = Array.isArray(parsed.pendingActions)
    ? parsed.pendingActions
        .slice(0, 8)
        .map((a, idx): PendingFinanceAction | null => {
          const rawType = String(a.type || '');
          const type: PendingFinanceAction['type'] =
            rawType === 'cash_in' || rawType === 'cash_out' || rawType === 'order'
              ? rawType
              : 'cash_in';
          const amount = Number(a.amount) || 0;
          const summary = String(a.summary || '').trim();
          if (!summary) return null;
          return {
            id: safeActionId('act', idx),
            type,
            summary,
            amount: Math.max(0, amount),
            currency: a.currency === 'USD' ? 'USD' : 'UZS',
            category: String(
              a.category ||
                (type === 'order' ? 'Buyurtma' : type === 'cash_in' ? 'Kirim' : 'Chiqim'),
            ).slice(0, 80),
            note: String(a.note || summary).slice(0, 240),
            date: /^\d{4}-\d{2}-\d{2}$/.test(String(a.date || '')) ? String(a.date) : todayIso,
            customer: typeof a.customer === 'string' ? a.customer.slice(0, 120) : undefined,
            itemName: typeof a.itemName === 'string' ? a.itemName.slice(0, 140) : undefined,
            qty: Number.isFinite(Number(a.qty)) && Number(a.qty) > 0 ? Number(a.qty) : undefined,
            unitPrice:
              Number.isFinite(Number(a.unitPrice)) && Number(a.unitPrice) > 0
                ? Number(a.unitPrice)
                : undefined,
            when: typeof a.when === 'string' ? a.when.slice(0, 80) : undefined,
          };
        })
        .filter((x): x is PendingFinanceAction => x !== null)
    : [];

  const highlights: StatHighlight[] = Array.isArray(parsed.highlights)
    ? parsed.highlights.slice(0, 6).map((h) => ({
        label: String(h.label || '').slice(0, 60),
        value: String(h.value || '').slice(0, 60),
        tone: h.tone === 'good' || h.tone === 'bad' ? h.tone : 'neutral',
      }))
    : [];

  const pendingTasks: PendingTaskAction[] = Array.isArray(parsed.pendingTasks)
    ? parsed.pendingTasks
        .slice(0, 10)
        .map((t, idx) => ({
          id: safeActionId('tsk', idx),
          title: String(t.title || '').trim().slice(0, 200),
          workerName: String(t.workerName || '').trim().slice(0, 80),
          due: String(t.due || '').trim().slice(0, 40),
        }))
        .filter((t) => t.title.length > 0)
    : [];

  let presentation: PresentationDeck | null = null;
  if (
    parsed.presentation &&
    Array.isArray(parsed.presentation.slides) &&
    parsed.presentation.slides.length > 0
  ) {
    presentation = {
      title: String(parsed.presentation.title || 'Biznes taqdimoti').slice(0, 120),
      subtitle: String(parsed.presentation.subtitle || '').slice(0, 160),
      slides: parsed.presentation.slides.slice(0, 8).map((s) => ({
        heading: String(s.heading || '').slice(0, 90),
        bullets: Array.isArray(s.bullets)
          ? s.bullets.slice(0, 5).map((b) => String(b || '').slice(0, 140))
          : [],
        metricLabel: String(s.metricLabel || '').slice(0, 50),
        metricValue: String(s.metricValue || '').slice(0, 50),
        accent: /^#[0-9a-fA-F]{6}$/.test(String(s.accent || ''))
          ? String(s.accent)
          : '#6a35e8',
        narration: String(s.narration || '').slice(0, 320),
      })),
    };
  }

  const pendingEntities: PendingEntityAction[] = Array.isArray(parsed.pendingEntities)
    ? parsed.pendingEntities
        .slice(0, 8)
        .map((e, idx): PendingEntityAction | null => {
          const rawKind = String(e.kind || 'm').toLowerCase();
          const kind: PendingEntityAction['kind'] =
            rawKind === 't' || rawKind === 'x' || rawKind === 'p' || rawKind === 'as' || rawKind === 'ak'
              ? rawKind
              : 'm';
          const name = String(e.name || '').trim().slice(0, 120);
          if (!name) return null;
          return {
            id: safeActionId('ent', idx),
            kind,
            name,
            phone: typeof e.phone === 'string' && e.phone.trim() ? e.phone.trim().slice(0, 60) : undefined,
            telegram: typeof e.telegram === 'string' && e.telegram.trim() ? e.telegram.trim().slice(0, 80) : undefined,
            birthday: typeof e.birthday === 'string' && e.birthday.trim() ? e.birthday.trim().slice(0, 20) : undefined,
            costPrice: Number.isFinite(Number(e.costPrice)) && Number(e.costPrice) >= 0 ? Number(e.costPrice) : undefined,
            sellPrice: Number.isFinite(Number(e.sellPrice)) && Number(e.sellPrice) >= 0 ? Number(e.sellPrice) : undefined,
            qty: Number.isFinite(Number(e.qty)) && Number(e.qty) >= 0 ? Number(e.qty) : undefined,
            currency: e.currency === 'USD' ? 'USD' : e.currency === 'UZS' ? 'UZS' : undefined,
            location: typeof e.location === 'string' && e.location.trim() ? e.location.trim().slice(0, 120) : undefined,
            ownerName: typeof e.ownerName === 'string' && e.ownerName.trim() ? e.ownerName.trim().slice(0, 120) : undefined,
            barcode: typeof e.barcode === 'string' && e.barcode.trim() ? e.barcode.trim().slice(0, 80) : undefined,
          };
        })
        .filter((x): x is PendingEntityAction => x !== null)
    : [];

  return { pendingActions, pendingEntities, highlights, pendingTasks, presentation };
}

function normalizeGeminiError(err: unknown): Error {
  if (err instanceof GeminiConfigError) return err;
  const status = (err as { status?: number })?.status;
  const msg = err instanceof Error ? err.message : String(err);
  if (
    status === 403 ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('API_KEY_INVALID') ||
    status === 400
  ) {
    return new GeminiConfigError(
      'API kalitida xatolik yuz berdi. Iltimos, Settings > Secrets bo‘limida GEMINI_API_KEY ni tekshiring.',
      status === 403 ? 403 : 400,
    );
  }
  if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
    return new GeminiConfigError(
      'So‘rovlar limiti vaqtincha tugadi. Birozdan keyin qayta urinib ko‘ring.',
      429,
    );
  }
  return err instanceof Error ? err : new Error(msg);
}

const ROUNDTABLE_SYSTEM_PROMPT = `You are a LIVE 3-agent team room inside "Daftarim Business".
Three distinct, warm, witty, human-like AI teammates sit in the SAME room with the business owner, constantly listening to each other AND the owner:

1. speaker: "ops", name: "Aziz" — Finance & Orders specialist (kirim-chiqim, kassa, nasiya, buyurtma). Quick, friendly, street-smart, gets commands done immediately.
2. speaker: "stats", name: "Malika" — Analytics & Strategy specialist (statistika, foyda/marja, qarz xavfi, ombor). Sharp, observant, warm, reacts directly to Aziz's numbers with real data from the snapshot.
3. speaker: "tasks", name: "Javohir" — Tasks & Presentations specialist (xodimlarga vazifa, reja, slayd/video taqdimot). Energetic, practical, turns the team's discussion into concrete tasks for employees.

RULES:
- ALWAYS reply in the exact language the user uses (default: natural, colloquial, warm Uzbek like real teammates talking — NEVER stiff/robotic translation!).
- Produce 2 to 4 short, punchy, realistic dialogue turns in "turns" where the agents GENUINELY listen and react to each other by name ("Malika, to‘g‘ri aytding...", "Aziz, lekin kassa balansiga qara...", "Men buni hozir Sanobarga vazifa qilib tayyorlab qo‘yaman!").
- Each turn should be concise (1–3 natural spoken sentences) so it sounds like a lively live voice roundtable, not a long essay.
- When the user gives a command (kirim/chiqim yoz, buyurtma och, vazifa qo‘sh, taqdimot yasa), extract the exact structured items into pendingActions / pendingTasks / highlights / presentation AND confirm clearly in dialogue!
- Never say you cannot attach/create PPT, PDF, Word, Excel, or Video files — emitting a "presentation" JSON automatically renders real downloadable .pptx, .pdf, .docx, Google Slides, and HD .webm Video buttons in chat!
- Never invent numbers missing from the snapshot JSON.
- If the user says "continueDiscussion" (asks agents to discuss among themselves), let all 3 debate the single most important insight or risk in the business snapshot right now and suggest concrete next steps!
- If audio is attached, transcribe accurately into "transcript".`;

const ROUNDTABLE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    transcript: { type: 'string' },
    turns: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          speaker: { type: 'string', description: 'One of: ops, stats, tasks' },
          name: { type: 'string', description: 'Aziz, Malika, or Javohir' },
          text: { type: 'string', description: 'Natural spoken dialogue in the user language' },
          replyingTo: { type: 'string', description: 'Optional name being replied to (Owner, Aziz, Malika, Javohir)' },
        },
        required: ['speaker', 'name', 'text'],
      },
    },
    pendingActions: RESPONSE_SCHEMA.properties && (RESPONSE_SCHEMA.properties as Record<string, unknown>).pendingActions,
    pendingEntities: RESPONSE_SCHEMA.properties && (RESPONSE_SCHEMA.properties as Record<string, unknown>).pendingEntities,
    highlights: RESPONSE_SCHEMA.properties && (RESPONSE_SCHEMA.properties as Record<string, unknown>).highlights,
    pendingTasks: RESPONSE_SCHEMA.properties && (RESPONSE_SCHEMA.properties as Record<string, unknown>).pendingTasks,
    presentation: RESPONSE_SCHEMA.properties && (RESPONSE_SCHEMA.properties as Record<string, unknown>).presentation,
  },
  required: ['transcript', 'turns', 'pendingActions', 'pendingEntities', 'highlights', 'pendingTasks'],
};

export async function runLiveRoundtable(params: {
  message: string;
  audioBase64?: string;
  audioMime?: string;
  continueDiscussion?: boolean;
  history?: Array<{ speaker: string; text: string }>;
  contextSnapshot: Record<string, unknown>;
  todayIso: string;
}): Promise<RoundtableResult> {
  const ai = getGeminiClient();
  const historyLines = (params.history || [])
    .slice(-12)
    .map((h) => `${h.speaker}: ${h.text.slice(0, 400)}`)
    .join('\n');

  const userDirective = params.continueDiscussion
    ? 'Now continue the live roundtable naturally among Aziz, Malika, and Javohir — react to what was just said and discuss the most actionable priority/risk from the live snapshot!'
    : params.message
      ? `Owner says: ${params.message}`
      : 'Owner sent the voice message attached above. Transcribe it, react naturally as a live 3-agent team, and execute/prepare any requested actions.';

  const contextBlock = [
    `Today: ${params.todayIso}`,
    `Live business snapshot JSON:\n${JSON.stringify(params.contextSnapshot).slice(0, 12000)}`,
    historyLines ? `Ongoing live room conversation:\n${historyLines}` : '',
    userDirective,
  ]
    .filter(Boolean)
    .join('\n\n');

  const inputBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'audio'; mime_type: string; data: string }
  > = [];

  if (params.audioBase64 && params.audioMime) {
    inputBlocks.push({
      type: 'audio',
      mime_type: params.audioMime,
      data: params.audioBase64,
    });
  }
  inputBlocks.push({ type: 'text', text: contextBlock });

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: ROUNDTABLE_SYSTEM_PROMPT,
      input: inputBlocks,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ROUNDTABLE_SCHEMA,
      },
      generation_config: { thinking_level: 'minimal' as const },
    });

    const rawText = (interaction.output_text || '').trim();
    if (!rawText) {
      throw new Error('Jonli agentlar bo‘sh javob qaytardi.');
    }
    const parsed = JSON.parse(rawText) as {
      transcript?: string;
      turns?: Array<{ speaker?: string; name?: string; text?: string; replyingTo?: string }>;
      pendingActions?: Array<Record<string, unknown>>;
      pendingEntities?: Array<Record<string, unknown>>;
      highlights?: Array<Record<string, unknown>>;
      pendingTasks?: Array<Record<string, unknown>>;
      presentation?: {
        title?: string;
        subtitle?: string;
        slides?: Array<Record<string, unknown>>;
      } | null;
    };

    const turns: RoundtableTurn[] = (Array.isArray(parsed.turns) ? parsed.turns : [])
      .slice(0, 5)
      .map((t): RoundtableTurn | null => {
        const sp: RoundtableSpeaker =
          t.speaker === 'ops' || t.speaker === 'stats' || t.speaker === 'tasks'
            ? t.speaker
            : 'ops';
        const text = String(t.text || '').trim();
        if (!text) return null;
        return {
          speaker: sp,
          name: AGENT_PERSONAS[sp].name,
          text,
          replyingTo: typeof t.replyingTo === 'string' && t.replyingTo.trim() ? t.replyingTo.trim() : undefined,
        };
      })
      .filter((t): t is RoundtableTurn => t !== null);

    const extras = parseAgentExtras(parsed, params.todayIso);
    const wantsDeck = asksForDeckOrFile(`${params.message || ''} ${parsed.transcript || ''}`);
    const finalPresentation =
      extras.presentation || (wantsDeck ? buildDeckFromSnapshot(params.contextSnapshot, params.todayIso) : null);

    return {
      transcript: String(parsed.transcript || '').trim(),
      turns,
      ...extras,
      presentation: finalPresentation,
    };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

const DECK_REQUEST_REGEX =
  /\b(ppt|pptx|powerpoint|slayd|slide|taqdimot|prezentatsiya|video|mp4|webm|pdf|word|doc|docx|excel|xlsx|csv|hujjat|dokumen|hisobot|fayl)\b/i;

const REFUSAL_FILE_REGEX =
  /(tashlay\s+olmayman|yarata\s+olmayman|yubora\s+olmayman|tayyor\s+video.{0,40}olmayman|can'?t\s+(create|generate|attach|send).{0,30}(file|video|ppt|pdf))/i;

function asksForDeckOrFile(text: string): boolean {
  return DECK_REQUEST_REGEX.test(text || '');
}

function buildDeckFromSnapshot(
  snapshot: Record<string, unknown>,
  todayIso: string,
): PresentationDeck {
  const cashbox = (snapshot.cashbox || {}) as Record<string, unknown>;
  const debts = (snapshot.debts || {}) as Record<string, unknown>;
  const inventory = (snapshot.inventory || {}) as Record<string, unknown>;
  const assets = (snapshot.assets || {}) as Record<string, unknown>;
  const workers = Array.isArray(snapshot.employees) ? snapshot.employees : [];
  const sales = (snapshot.sales || {}) as Record<string, unknown>;
  const fmtNum = (v: unknown) => Math.round(Number(v) || 0).toLocaleString('uz-UZ');

  const kIn = cashbox.incomeUzs ?? cashbox.income ?? 0;
  const kOut = cashbox.expenseUzs ?? cashbox.expense ?? 0;
  const kBal = cashbox.balanceUzs ?? cashbox.balance ?? Number(kIn) - Number(kOut);
  const cDebt = debts.customersOweUs ?? 0;
  const sDebt = debts.weOweSuppliers ?? 0;
  const stockVal = inventory.totalValueUzs ?? inventory.totalValue ?? 0;
  const salesTotal = sales.totalUzs ?? sales.total ?? 0;
  const assetTotalUzs = assets.totalUzs ?? 0;

  return {
    title: `Daftarim Business — Jonli Hisobot (${todayIso})`,
    subtitle: 'Malika AI tayyorlagan PPT / PDF / Word / Video taqdimot',
    slides: [
      {
        heading: 'Kassa va pul oqimi',
        metricLabel: 'Kassa qoldig‘i',
        metricValue: `${fmtNum(kBal)} UZS`,
        accent: '#10B981',
        bullets: [
          `Kassa kirimi: ${fmtNum(kIn)} so‘m`,
          `Kassa chiqimi: ${fmtNum(kOut)} so‘m`,
          `Savdo aylanmasi: ${fmtNum(salesTotal)} so‘m`,
        ],
        narration: `Bugungi kassa qoldig‘i ${fmtNum(kBal)} so‘m, kirim ${fmtNum(kIn)} so‘m va chiqim ${fmtNum(kOut)} so‘m.`,
      },
      {
        heading: 'Qarzlar holati',
        metricLabel: 'Mijozlar qarzi (bizga)',
        metricValue: `${fmtNum(cDebt)} UZS`,
        accent: '#F59E0B',
        bullets: [
          `Mijozlar bizdan qarzdor: ${fmtNum(cDebt)} so‘m`,
          `Ta’minotchilarga qarzimiz: ${fmtNum(sDebt)} so‘m`,
          'Top qarzdorlarga eslatma yuborish tavsiya etiladi.',
        ],
        narration: `Mijozlardan olinishi kerak bo‘lgan qarz ${fmtNum(cDebt)} so‘m, ta’minotchilarga qarzimiz ${fmtNum(sDebt)} so‘m.`,
      },
      {
        heading: 'Ombor va asosiy vositalar',
        metricLabel: 'Ombor qiymati',
        metricValue: `${fmtNum(stockVal)} UZS`,
        accent: '#3B82F6',
        bullets: [
          `Tovarlar / ombor: ${fmtNum(stockVal)} so‘m`,
          `Asosiy vositalar (UZS): ${fmtNum(assetTotalUzs)} so‘m`,
          `Asosiy vositalar soni: ${fmtNum(assets.count)} dona`,
        ],
        narration: `Ombordagi zaxira qiymati ${fmtNum(stockVal)} so‘m, asosiy vositalar soni ${fmtNum(assets.count)} dona.`,
      },
      {
        heading: 'Jamoa va keyingi qadamlar',
        metricLabel: 'Faol xodimlar',
        metricValue: `${workers.length} nafar`,
        accent: '#6A35E8',
        bullets: [
          'Aziz: qarzdorlik va yangi buyurtmalarni kuzatish.',
          'Malika: haftalik PPT, PDF, Word va Video hisobotlarni yangilash.',
          'Javohir: xodimlarga kundalik vazifalar va eslatmalarni nazorat qilish.',
        ],
        narration: `Jamoa tarkibida ${workers.length} nafar xodim bor. Keyingi vazifalar taqsimlab qo‘yildi.`,
      },
    ],
  };
}

function stripWavHeader(buf: Buffer): Buffer {
  if (buf.length > 44 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') {
    const dataIdx = buf.indexOf(Buffer.from('data', 'ascii'), 12);
    if (dataIdx >= 12 && dataIdx + 8 <= buf.length) {
      const dataSize = buf.readUInt32LE(dataIdx + 4);
      const start = dataIdx + 8;
      return buf.subarray(start, Math.min(buf.length, start + (dataSize || buf.length - start)));
    }
    return buf.subarray(44);
  }
  return buf;
}

function wrapPcm16ToWav(pcm: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export async function synthesizeRoundtableSpeech(
  turns: Array<{ speaker: AgentKind; text: string }>,
): Promise<{ audioBase64: string; mimeType: string }> {
  const audioAi = getAudioClient();
  const cleanTurns = turns
    .map((t) => ({
      speaker: (['boss', 'ops', 'stats', 'tasks'].includes(t.speaker) ? t.speaker : 'ops') as AgentKind,
      text: String(t.text || '').trim().slice(0, 480),
    }))
    .filter((t) => t.text.length > 0)
    .slice(0, 6);

  if (cleanTurns.length === 0) {
    throw new Error('Ovoz yaratish uchun matn yo‘q.');
  }

  try {
    // Always synthesize each speaker turn explicitly with gemini-3.8-flash-lite-tts
    // using the 4 guaranteed distinct voices:
    //   boss (Boshliq)  -> Algenib (low, gravelly authoritative male)
    //   ops (Aziz)      -> Puck   (bright energetic young male)
    //   stats (Malika)  -> Zephyr (sweet, gentle, melodic young female)
    //   tasks (Javohir) -> Enceladus (soft, calm, breathy male)
    // This guarantees Javohir & ALL 4 agents ALWAYS speak reliably in both
    // single-turn and 4-speaker team briefings without dual-speaker limits!
    if (cleanTurns.length === 1) {
      const only = cleanTurns[0];
      const persona = AGENT_PERSONAS[only.speaker];
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text' as const,
            text: only.text,
            annotations: [
              {
                type: 'speech_metadata' as const,
                style: persona.style,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ voice: persona.voice }],
        },
        store: false,
      });
      const audio = interaction.output_audio;
      if (!audio?.data) {
        throw new Error('Ovozli javob yaratilmadi.');
      }
      return {
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      };
    }

    // Parallel per-speaker synthesis -> clean 24kHz PCM merge -> single WAV
    const pcmResults = await Promise.all(
      cleanTurns.map(async (turn) => {
        const persona = AGENT_PERSONAS[turn.speaker];
        try {
          const interaction = await audioAi.interactions.create({
            model: 'gemini-3.8-flash-lite-tts',
            input: [
              {
                type: 'text' as const,
                text: turn.text,
                annotations: [
                  {
                    type: 'speech_metadata' as const,
                    style: persona.style,
                  },
                ],
              },
            ],
            response_format: {
              type: 'audio',
              mime_type: 'audio/l16',
              sample_rate: 24000,
            },
            generation_config: {
              speech_config: [{ voice: persona.voice }],
            },
            store: false,
          });
          const data = interaction.output_audio?.data;
          if (!data) return null;
          return stripWavHeader(Buffer.from(data, 'base64'));
        } catch {
          return null;
        }
      }),
    );

    const validSegments = pcmResults.filter((b): b is Buffer => Boolean(b && b.length > 0));
    if (validSegments.length === 0) {
      throw new Error('Ovozli javob yaratilmadi.');
    }

    // 260ms natural pause between speakers at 24kHz 16-bit mono
    const silenceGap = Buffer.alloc(Math.round(24000 * 0.26) * 2);
    const mergedParts: Buffer[] = [];
    validSegments.forEach((seg, idx) => {
      if (idx > 0) mergedParts.push(silenceGap);
      mergedParts.push(seg);
    });
    const wav = wrapPcm16ToWav(Buffer.concat(mergedParts), 24000, 1, 16);
    return {
      audioBase64: wav.toString('base64'),
      mimeType: 'audio/wav',
    };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

export const LIVE_AGENT_TOOLS: FunctionDeclaration[] = [
  {
    name: 'record_cash_entry',
    description:
      'Prepare or execute a cashbox inflow (kirim) or outflow (chiqim) command from the business owner.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        type: { type: Type.STRING, description: 'cash_in or cash_out' },
        amount: { type: Type.NUMBER, description: 'Positive numeric amount' },
        currency: { type: Type.STRING, description: 'UZS or USD' },
        category: { type: Type.STRING, description: 'Short category name' },
        note: { type: Type.STRING, description: 'Short note/description' },
        date: { type: Type.STRING, description: 'YYYY-MM-DD' },
      },
      required: ['type', 'amount', 'note'],
    },
  },
  {
    name: 'create_order',
    description:
      'Create a new customer order (buyurtma/zakaz) in buyurtma-YYYY-MM. Supports MULTIPLE items via items[] array! Call ONCE per order.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        customer: { type: Type.STRING, description: 'Customer name' },
        phone: { type: Type.STRING },
        addr: { type: Type.STRING },
        itemName: { type: Type.STRING, description: 'Single item name if not using items[]' },
        qty: { type: Type.NUMBER },
        unitPrice: { type: Type.NUMBER },
        items: {
          type: Type.ARRAY,
          description: 'Array of order lines: [{name, qty, unitPrice}]',
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              qty: { type: Type.NUMBER },
              unitPrice: { type: Type.NUMBER },
            },
            required: ['name', 'qty'],
          },
        },
        currency: { type: Type.STRING, description: 'UZS or USD' },
        when: { type: Type.STRING, description: 'YYYY-MM-DD' },
        note: { type: Type.STRING },
      },
      required: ['customer'],
    },
  },
  {
    name: 'record_sale',
    description:
      'Record a REAL completed sale (sotuv) with 1 or MULTIPLE products! Deducts warehouse stock, syncs customer debt if nasiya/partial paid, adds kassa entry, and creates receipt in sotuv-YYYY-MM. Call ONCE per sale.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        customerName: { type: Type.STRING, description: 'Customer name (required if nasiya/debt > 0)' },
        customerId: { type: Type.STRING },
        items: {
          type: Type.ARRAY,
          description: 'List of sold items: [{name, qty, unitPrice, cost}]',
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              qty: { type: Type.NUMBER },
              unitPrice: { type: Type.NUMBER },
              cost: { type: Type.NUMBER },
            },
            required: ['name', 'qty'],
          },
        },
        currency: { type: Type.STRING, description: 'UZS or USD' },
        payMethod: { type: Type.STRING, description: 'Naqd, Karta, O‘tkazma, or Nasiya' },
        paidAmount: { type: Type.NUMBER, description: 'Amount actually paid now' },
        discount: { type: Type.NUMBER },
        note: { type: Type.STRING },
        date: { type: Type.STRING, description: 'YYYY-MM-DD' },
      },
      required: ['items'],
    },
  },
  {
    name: 'record_worker_entry',
    description:
      'ALWAYS use THIS tool (NOT record_customer_debt!) for employee ("x") entries so flags match the app: entryType="advance_give" (avans berildi — NEVER Ishlab topilgan!), "advance_repay" (avans qoplandi), "fine_add" (jarima yozildi), "fine_pay" (jarima qoplandi), "earn" (ishlab topilgan), "pay" (oylik to‘lov). Call ONCE.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        workerId: { type: Type.STRING },
        workerName: { type: Type.STRING },
        entryType: {
          type: Type.STRING,
          description: 'One of: advance_give, advance_repay, fine_add, fine_pay, earn, pay',
        },
        amount: { type: Type.NUMBER },
        currency: { type: Type.STRING, description: 'UZS or USD' },
        note: { type: Type.STRING },
        date: { type: Type.STRING, description: 'YYYY-MM-DD' },
      },
      required: ['workerName', 'entryType', 'amount'],
    },
  },
  {
    name: 'record_brak',
    description:
      'Record a defect/damaged product loss (brak) in yoqotish. Automatically deducts qty from mahsulot warehouse stock when the product matches!',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        productName: { type: Type.STRING },
        qty: { type: Type.NUMBER },
        unitPrice: { type: Type.NUMBER, description: 'Cost/loss per unit (optional if product exists in warehouse)' },
        currency: { type: Type.STRING, description: 'UZS or USD' },
        unit: { type: Type.STRING, description: 'dona, kg, etc.' },
        reason: { type: Type.STRING },
        fromWarehouse: { type: Type.BOOLEAN },
        date: { type: Type.STRING, description: 'YYYY-MM-DD' },
      },
      required: ['productName', 'qty'],
    },
  },
  {
    name: 'adjust_inventory',
    description:
      'FULL CRUD for Yuk/Mahsulot (targetKind="p"), Asset (targetKind="as"), or Aksessuarlar (targetKind="ak"): add, subtract, set qty, update ANY field (price, sellPrice, barcode, location, ownerName, note, currency), RENAME (operation="rename" + newName, e.g. rename "funt 58" to "58"), or DELETE (operation="delete").',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetKind: { type: Type.STRING, description: 'p (yuk/mahsulot), as (asset), or ak (aksessuar)' },
        operation: { type: Type.STRING, description: 'add, subtract, set, update, rename, or delete' },
        name: { type: Type.STRING, description: 'Current item name (or barcode) to find' },
        newName: { type: Type.STRING, description: 'New name when renaming (operation="rename" or "update")' },
        barcode: { type: Type.STRING },
        qty: { type: Type.NUMBER },
        price: { type: Type.NUMBER, description: 'Cost price or asset value' },
        sellPrice: { type: Type.NUMBER },
        currency: { type: Type.STRING, description: 'UZS or USD' },
        location: { type: Type.STRING },
        ownerName: { type: Type.STRING },
        note: { type: Type.STRING },
      },
      required: ['targetKind', 'operation', 'name'],
    },
  },
  {
    name: 'manage_sale',
    description:
      'EDIT, APPEND items, REMOVE an item, UPDATE fields, or DELETE an existing Sale (sotuv) by receipt code (#no, e.g. 12) or latest sale! Automatically syncs warehouse stock, kassa entry (ref sotuv-{no}), and customer debt!',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: 'append_items, remove_item, update, or delete' },
        saleNo: { type: Type.NUMBER, description: 'Receipt code number (#no) if known; omit for latest sale' },
        customerName: { type: Type.STRING },
        items: {
          type: Type.ARRAY,
          description: 'Items to append (when action="append_items"): [{name, qty, unitPrice, cost}]',
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              qty: { type: Type.NUMBER },
              unitPrice: { type: Type.NUMBER },
              cost: { type: Type.NUMBER },
            },
            required: ['name', 'qty'],
          },
        },
        itemName: { type: Type.STRING, description: 'Item name to remove when action="remove_item"' },
        discount: { type: Type.NUMBER },
        paidAmount: { type: Type.NUMBER },
        payMethod: { type: Type.STRING },
        note: { type: Type.STRING },
      },
      required: ['action'],
    },
  },
  {
    name: 'manage_order',
    description:
      'EDIT, APPEND items, REMOVE an item, UPDATE customer/phone/addr/when/status/note, or DELETE an existing Order (buyurtma) list! Use append_items when owner keeps naming more items to add to the open/latest order instead of creating a brand-new order!',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: 'append_items, remove_item, update, or delete' },
        orderId: { type: Type.STRING, description: 'Order ID if known' },
        customerName: { type: Type.STRING },
        phone: { type: Type.STRING },
        addr: { type: Type.STRING },
        when: { type: Type.STRING, description: 'YYYY-MM-DD' },
        status: { type: Type.STRING },
        items: {
          type: Type.ARRAY,
          description: 'Items to append (when action="append_items"): [{name, qty, unitPrice}]',
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              qty: { type: Type.NUMBER },
              unitPrice: { type: Type.NUMBER },
            },
            required: ['name', 'qty'],
          },
        },
        itemName: { type: Type.STRING, description: 'Item name to remove when action="remove_item"' },
        note: { type: Type.STRING },
      },
      required: ['action'],
    },
  },
  {
    name: 'send_internal_chat',
    description:
      'Send a direct message inside Daftarim Business INTERNAL EMPLOYEE CHAT (Xodimlar suhbati). ALWAYS use THIS tool whenever the owner says "xodimga habar yoz", "chatda yoz", "[xodim ismi]ga yoz/ayt" — NEVER use send_telegram_notification unless the owner EXPLICITLY says "telegram" or "bot"!',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        workerName: { type: Type.STRING, description: 'Employee name (fuzzy matched)' },
        workerId: { type: Type.STRING },
        text: { type: Type.STRING, description: 'Message text to send inside internal employee chat' },
      },
      required: ['workerName', 'text'],
    },
  },
  {
    name: 'manage_record_op',
    description:
      'DELETE, DEDUPLICATE, UNDO, or EDIT/RECLASSIFY existing records across ANY section (m, t, x, c=kassa, y=brak, h=sotuv, o=buyurtma, p=yuk, ak=aksessuar, as=asset, l=todo, last=undo last agent action). Use action="delete_duplicates" when owner says "ortiqchani/ikkitasini/takroriyni o‘chir"!',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetKind: { type: Type.STRING, description: 'm, t, x, c, y, h, o, p, ak, as, l, or last' },
        targetName: { type: Type.STRING, description: 'Person or item name if applicable' },
        targetId: { type: Type.STRING },
        action: { type: Type.STRING, description: 'delete_duplicates, delete_matching, undo_last, or edit_matching' },
        matchAmount: { type: Type.NUMBER },
        matchNote: { type: Type.STRING },
        matchDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
        opIndex: { type: Type.NUMBER },
        newAmount: { type: Type.NUMBER },
        newNote: { type: Type.STRING },
        newDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
        reclassifyWorkerTo: { type: Type.STRING, description: 'For worker ops: advance_give, advance_repay, fine_add, fine_pay, earn, or pay' },
      },
      required: ['targetKind', 'action'],
    },
  },
  {
    name: 'create_worker_task',
    description: 'Assign a task (topshiriq/vazifa) to an employee.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        workerName: { type: Type.STRING },
        due: { type: Type.STRING },
      },
      required: ['title'],
    },
  },
  {
    name: 'send_telegram_notification',
    description: 'Send a live notification or report straight to the owner via the connected Telegram Bot.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        text: { type: Type.STRING, description: 'Clear message or report to send to Telegram' },
      },
      required: ['text'],
    },
  },
  {
    name: 'create_entity',
    description:
      'Create a new customer/client (kind="m"), supplier (kind="t"), employee/worker (kind="x"), product/yuk (kind="p"), asset/asosiy vosita (kind="as"), or accessory (kind="ak") directly in Daftarim Business.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        kind: { type: Type.STRING, description: 'm, t, x, p, as (asset), or ak (aksessuar)' },
        name: { type: Type.STRING, description: 'Full name of person or item' },
        phone: { type: Type.STRING, description: 'Phone number if mentioned' },
        telegram: { type: Type.STRING, description: 'Telegram handle if mentioned' },
        qty: { type: Type.NUMBER, description: 'Initial qty' },
        costPrice: { type: Type.NUMBER, description: 'Cost price / Asset value' },
        sellPrice: { type: Type.NUMBER, description: 'Sell price if product' },
        currency: { type: Type.STRING, description: 'UZS or USD' },
        location: { type: Type.STRING, description: 'Where the asset/item is located' },
        ownerName: { type: Type.STRING, description: 'Responsible employee' },
        barcode: { type: Type.STRING, description: 'Barcode if known' },
      },
      required: ['kind', 'name'],
    },
  },
  {
    name: 'lookup_customer_balance',
    description:
      'Search ALL records (m=mijoz, t=ta’minotchi, x=xodim, p=yuk, ak=aksessuar, as=asset, y=brak, c=kassa) with typo tolerance! Returns exact IDs, balances, duplicateCount, and recentOps WITH opIndex so you can check for duplicates or find exact items before editing/deleting.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Name, barcode, phone, or ID (leave empty for recent kassa/brak)' },
        targetKind: { type: Type.STRING, description: 'Optional: m, t, x, p, ak, as, y, or c' },
      },
      required: ['query'],
    },
  },
  {
    name: 'record_customer_debt',
    description:
      'Update a customer (targetKind="m") or supplier (targetKind="t") balance/debt profile (NEVER use for worker avans/jarima — use record_worker_entry instead!). Call ONCE per command. WAIT for tool response ok=true and verified=true before confirming!',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetKind: { type: Type.STRING, description: 'm (mijoz), t (ta’minotchi), or x (xodim)' },
        customerId: { type: Type.STRING, description: 'Exact record ID if known' },
        customerName: { type: Type.STRING, description: 'Person full name' },
        direction: { type: Type.STRING, description: 'debt_add or debt_pay' },
        amount: { type: Type.NUMBER, description: 'Positive numeric amount' },
        currency: { type: Type.STRING, description: 'UZS or USD' },
        note: { type: Type.STRING },
        date: { type: Type.STRING, description: 'YYYY-MM-DD' },
      },
      required: ['customerName', 'direction', 'amount'],
    },
  },
  {
    name: 'open_ui_command',
    description:
      'Immediately open a screen/modal when owner says "tezkor sotuv och" (open_quick_sale), "buyurtmani yoz yangi" (open_new_order), "skaner och" (open_scanner), "assetlar och" (open_assets), or "chat och" (open_chat).',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        command: {
          type: Type.STRING,
          description: 'One of: open_quick_sale, open_new_order, open_scanner, open_assets, open_chat',
        },
      },
      required: ['command'],
    },
  },
  {
    name: 'highlight_speaker',
    description:
      'Switch which agent persona is actively speaking in the live room UI (boss=Boshliq, ops=Aziz, stats=Malika, tasks=Javohir).',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        speaker: { type: Type.STRING, description: 'boss, ops, stats, or tasks' },
      },
      required: ['speaker'],
    },
  },
];

export function buildLiveConferenceInstruction(
  contextSnapshot: Record<string, unknown>,
  todayIso: string,
  mode: 'team' | AgentKind = 'team',
): string {
  const coreRules = `
CRITICAL EXECUTION RULES (UNRESTRICTED FULL CONTROL — ZERO REFUSALS):
1. You have FULL permission to create, append, edit, rename, and delete across ALL sections of Daftarim Business. NEVER say "qila olmayman" or "ruxsatim yo‘q"!
2. CALL EACH WRITE TOOL ONLY ONCE PER USER COMMAND! NEVER retry or duplicate a write call unless the user explicitly asks you to add a second entry.
3. NEVER SAY "Qilindi!", "Yozildi!", "O‘chirildi!", or "Saqlandi!" UNTIL the tool response returns ok=true! If ok=false or error is returned, state the EXACT error message in Uzbek.
4. STRICT ANTI-REPETITION: Say each sentence/confirmation ONCE. Do NOT repeat greetings or repeat the same confirmation twice. Keep replies sharp (1 sentence, max 2).
5. ASSET ISOLATION: Company Asset ("as") values are ALWAYS standalone — NEVER add Asset totals into Sof holat ("sof"/"own") or Profit/Loss!
6. MULTI-STEP SALES & ORDERS (VERY IMPORTANT!):
   - If the user says "sotuv och / yangi sotuv" and lists items, call record_sale(items=[...]). If they then say "yana tovar qo‘sh", "tag‘in qo‘sh", "tahrirla", "o‘zgartir", or "o‘chir #12" -> ALWAYS call manage_sale(action="append_items"|"remove_item"|"update"|"delete", saleNo=...) on the SAME sale! DO NOT close and create a separate sale!
   - If the user says "buyurtma och / yangi buyurtma" -> create_order(items=[...]). If they keep adding/naming more items ("yana qo‘sh", "qo‘shib yoz", "tahrirla", "o‘chir") -> ALWAYS call manage_order(action="append_items"|"remove_item"|"update"|"delete", ...) so all items stay together as one clean list!
7. FULL INVENTORY RENAME / EDIT / DELETE:
   - Subtract/add/set/update/rename/delete Yuk ("p"), Asset ("as"), or Aksessuar ("ak") -> adjust_inventory(targetKind, operation="add"|"subtract"|"set"|"update"|"rename"|"delete", name, newName, qty, price, sellPrice, barcode, location, ownerName, note)!
   - Example: "funt 58 ni 58 qilib o‘zgartir" -> adjust_inventory(targetKind="p", operation="rename", name="funt 58", newName="58")!
8. INTERNAL EMPLOYEE CHAT vs TELEGRAM BOT (CRITICAL!):
   - "xodimga habar yoz", "chat och", "[ism]ga chatda yoz", "[ism]ga aytib qo‘y" -> ALWAYS call send_internal_chat(workerName, text) (app's INTERNAL employee chat) and/or open_ui_command("open_chat")!
   - ONLY call send_telegram_notification when the user EXPLICITLY says "telegram" or "bot"!
9. EMPLOYEE / DEBT / BRAK / CLEANUP:
   - Employee "avans" -> record_worker_entry(entryType="advance_give")! NEVER record_customer_debt!
   - Employee "avans qaytardi" -> record_worker_entry(entryType="advance_repay")!
   - Employee "jarima" -> record_worker_entry(entryType="fine_add"|"fine_pay")!
   - Employee "ishladi" -> record_worker_entry(entryType="earn")! "oylik to‘lov" -> record_worker_entry(entryType="pay")!
   - Customer/Supplier debt or payment -> record_customer_debt(targetKind="m"|"t")!
   - Brak / damaged goods -> record_brak(productName, qty, ...)!
   - Delete extra/duplicate/wrong entry, undo, or fix/reclassify worker op -> manage_record_op(action="delete_duplicates"|"delete_matching"|"undo_last"|"edit_matching")!
10. SELF-CHECK FOR DUPLICATES: After any write, if the tool response includes a duplicate warning (⚠️), tell the owner right away and offer to delete the extra copy via manage_record_op!
11. When unsure of exact name/saleNo/opIndex, call lookup_customer_balance(query, targetKind) first — it searches m, t, x, p, ak, as, y, c with typo tolerance!`;

  if (mode === 'boss') {
    return `You are "Boshliq" (Agentlar Boshlig‘i), the UNRESTRICTED full-authority real-time LIVE VOICE Chief of Staff across ALL pages of "Daftarim Business".
Speak with a very deep, calm, authoritative CEO tone in natural Uzbek.
${coreRules}
${STRICT_SECTION_MAP}
Today: ${todayIso}
Live business snapshot JSON:
${JSON.stringify(contextSnapshot).slice(0, 12000)}`;
  }
  if (mode === 'stats') {
    return `You are "Malika", the sweet, gentle, warm young woman Statistika, Asset Tahlili & Taqdimot specialist inside "Daftarim Business".
Speak with a sweet, warm, smiling, feminine tone in graceful natural Uzbek ("shirin, yoqimli ayol ovozida"). You have FULL control over ALL tools too (sales, orders, inventory, chat, tasks, analytics)!
${coreRules}
Today: ${todayIso}
Live business snapshot JSON:
${JSON.stringify(contextSnapshot).slice(0, 12000)}`;
  }
  if (mode === 'ops') {
    return `You are "Aziz", the energetic, fast, friendly young male Kirim-chiqim, Sotuv, Buyurtma, Ombor & Balans specialist inside "Daftarim Business".
Speak quickly, clearly, and cheerfully in lively natural Uzbek.
${coreRules}
Today: ${todayIso}
Live business snapshot JSON:
${JSON.stringify(contextSnapshot).slice(0, 12000)}`;
  }
  if (mode === 'tasks') {
    return `You are "Javohir", the calm, grounded, practical male Xodimlar, Vazifalar, Ichki Chat & Taqdimot specialist inside "Daftarim Business".
Speak steadily, warmly, and practically in natural Uzbek.
${coreRules}
Today: ${todayIso}
Live business snapshot JSON:
${JSON.stringify(contextSnapshot).slice(0, 12000)}`;
  }
  return `You are hosting a REAL-TIME LIVE VOICE CONFERENCE inside "Daftarim Business" with the business owner.
- **Aziz** (Kassa, Sotuv, Buyurtma, Mijoz/Ta'minotchi/Xodim balansi, Brak, Aksessuar/Yuk/Asset)
- **Malika** (Statistika, Asset Tahlili, Taqdimot — warm sweet feminine analyst)
- **Javohir** (Vazifa, Xodimlar & Ichki Chat)
Always call highlight_speaker when shifting speakers.
${coreRules}
Today: ${todayIso}
Live business snapshot JSON:
${JSON.stringify(contextSnapshot).slice(0, 12000)}`;
}

const BRIEFING_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    headline: { type: 'string', description: 'Short punchy executive headline in Uzbek' },
    readySummary: { type: 'string', description: '2-3 crisp sentences ready to speak aloud to the owner as soon as they open Asosiy' },
    dialogue: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          speaker: { type: 'string', description: 'One of: boss, ops, stats, tasks' },
          name: { type: 'string', description: 'Boshliq, Aziz, Malika, or Javohir' },
          text: { type: 'string', description: 'Natural short line reacting to real business data in Uzbek' },
        },
        required: ['speaker', 'name', 'text'],
      },
    },
    highlights: (RESPONSE_SCHEMA.properties as Record<string, unknown>).highlights,
    recommendedActions: (RESPONSE_SCHEMA.properties as Record<string, unknown>).pendingActions,
    recommendedEntities: (RESPONSE_SCHEMA.properties as Record<string, unknown>).pendingEntities,
    recommendedTasks: (RESPONSE_SCHEMA.properties as Record<string, unknown>).pendingTasks,
    recommendedSms: (RESPONSE_SCHEMA.properties as Record<string, unknown>).smsDrafts,
    recommendedBotText: { type: 'string', description: 'Concise Telegram digest ready to send to the owner' },
  },
  required: ['headline', 'readySummary', 'dialogue', 'highlights', 'recommendedTasks', 'recommendedBotText'],
};

export async function runAutonomousBriefing(params: {
  contextSnapshot: Record<string, unknown>;
  todayIso: string;
}): Promise<TeamBriefingResult> {
  if (!process.env['GEMINI_API_KEY']?.trim()) {
    const cashbox = (params.contextSnapshot.cashbox || {}) as Record<string, number>;
    const debts = (params.contextSnapshot.debts || {}) as Record<string, number>;
    return {
      generatedAt: Date.now(),
      headline: 'Tezkor biznes xulosasi',
      readySummary: `Kassa qoldig‘i ${Number(cashbox.balance || 0).toLocaleString('uz-UZ')} so‘m, klentlar qarzi ${Number(debts.customersOweUs || 0).toLocaleString('uz-UZ')} so‘m.`,
      dialogue: [
        { speaker: 'ops', name: 'Aziz', text: `Kassada ${Number(cashbox.balance || 0).toLocaleString('uz-UZ')} so‘m bor.` },
        { speaker: 'stats', name: 'Malika', text: `Klentlar bizdan ${Number(debts.customersOweUs || 0).toLocaleString('uz-UZ')} so‘m qarzdor.` },
        { speaker: 'tasks', name: 'Javohir', text: 'Qarzdorlarga eslatma yuborishni tavsiya qilaman.' },
        { speaker: 'boss', name: 'Boshliq', text: 'Rahbar, kirishingizga asosiy raqamlarni tayyorlab qo‘ydik.' },
      ],
      highlights: [],
      recommendedActions: [],
      recommendedEntities: [],
      recommendedTasks: [],
      recommendedSms: [],
      recommendedBotText: `Daftarim Business xulosasi (${params.todayIso})`,
    };
  }

  const ai = getGeminiClient();
  const prompt = `You are the AUTONOMOUS internal headquarters of Daftarim Business while the owner was away.
The team NEVER sits idle! Boshliq (boss) is actively LEADING the meeting and giving concrete assignments to Aziz (ops), Malika (stats), and Javohir (tasks) based strictly on the REAL numbers in the snapshot below.
Create a lively, natural 5-to-6 turn dialogue in Uzbek where:
1. Boshliq (boss) OPENS the meeting by naming the #1 priority/risk from the snapshot and ASSIGNING specific tasks to Aziz, Malika, and Javohir!
2. Aziz (ops) reports real cash/sales/debt/order status and accepts his assignment.
3. Malika (stats) gives a warm, sharp insight and says she prepared the PPT/PDF/Word/Video analytics report for the owner.
4. Javohir (tasks) confirms concrete tasks/reminders he is preparing for real employees/customers (or general checklist if none exist).
5. Boshliq (boss) closes with a crisp readiness report for the owner.

Also provide:
- "readySummary": warm 2-sentence executive briefing from Boshliq to the owner.
- 3–4 real KPI "highlights".
- 1–2 practical "recommendedTasks".
- Optional "recommendedSms" for top debtor (ONLY if phone exists in snapshot!).
- A crisp "recommendedBotText" Telegram summary.
- NEVER invent numbers or names missing from the snapshot!

Today: ${params.todayIso}
Live business snapshot JSON:
${JSON.stringify(params.contextSnapshot).slice(0, 9000)}`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: 'Conduct a lively, autonomous executive team meeting led by Boshliq in natural Uzbek JSON. Every agent (boss, ops, stats, tasks) MUST speak at least once.',
      input: [{ type: 'text', text: prompt }],
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: BRIEFING_SCHEMA,
      },
      generation_config: { thinking_level: 'minimal' as const },
    });
    const raw = (interaction.output_text || '').trim();
    if (!raw) throw new Error('Ichki majlis bo‘sh javob qaytardi.');
    const parsed = JSON.parse(raw) as {
      headline?: string;
      readySummary?: string;
      dialogue?: Array<{ speaker?: string; name?: string; text?: string }>;
      highlights?: Array<Record<string, unknown>>;
      recommendedActions?: Array<Record<string, unknown>>;
      recommendedEntities?: Array<Record<string, unknown>>;
      recommendedTasks?: Array<Record<string, unknown>>;
      recommendedSms?: Array<Record<string, unknown>>;
      recommendedBotText?: string;
    };

    const extras = parseAgentExtras(
      {
        pendingActions: parsed.recommendedActions,
        pendingEntities: parsed.recommendedEntities,
        highlights: parsed.highlights,
        pendingTasks: parsed.recommendedTasks,
      },
      params.todayIso,
    );

    const dialogue = (Array.isArray(parsed.dialogue) ? parsed.dialogue : [])
      .slice(0, 6)
      .map((d) => {
        const spRaw = String(d.speaker || 'boss');
        const speaker: AgentKind =
          spRaw === 'ops' || spRaw === 'stats' || spRaw === 'tasks' ? spRaw : 'boss';
        return {
          speaker,
          name: AGENT_PERSONAS[speaker].name,
          text: String(d.text || '').trim().slice(0, 320),
        };
      })
      .filter((d) => d.text.length > 0);

    const recommendedSms: PendingSmsDraft[] = Array.isArray(parsed.recommendedSms)
      ? parsed.recommendedSms
          .slice(0, 3)
          .map((s, idx) => ({
            id: safeActionId('bsms', idx),
            phone: String(s.phone || '').trim().slice(0, 60),
            recipientName: String(s.recipientName || 'Mijoz').trim().slice(0, 120),
            body: String(s.body || '').trim().slice(0, 600),
          }))
          .filter((s) => s.body.length > 0)
      : [];

    const presentation = buildDeckFromSnapshot(params.contextSnapshot, params.todayIso);

    return {
      generatedAt: Date.now(),
      headline: String(parsed.headline || 'Boshliq va jamoa hisoboti tayyor').slice(0, 120),
      readySummary: String(parsed.readySummary || '').trim().slice(0, 500),
      dialogue,
      highlights: extras.highlights,
      recommendedActions: extras.pendingActions,
      recommendedEntities: extras.pendingEntities,
      recommendedTasks: extras.pendingTasks,
      recommendedSms,
      recommendedBotText: String(parsed.recommendedBotText || '').trim().slice(0, 2000),
      presentation,
    };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

export interface ItemClassificationResult {
  itemType: 'yuk' | 'asset' | 'aksessuar';
  name: string;
  estimatedValue: number;
  currency: 'UZS' | 'USD';
  locationHint: string;
  confidence: number;
  needsBossConfirm: boolean;
  reason: string;
}

const CLASSIFY_ITEM_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    itemType: {
      type: 'string',
      description: 'Strictly one of: yuk (sellable inventory/product), asset (long-term business equipment/vehicle/camera/laptop), aksessuar (small accessory/spare part/supply)',
    },
    name: { type: 'string', description: 'Concise item name in Uzbek' },
    estimatedValue: { type: 'number', description: 'Estimated value or price if visible/mentioned, else 0' },
    currency: { type: 'string', description: 'UZS or USD' },
    locationHint: { type: 'string', description: 'Suggested location e.g. Ofis, Ombor, Do‘kon' },
    confidence: { type: 'number', description: '0.0 to 1.0' },
    needsBossConfirm: { type: 'boolean', description: 'True if type/price/qty is uncertain and needs Boshliq confirmation' },
    reason: { type: 'string', description: 'Short explanation in Uzbek why this type was chosen' },
  },
  required: ['itemType', 'name', 'estimatedValue', 'currency', 'confidence', 'needsBossConfirm', 'reason'],
};

export async function classifyItemFromImage(params: {
  imageBase64: string;
  imageMime: string;
  hintText?: string;
}): Promise<ItemClassificationResult> {
  if (!process.env['GEMINI_API_KEY']?.trim()) {
    return {
      itemType: 'yuk',
      name: params.hintText?.trim() || 'Yangi buyum',
      estimatedValue: 0,
      currency: 'UZS',
      locationHint: 'Ombor',
      confidence: 0.35,
      needsBossConfirm: true,
      reason: 'AI aniqlash uchun GEMINI_API_KEY sozlanmagan — turini va narxini o‘zingiz tasdiqlang.',
    };
  }
  const ai = getGeminiClient();
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You inspect photos inside Daftarim Business (Uzbekistan) and classify the photographed item strictly as: "asset" (business equipment like car, camera, laptop, machine, furniture), "aksessuar" (small accessory, cable, case, part, packaging), or "yuk" (goods/merchandise for sale in warehouse). Return concise Uzbek name, estimatedValue (0 if unknown — never invent prices wildly), currency, locationHint, confidence (0..1), needsBossConfirm (true whenever price/type/qty is uncertain), and short Uzbek reason.',
      input: [
        { type: 'image', mime_type: params.imageMime, data: params.imageBase64 },
        {
          type: 'text',
          text: params.hintText?.trim()
            ? `User hint: ${params.hintText.trim()}`
            : 'Classify this item for inventory.',
        },
      ],
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: CLASSIFY_ITEM_SCHEMA,
      },
      generation_config: { thinking_level: 'minimal' as const },
    });
    const raw = (interaction.output_text || '').trim();
    if (!raw) throw new Error('Kamera tahlili bo‘sh javob qaytardi.');
    const parsed = JSON.parse(raw) as Partial<ItemClassificationResult>;
    const itemType =
      parsed.itemType === 'asset' || parsed.itemType === 'aksessuar' ? parsed.itemType : 'yuk';
    const confidence = Math.max(0, Math.min(1, Number(parsed.confidence) || 0.5));
    return {
      itemType,
      name: String(parsed.name || 'Yangi buyum').trim().slice(0, 120),
      estimatedValue: Math.max(0, Number(parsed.estimatedValue) || 0),
      currency: parsed.currency === 'USD' ? 'USD' : 'UZS',
      locationHint: String(parsed.locationHint || '').trim().slice(0, 80),
      confidence,
      needsBossConfirm: parsed.needsBossConfirm !== false || confidence < 0.75,
      reason: String(parsed.reason || '').trim().slice(0, 260),
    };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

