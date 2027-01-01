import PptxGenJS from 'pptxgenjs';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import * as XLSX from 'xlsx';
import type { PresentationDeck, StatHighlight } from './chatClient';
import {
  akTotal,
  allSales,
  bal,
  cu,
  fmt,
  getPeopleByKind,
  getProds,
  holat,
  kassaAll,
  ordersList,
  r2,
  workerAdvDue,
  workerDueFines,
} from './daftarEngine';
import type { DaftarRecord } from './types';

function safeFileSlug(name: string, fallback: string): string {
  const slug = (name || fallback)
    .trim()
    .replace(/[^a-zA-Z0-9\u0400-\u04FF_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return slug || fallback;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function hexNoHash(hex: string, fallback = '6A35E8'): string {
  const cleaned = (hex || '').replace('#', '').trim();
  return /^[0-9a-fA-F]{6}$/.test(cleaned) ? cleaned.toUpperCase() : fallback;
}

export async function exportPowerPointReport(
  deck: PresentationDeck,
  workspaceName: string,
): Promise<void> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = workspaceName || 'Daftarim Business';
  pptx.subject = deck.subtitle || deck.title || 'Biznes taqdimoti';
  pptx.title = deck.title || 'Daftarim Business Taqdimoti';

  // Cover slide
  const cover = pptx.addSlide();
  cover.background = { color: '0F1024' };
  cover.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.33,
    h: 0.16,
    fill: { color: '6A35E8' },
  });
  cover.addText((workspaceName || 'Daftarim Business').toUpperCase(), {
    x: 0.85,
    y: 1.5,
    w: 11,
    h: 0.45,
    fontSize: 15,
    bold: true,
    color: 'A78BFA',
  });
  cover.addText(deck.title || 'Biznes Tahlili', {
    x: 0.85,
    y: 2.15,
    w: 11.2,
    h: 1.7,
    fontSize: 40,
    bold: true,
    color: 'FFFFFF',
    valign: 'top',
  });
  cover.addText(deck.subtitle || `Tayyorlangan sana: ${new Date().toISOString().slice(0, 10)}`, {
    x: 0.85,
    y: 4.0,
    w: 10.5,
    h: 0.9,
    fontSize: 20,
    color: 'CBD5E1',
  });
  cover.addText('Malika AI — Tahlil va Strategiya', {
    x: 0.85,
    y: 6.6,
    w: 8,
    h: 0.4,
    fontSize: 13,
    color: '64748B',
  });

  // Content slides
  deck.slides.forEach((sl, idx) => {
    const accent = hexNoHash(sl.accent, '10B981');
    const slide = pptx.addSlide();
    slide.background = { color: '11132A' };

    // Top accent bar
    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 13.33,
      h: 0.12,
      fill: { color: accent },
    });

    // Header meta
    slide.addText(workspaceName || 'Daftarim Business', {
      x: 0.75,
      y: 0.38,
      w: 8,
      h: 0.35,
      fontSize: 12,
      bold: true,
      color: '94A3B8',
    });
    slide.addText(`${idx + 1} / ${deck.slides.length}`, {
      x: 11.2,
      y: 0.38,
      w: 1.4,
      h: 0.35,
      fontSize: 12,
      bold: true,
      color: accent,
      align: 'right',
    });

    // Heading
    slide.addText(sl.heading || deck.title, {
      x: 0.75,
      y: 0.95,
      w: 7.8,
      h: 1.15,
      fontSize: 30,
      bold: true,
      color: 'FFFFFF',
      valign: 'top',
    });

    slide.addShape(pptx.ShapeType.rect, {
      x: 0.75,
      y: 2.15,
      w: 1.4,
      h: 0.08,
      fill: { color: accent },
    });

    // Bullets
    const bulletItems = (sl.bullets || []).slice(0, 5).map((b) => ({
      text: b,
      options: {
        bullet: { code: '2022', color: accent },
        color: 'E2E8F0',
        fontSize: 17,
        breakLine: true,
        paraSpaceAfter: 12,
      },
    }));
    if (bulletItems.length > 0) {
      slide.addText(bulletItems, {
        x: 0.75,
        y: 2.55,
        w: 7.6,
        h: 3.7,
        valign: 'top',
      });
    }

    // Metric card on right
    if (sl.metricValue || sl.metricLabel) {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 8.85,
        y: 1.9,
        w: 3.7,
        h: 2.7,
        rectRadius: 0.18,
        fill: { color: '1E2144' },
        line: { color: accent, width: 2 },
      });
      slide.addText((sl.metricLabel || "Asosiy ko'rsatkich").slice(0, 40), {
        x: 9.15,
        y: 2.35,
        w: 3.1,
        h: 0.65,
        fontSize: 14,
        color: 'CBD5E1',
        bold: true,
      });
      slide.addText(sl.metricValue || '—', {
        x: 9.15,
        y: 3.1,
        w: 3.1,
        h: 1.15,
        fontSize: 28,
        bold: true,
        color: 'FFFFFF',
        valign: 'top',
      });
    }

    // Narration footer + speaker notes
    if (sl.narration) {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.75,
        y: 6.18,
        w: 11.8,
        h: 0.78,
        rectRadius: 0.12,
        fill: { color: '0A0B1A' },
      });
      slide.addText(sl.narration, {
        x: 0.98,
        y: 6.26,
        w: 11.35,
        h: 0.62,
        fontSize: 12.5,
        italic: true,
        color: 'CBD5E1',
        valign: 'middle',
      });
      slide.addNotes(sl.narration);
    }
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `${safeFileSlug(deck.title, 'malika_taqdimot')}_${dateStamp}.pptx`;
  await pptx.writeFile({ fileName });
}

export async function exportWordReport(params: {
  title: string;
  summary: string;
  highlights?: StatHighlight[];
  records: DaftarRecord[];
  workspaceName: string;
}): Promise<void> {
  const { title, summary, highlights = [], records, workspaceName } = params;
  const h = holat(records);
  const kOps = kassaAll(records).filter((o) => !o.x && cu(o) === 'UZS');
  const kIn = r2(kOps.filter((o) => Number(o.a ?? 0) > 0).reduce((s, o) => s + Number(o.a ?? 0), 0));
  const kOut = r2(kOps.filter((o) => Number(o.a ?? 0) < 0).reduce((s, o) => s + Math.abs(Number(o.a ?? 0)), 0));
  const prods = getProds(records);
  const stockVal = Math.round(prods.reduce((s, o) => s + o.q * (o.c || 0), 0));
  const akVal = akTotal(records);
  const sales = allSales(records);
  const salesTotal = r2(sales.reduce((s, sl) => s + Number(sl.total || 0), 0));
  const clients = getPeopleByKind(records, 'm')
    .map((p) => ({ name: p.n || 'Mijoz', debt: bal(p, 'UZS'), phone: p.ph || '' }))
    .sort((a, b) => Math.abs(b.debt) - Math.abs(a.debt))
    .slice(0, 15);
  const workers = getPeopleByKind(records, 'x')
    .map((w) => ({
      name: w.n || 'Xodim',
      salary: bal(w, 'UZS'),
      adv: workerAdvDue(w),
      fine: workerDueFines(w),
    }))
    .slice(0, 20);

  const cellBorder = {
    top: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
    bottom: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
    left: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
    right: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
  };

  const makeHeaderCell = (text: string) =>
    new TableCell({
      borders: cellBorder,
      shading: { type: ShadingType.SOLID, color: '1E1B4B' },
      children: [
        new Paragraph({
          children: [new TextRun({ text, bold: true, color: 'FFFFFF', size: 20 })],
        }),
      ],
    });

  const makeDataCell = (text: string, right = false) =>
    new TableCell({
      borders: cellBorder,
      children: [
        new Paragraph({
          alignment: right ? AlignmentType.RIGHT : AlignmentType.LEFT,
          children: [new TextRun({ text, size: 20, color: '0F172A' })],
        }),
      ],
    });

  const kpiRows: Array<[string, string]> = [
    ['Kassa kirim (UZS)', `${fmt(kIn)} so‘m`],
    ['Kassa chiqim (UZS)', `${fmt(kOut)} so‘m`],
    ['Kassa qoldig‘i', `${fmt(r2(kIn - kOut))} so‘m`],
    ['Savdo aylanmasi', `${fmt(salesTotal)} so‘m (${sales.length} ta chek)`],
    ['Klentlar qarzi (bizga)', `${fmt(h.mj)} so‘m`],
    ['Ta’minotchilarga qarzimiz', `${fmt(h.tm)} so‘m`],
    ['Ombor (yuklar + aksessuar)', `${fmt(stockVal + akVal)} so‘m`],
    ['Xodimlar oyligi qarzi', `${fmt(h.xd)} so‘m`],
    ['Sof aktiv (own)', `${fmt(h.own)} so‘m`],
  ];

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      children: [new TextRun({ text: title || `${workspaceName} — Biznes Tahlil Hisoboti`, bold: true, color: '312E81' })],
    }),
    new Paragraph({
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: `${workspaceName}  •  Sana: ${new Date().toISOString().slice(0, 10)}  •  Malika AI`,
          color: '64748B',
          size: 20,
        }),
      ],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      children: [new TextRun({ text: '1. Xulosa va tahlil', bold: true })],
    }),
    ...summary
      .split(/\n+/)
      .filter((ln) => ln.trim().length > 0)
      .map(
        (ln) =>
          new Paragraph({
            spacing: { after: 120 },
            children: [new TextRun({ text: ln.trim(), size: 22 })],
          }),
      ),
  ];

  if (highlights.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200 },
        children: [new TextRun({ text: '2. Asosiy ko‘rsatkichlar (AI)', bold: true })],
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({ children: [makeHeaderCell('Ko‘rsatkich'), makeHeaderCell('Qiymat')] }),
          ...highlights.map(
            (hl) =>
              new TableRow({
                children: [makeDataCell(hl.label), makeDataCell(hl.value, true)],
              }),
          ),
        ],
      }),
    );
  }

  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 240 },
      children: [new TextRun({ text: '3. Jonli moliyaviy jadval', bold: true })],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({ children: [makeHeaderCell('Bo‘lim'), makeHeaderCell('Summa')] }),
        ...kpiRows.map(
          ([label, value]) =>
            new TableRow({ children: [makeDataCell(label), makeDataCell(value, true)] }),
        ),
      ],
    }),
  );

  if (clients.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240 },
        children: [new TextRun({ text: '4. Top klentlar (qarz bo‘yicha)', bold: true })],
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              makeHeaderCell('Klent'),
              makeHeaderCell('Telefon'),
              makeHeaderCell('Balans (UZS)'),
            ],
          }),
          ...clients.map(
            (c) =>
              new TableRow({
                children: [
                  makeDataCell(c.name),
                  makeDataCell(c.phone || '—'),
                  makeDataCell(fmt(c.debt), true),
                ],
              }),
          ),
        ],
      }),
    );
  }

  if (workers.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240 },
        children: [new TextRun({ text: '5. Xodimlar hisob-kitobi', bold: true })],
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              makeHeaderCell('Xodim'),
              makeHeaderCell('Oylik qoldiq'),
              makeHeaderCell('Avans'),
              makeHeaderCell('Jarima'),
            ],
          }),
          ...workers.map(
            (w) =>
              new TableRow({
                children: [
                  makeDataCell(w.name),
                  makeDataCell(fmt(w.salary), true),
                  makeDataCell(fmt(w.adv), true),
                  makeDataCell(fmt(w.fine), true),
                ],
              }),
          ),
        ],
      }),
    );
  }

  const doc = new Document({
    sections: [{ properties: {}, children }],
  });
  const blob = await Packer.toBlob(doc);
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(blob, `${safeFileSlug(title, 'malika_hisobot')}_${dateStamp}.docx`);
}

export function exportExcelReport(records: DaftarRecord[], workspaceName: string): void {
  const wb = XLSX.utils.book_new();
  const h = holat(records);
  const kOps = kassaAll(records).filter((o) => !o.x);
  const kUzs = kOps.filter((o) => cu(o) === 'UZS');
  const kIn = r2(kUzs.filter((o) => Number(o.a ?? 0) > 0).reduce((s, o) => s + Number(o.a ?? 0), 0));
  const kOut = r2(kUzs.filter((o) => Number(o.a ?? 0) < 0).reduce((s, o) => s + Math.abs(Number(o.a ?? 0)), 0));
  const prods = getProds(records);
  const stockVal = Math.round(prods.reduce((s, o) => s + o.q * (o.c || 0), 0));
  const akVal = akTotal(records);
  const sales = allSales(records);
  const salesTotal = r2(sales.reduce((s, sl) => s + Number(sl.total || 0), 0));
  const orders = ordersList(records);

  const summarySheet = XLSX.utils.json_to_sheet([
    { Korsatkich: 'Biznes nomi', Qiymat: workspaceName },
    { Korsatkich: 'Sana', Qiymat: new Date().toISOString().slice(0, 10) },
    { Korsatkich: 'Kassa kirim (UZS)', Qiymat: kIn },
    { Korsatkich: 'Kassa chiqim (UZS)', Qiymat: kOut },
    { Korsatkich: 'Kassa qoldiq (UZS)', Qiymat: r2(kIn - kOut) },
    { Korsatkich: 'Savdo aylanmasi (UZS)', Qiymat: salesTotal },
    { Korsatkich: 'Savdo cheklari soni', Qiymat: sales.length },
    { Korsatkich: 'Klentlar qarzi (UZS)', Qiymat: h.mj },
    { Korsatkich: 'Ta’minotchilarga qarz (UZS)', Qiymat: h.tm },
    { Korsatkich: 'Shaxsiy balans (UZS)', Qiymat: h.hand },
    { Korsatkich: 'Xodimlar oyligi qarzi (UZS)', Qiymat: h.xd },
    { Korsatkich: 'Ombor (yuklar)', Qiymat: stockVal },
    { Korsatkich: 'Ombor (aksessuar)', Qiymat: akVal },
    { Korsatkich: 'Sof aktiv (own)', Qiymat: h.own },
  ]);
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Xulosa');

  const clientsSheet = XLSX.utils.json_to_sheet(
    getPeopleByKind(records, 'm').map((p) => ({
      Ism: p.n || '',
      Telefon: p.ph || '',
      Telegram: p.tg || '',
      Qarz_UZS: bal(p, 'UZS'),
      Qarz_USD: bal(p, 'USD'),
    })),
  );
  XLSX.utils.book_append_sheet(wb, clientsSheet, 'Mijozlar');

  const suppliersSheet = XLSX.utils.json_to_sheet(
    getPeopleByKind(records, 't').map((p) => ({
      Ism: p.n || '',
      Telefon: p.ph || '',
      Telegram: p.tg || '',
      Qarz_UZS: bal(p, 'UZS'),
      Qarz_USD: bal(p, 'USD'),
    })),
  );
  XLSX.utils.book_append_sheet(wb, suppliersSheet, 'Taminotchilar');

  const productsSheet = XLSX.utils.json_to_sheet(
    prods.map((p) => ({
      Mahsulot: p.n || '',
      Miqdor: p.q,
      Tan_narx: p.c || 0,
      Sotish_narx: p.s || 0,
      Ombor_qiymati: Math.round(p.q * (p.c || 0)),
    })),
  );
  XLSX.utils.book_append_sheet(wb, productsSheet, 'Mahsulotlar');

  const workersSheet = XLSX.utils.json_to_sheet(
    getPeopleByKind(records, 'x').map((w) => ({
      Xodim: w.n || '',
      Kod: w.code || '',
      Telefon: w.ph || '',
      Oylik_qoldiq: bal(w, 'UZS'),
      Avans: workerAdvDue(w),
      Jarima: workerDueFines(w),
    })),
  );
  XLSX.utils.book_append_sheet(wb, workersSheet, 'Xodimlar');

  const kassaSheet = XLSX.utils.json_to_sheet(
    kOps.slice(0, 500).map((o) => ({
      Sana: o.d || '',
      Valyuta: cu(o),
      Summa: Number(o.a ?? 0),
      Kategoriya: o.g || '',
      Izoh: o.n || '',
    })),
  );
  XLSX.utils.book_append_sheet(wb, kassaSheet, 'Kassa');

  const ordersSheet = XLSX.utils.json_to_sheet(
    orders.slice(0, 300).map((o) => ({
      Mijoz: o.name || '',
      Muddat: o.when || '',
      Holat: o.st || 0,
      Izoh: o.note || '',
    })),
  );
  XLSX.utils.book_append_sheet(wb, ordersSheet, 'Buyurtmalar');

  const dateStamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${safeFileSlug(workspaceName, 'daftarim')}_tahlil_${dateStamp}.xlsx`);
}

interface SlideChartBar {
  label: string;
  value: number;
  display: string;
  color: string;
}

interface LiveStatsSummary {
  kIn: number;
  kOut: number;
  kBal: number;
  salesTotal: number;
  salesCount: number;
  clientDebt: number;
  supplierDebt: number;
  hand: number;
  workerDebt: number;
  stockVal: number;
  akVal: number;
  own: number;
  prodCount: number;
  clientCount: number;
  supplierCount: number;
  workerCount: number;
  orderCount: number;
  topDebtors: Array<{ name: string; debt: number }>;
  workers: Array<{ name: string; salary: number; adv: number; fine: number }>;
}

function computeLiveStatsSummary(records: DaftarRecord[]): LiveStatsSummary {
  const h = holat(records);
  const kOps = kassaAll(records).filter((o) => !o.x && cu(o) === 'UZS');
  const kIn = r2(kOps.filter((o) => Number(o.a ?? 0) > 0).reduce((s, o) => s + Number(o.a ?? 0), 0));
  const kOut = r2(kOps.filter((o) => Number(o.a ?? 0) < 0).reduce((s, o) => s + Math.abs(Number(o.a ?? 0)), 0));
  const prods = getProds(records);
  const stockVal = Math.round(prods.reduce((s, o) => s + o.q * (o.c || 0), 0));
  const akVal = akTotal(records);
  const sales = allSales(records);
  const salesTotal = r2(sales.reduce((s, sl) => s + Number(sl.total || 0), 0));
  const clients = getPeopleByKind(records, 'm');
  const suppliers = getPeopleByKind(records, 't');
  const workerPeople = getPeopleByKind(records, 'x');
  const orders = ordersList(records);

  const topDebtors = clients
    .map((p) => ({ name: p.n || 'Mijoz', debt: bal(p, 'UZS') }))
    .filter((c) => Math.abs(c.debt) > 0)
    .sort((a, b) => Math.abs(b.debt) - Math.abs(a.debt))
    .slice(0, 5);

  const workers = workerPeople
    .map((w) => ({
      name: w.n || 'Xodim',
      salary: bal(w, 'UZS'),
      adv: workerAdvDue(w),
      fine: workerDueFines(w),
    }))
    .slice(0, 6);

  return {
    kIn,
    kOut,
    kBal: r2(kIn - kOut),
    salesTotal,
    salesCount: sales.length,
    clientDebt: h.mj,
    supplierDebt: h.tm,
    hand: h.hand,
    workerDebt: h.xd,
    stockVal,
    akVal,
    own: h.own,
    prodCount: prods.length,
    clientCount: clients.length,
    supplierCount: suppliers.length,
    workerCount: workerPeople.length,
    orderCount: orders.length,
    topDebtors,
    workers,
  };
}

/**
 * Builds a complete executive PresentationDeck directly from live business records
 * without waiting on an AI round-trip.
 */
export function buildLiveStatsDeck(
  records: DaftarRecord[],
  workspaceName: string,
): PresentationDeck {
  const s = computeLiveStatsSummary(records);
  const dateStr = new Date().toISOString().slice(0, 10);
  const topDebtorLines =
    s.topDebtors.length > 0
      ? s.topDebtors.slice(0, 3).map((d) => `${d.name}: ${fmt(d.debt)} so‘m`)
      : ['Qarzdor mijozlar hozircha yo‘q'];

  return {
    title: `${workspaceName || 'Daftarim Business'} — Biznes Tahlili`,
    subtitle: `Jonli statistika hisoboti • ${dateStr}`,
    slides: [
      {
        heading: 'Umumiy moliyaviy holat',
        metricLabel: 'Sof aktiv (balans)',
        metricValue: `${fmt(s.own)} UZS`,
        accent: '#6A35E8',
        bullets: [
          `Kassa qoldig‘i: ${fmt(s.kBal)} so‘m`,
          `Savdo aylanmasi: ${fmt(s.salesTotal)} so‘m (${s.salesCount} ta chek)`,
          `Ombor qiymati: ${fmt(s.stockVal + s.akVal)} so‘m`,
          `Jami buyurtmalar: ${s.orderCount} ta`,
        ],
        narration: `${workspaceName} bo‘yicha jonli moliyaviy tahlil. Sof aktiv ${fmt(s.own)} so‘mni tashkil etadi.`,
      },
      {
        heading: 'Kassa oqimi (Kirim va Chiqim)',
        metricLabel: 'Kassa qoldig‘i',
        metricValue: `${fmt(s.kBal)} UZS`,
        accent: '#10B981',
        bullets: [
          `Jami kirim: ${fmt(s.kIn)} so‘m`,
          `Jami chiqim: ${fmt(s.kOut)} so‘m`,
          `Shaxsiy balans (qo‘lda): ${fmt(s.hand)} so‘m`,
          s.kBal >= 0
            ? 'Pul oqimi ijobiy holatda davom etmoqda.'
            : 'Diqqat: chiqimlar kirimdan oshib ketgan.',
        ],
        narration: `Kassaga ${fmt(s.kIn)} so‘m kirgan, ${fmt(s.kOut)} so‘m chiqqan. Qoldiq ${fmt(s.kBal)} so‘m.`,
      },
      {
        heading: 'Qarzlar balansi',
        metricLabel: 'Mijozlar qarzi (bizga)',
        metricValue: `${fmt(s.clientDebt)} UZS`,
        accent: '#F59E0B',
        bullets: [
          `Ta’minotchilarga qarzimiz: ${fmt(s.supplierDebt)} so‘m`,
          `Mijozlar soni: ${s.clientCount} ta | Ta’minotchilar: ${s.supplierCount} ta`,
          ...topDebtorLines,
        ],
        narration: `Mijozlardan olinishi kerak bo‘lgan qarz ${fmt(s.clientDebt)} so‘m, ta’minotchilarga qarzimiz ${fmt(s.supplierDebt)} so‘m.`,
      },
      {
        heading: 'Ombor va mahsulotlar',
        metricLabel: 'Jami ombor qiymati',
        metricValue: `${fmt(s.stockVal + s.akVal)} UZS`,
        accent: '#3B82F6',
        bullets: [
          `Asosiy yuklar / tovarlar: ${fmt(s.stockVal)} so‘m (${s.prodCount} tur)`,
          `Aksessuarlar zaxirasi: ${fmt(s.akVal)} so‘m`,
          `Jami sotilgan cheklar: ${s.salesCount} ta`,
          'Tovar aylanmasini tezlashtirish uchun qoldiqlarni muntazam nazorat qiling.',
        ],
        narration: `Ombordagi yuklar ${fmt(s.stockVal)} so‘m va aksessuarlar ${fmt(s.akVal)} so‘m qiymatiga ega.`,
      },
      {
        heading: 'Xodimlar hisob-kitobi',
        metricLabel: 'Xodimlar oyligi qoldig‘i',
        metricValue: `${fmt(s.workerDebt)} UZS`,
        accent: '#EC4899',
        bullets: [
          `Faol xodimlar soni: ${s.workerCount} nafar`,
          `Jami berilgan avanslar: ${fmt(s.workers.reduce((sum, w) => sum + w.adv, 0))} so‘m`,
          `Jarimalar (joriy): ${fmt(s.workers.reduce((sum, w) => sum + w.fine, 0))} so‘m`,
          s.workers.length > 0
            ? `Misol: ${s.workers
                .slice(0, 2)
                .map((w) => `${w.name} (${fmt(w.salary)})`)
                .join(', ')}`
            : 'Xodimlar ro‘yxati hozircha bo‘sh.',
        ],
        narration: `Jamoa tarkibida ${s.workerCount} nafar xodim bor. Umumiy oylik qoldig‘i ${fmt(s.workerDebt)} so‘m.`,
      },
    ],
  };
}

function getChartsForSlide(slideIdx: number, slideCount: number, records?: DaftarRecord[]): SlideChartBar[] {
  if (!records || records.length === 0) return [];
  const s = computeLiveStatsSummary(records);
  if (slideIdx === 1 && slideCount >= 4) {
    return [
      { label: 'Kirim', value: Math.max(0, s.kIn), display: fmt(s.kIn), color: '#10B981' },
      { label: 'Chiqim', value: Math.max(0, s.kOut), display: fmt(s.kOut), color: '#EF4444' },
      { label: 'Qoldiq', value: Math.max(0, Math.abs(s.kBal)), display: fmt(s.kBal), color: '#6A35E8' },
    ];
  }
  if (slideIdx === 2 && slideCount >= 4) {
    return [
      { label: 'Mijoz qarzi', value: Math.max(0, Math.abs(s.clientDebt)), display: fmt(s.clientDebt), color: '#F59E0B' },
      { label: 'Ta’minotchi', value: Math.max(0, Math.abs(s.supplierDebt)), display: fmt(s.supplierDebt), color: '#EF4444' },
      { label: 'Xodimlar', value: Math.max(0, Math.abs(s.workerDebt)), display: fmt(s.workerDebt), color: '#EC4899' },
    ];
  }
  if (slideIdx === 3 && slideCount >= 4) {
    return [
      { label: 'Yuklar', value: Math.max(0, s.stockVal), display: fmt(s.stockVal), color: '#3B82F6' },
      { label: 'Aksessuar', value: Math.max(0, s.akVal), display: fmt(s.akVal), color: '#8B5CF6' },
      { label: 'Savdo', value: Math.max(0, s.salesTotal), display: fmt(s.salesTotal), color: '#10B981' },
    ];
  }
  return [];
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const words = (text || '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
      if (lines.length >= maxLines) break;
    } else {
      current = test;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

export function drawCoverSlideToCanvas(
  canvas: HTMLCanvasElement,
  deck: PresentationDeck,
  progress: number,
  workspaceName: string,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  const accent = '#6A35E8';
  const fade = Math.min(1, progress * 3.5);

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0B0C1E');
  bg.addColorStop(0.55, '#191B3A');
  bg.addColorStop(1, '#0F1024');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow1 = ctx.createRadialGradient(W * 0.82, H * 0.22, 30, W * 0.82, H * 0.22, 480);
  glow1.addColorStop(0, 'rgba(106,53,232,0.45)');
  glow1.addColorStop(1, 'transparent');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(W * 0.16, H * 0.82, 20, W * 0.16, H * 0.82, 360);
  glow2.addColorStop(0, 'rgba(16,185,129,0.22)');
  glow2.addColorStop(1, 'transparent');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, W, 10);

  ctx.save();
  ctx.globalAlpha = fade;
  const yShift = (1 - fade) * 24;

  ctx.fillStyle = '#A78BFA';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText((workspaceName || 'DAFTARIM BUSINESS').toUpperCase(), 88, 175 + yShift);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 58px system-ui, -apple-system, sans-serif';
  const titleLines = wrapCanvasText(ctx, deck.title || 'Biznes Tahlili', W - 200, 3);
  titleLines.forEach((ln, i) => {
    ctx.fillText(ln, 88, 260 + yShift + i * 70);
  });

  const subY = 260 + titleLines.length * 70 + 20 + yShift;
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 26px system-ui, -apple-system, sans-serif';
  const subLines = wrapCanvasText(
    ctx,
    deck.subtitle || `Tayyorlangan sana: ${new Date().toISOString().slice(0, 10)}`,
    W - 220,
    2,
  );
  subLines.forEach((ln, i) => {
    ctx.fillText(ln, 88, subY + i * 36);
  });

  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('Malika AI  •  Jonli statistika asosida avtomatik tayyorlandi', 88, H - 72);
  ctx.restore();
}

export function drawDeckSlideToCanvas(
  canvas: HTMLCanvasElement,
  deck: PresentationDeck,
  slideIdx: number,
  progressInSlide: number,
  workspaceName: string,
  records?: DaftarRecord[],
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  const slide = deck.slides[slideIdx];
  if (!slide) return;
  const accent = slide.accent || '#6a35e8';

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0f1024');
  bg.addColorStop(0.6, '#171936');
  bg.addColorStop(1, '#0b0c1b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.85, H * 0.18, 20, W * 0.85, H * 0.18, 460);
  glow.addColorStop(0, `${accent}55`);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const fade = Math.min(1, progressInSlide * 4);
  const barAnim = Math.min(1, Math.max(0.05, progressInSlide * 2.2));
  ctx.save();
  ctx.globalAlpha = fade;

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(workspaceName || 'Daftarim Business', 72, 68);
  ctx.fillStyle = accent;
  ctx.font = '700 20px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${slideIdx + 1} / ${deck.slides.length}`, W - 72, 68);
  ctx.textAlign = 'left';

  const yShift = (1 - fade) * 18;
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 46px system-ui, -apple-system, sans-serif';
  const headLines = wrapCanvasText(ctx, slide.heading || deck.title, 730, 2);
  headLines.forEach((line, i) => {
    ctx.fillText(line, 72, 155 + yShift + i * 56);
  });

  const barY = 155 + headLines.length * 56 - 20;
  ctx.fillStyle = accent;
  ctx.fillRect(72, barY, 120, 6);

  let by = barY + 58;
  ctx.font = '500 26px system-ui, -apple-system, sans-serif';
  for (const bullet of (slide.bullets || []).slice(0, 4)) {
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(84, by - 9, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    const blines = wrapCanvasText(ctx, bullet, 640, 2);
    blines.forEach((ln, li) => {
      ctx.fillText(ln, 108, by + li * 34);
    });
    by += blines.length * 34 + 22;
  }

  // Right metric card
  const cx = W - 432;
  const cy = 140;
  const cw = 360;
  const ch = 186;
  if (slide.metricValue || slide.metricLabel) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.strokeStyle = `${accent}aa`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(cx, cy, cw, ch, 24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = '600 20px system-ui, -apple-system, sans-serif';
    ctx.fillText((slide.metricLabel || 'Ko‘rsatkich').slice(0, 30), cx + 26, cy + 58);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 36px system-ui, -apple-system, sans-serif';
    const valLines = wrapCanvasText(ctx, slide.metricValue || '', cw - 52, 2);
    valLines.forEach((vl, vi) => {
      ctx.fillText(vl, cx + 26, cy + 114 + vi * 42);
    });
  }

  // Optional live animated bar chart under metric card
  const bars = getChartsForSlide(slideIdx, deck.slides.length, records);
  if (bars.length > 0) {
    const gx = cx;
    const gy = cy + ch + 28;
    const gw = cw;
    const gh = 224;
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(gx, gy, gw, gh, 20);
    ctx.fill();
    ctx.stroke();

    const maxVal = Math.max(1, ...bars.map((b) => b.value));
    const slotW = (gw - 48) / bars.length;
    const barW = Math.min(68, slotW - 22);
    const chartBottom = gy + gh - 44;
    const chartTop = gy + 48;
    const chartH = chartBottom - chartTop;

    bars.forEach((b, bi) => {
      const ratio = Math.max(0.06, b.value / maxVal) * barAnim;
      const bh = chartH * ratio;
      const bx = gx + 24 + bi * slotW + (slotW - barW) / 2;
      const byTop = chartBottom - bh;

      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.roundRect(bx, byTop, barW, bh, [10, 10, 4, 4]);
      ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = '700 14px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.display.slice(0, 11), bx + barW / 2, Math.max(gy + 26, byTop - 8));

      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.font = '600 14px system-ui, -apple-system, sans-serif';
      ctx.fillText(b.label, bx + barW / 2, chartBottom + 24);
    });
    ctx.textAlign = 'left';
  }

  // Narration subtitle bar
  if (slide.narration) {
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.roundRect(72, H - 118, W - 144, 70, 16);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '500 20px system-ui, -apple-system, sans-serif';
    const narLines = wrapCanvasText(ctx, slide.narration, W - 190, 2);
    narLines.forEach((nl, ni) => {
      ctx.fillText(nl, 96, H - 83 + ni * 26 - (narLines.length > 1 ? 5 : 0));
    });
  }

  ctx.restore();

  const totalSlides = Math.max(1, deck.slides.length);
  const overall = (slideIdx + progressInSlide) / totalSlides;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(0, H - 8, W, 8);
  ctx.fillStyle = accent;
  ctx.fillRect(0, H - 8, W * overall, 8);
}

interface JsPdfLandscape {
  addPage: () => void;
  addImage: (dataUrl: string, format: string, x: number, y: number, w: number, h: number) => void;
  save: (name: string) => void;
}

/**
 * Exports a crisp Unicode-safe landscape PDF presentation directly from a deck and live records.
 * Rendering each slide via Canvas ensures Uzbek characters (o‘, g‘, ’) and Cyrillic never break.
 */
export async function exportPdfReport(
  deck: PresentationDeck,
  records: DaftarRecord[],
  workspaceName: string,
): Promise<void> {
  const JsPDF = (
    window as unknown as {
      jspdf?: {
        jsPDF: new (opts: { orientation: string; unit: string; format: [number, number] }) => JsPdfLandscape;
      };
    }
  ).jspdf?.jsPDF;

  if (!JsPDF) {
    throw new Error('PDF kutubxonasi hali yuklanmadi. Bir necha soniya kutib qayta urinib ko‘ring.');
  }

  const W = 1280;
  const H = 720;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;

  const pdf = new JsPDF({ orientation: 'landscape', unit: 'px', format: [W, H] });

  // Cover page
  drawCoverSlideToCanvas(canvas, deck, 1, workspaceName);
  pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, W, H);

  // Slide pages
  deck.slides.forEach((_, idx) => {
    pdf.addPage();
    drawDeckSlideToCanvas(canvas, deck, idx, 1, workspaceName, records);
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, W, H);
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  pdf.save(`${safeFileSlug(deck.title, 'malika_hisobot')}_${dateStamp}.pdf`);
}

/**
 * Exports an HD animated WebM video presentation directly from live business statistics.
 */
export async function exportStatsVideoReport(
  deck: PresentationDeck,
  records: DaftarRecord[],
  workspaceName: string,
  onProgress?: (pct: number) => void,
): Promise<void> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Bu brauzerda video eksport qo‘llab-quvvatlanmaydi.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const stream = canvas.captureStream(30);
  const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) =>
    MediaRecorder.isTypeSupported(m),
  );
  const recorder = mime
    ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_800_000 })
    : new MediaRecorder(stream);

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const donePromise = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mime || 'video/webm' }));
    };
  });

  recorder.start();

  const coverMs = 2600;
  const msPerSlide = 4200;
  const totalMs = coverMs + deck.slides.length * msPerSlide;
  const startedAt = performance.now();

  await new Promise<void>((resolve) => {
    const step = () => {
      const elapsed = performance.now() - startedAt;
      const clamped = Math.min(elapsed, totalMs);
      if (clamped < coverMs) {
        drawCoverSlideToCanvas(canvas, deck, clamped / coverMs, workspaceName);
      } else {
        const afterCover = clamped - coverMs;
        const sIdx = Math.min(deck.slides.length - 1, Math.floor(afterCover / msPerSlide));
        const inSlide = Math.min(1, (afterCover - sIdx * msPerSlide) / msPerSlide);
        drawDeckSlideToCanvas(canvas, deck, sIdx, inSlide, workspaceName, records);
      }
      onProgress?.(Math.round((clamped / totalMs) * 100));
      if (elapsed < totalMs) {
        requestAnimationFrame(step);
      } else {
        resolve();
      }
    };
    requestAnimationFrame(step);
  });

  recorder.stop();
  const blob = await donePromise;
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(blob, `${safeFileSlug(deck.title, 'malika_video')}_${dateStamp}.webm`);
}

function csvEsc(val: unknown): string {
  const s = String(val ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportCsvReport(records: DaftarRecord[], workspaceName: string): void {
  const s = computeLiveStatsSummary(records);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const rows: Array<Array<string | number>> = [
    ['Bolim', 'Nomi / Korsatkich', 'Qiymat / Balans', 'Qoshimcha'],
    ['Xulosa', 'Biznes nomi', workspaceName, dateStamp],
    ['Xulosa', 'Kassa kirim (UZS)', s.kIn, ''],
    ['Xulosa', 'Kassa chiqim (UZS)', s.kOut, ''],
    ['Xulosa', 'Kassa qoldiq (UZS)', s.kBal, ''],
    ['Xulosa', 'Savdo aylanmasi (UZS)', s.salesTotal, `${s.salesCount} ta chek`],
    ['Xulosa', 'Mijozlar qarzi (UZS)', s.clientDebt, `${s.clientCount} ta mijoz`],
    ['Xulosa', 'Taminotchilarga qarz (UZS)', s.supplierDebt, `${s.supplierCount} ta taminotchi`],
    ['Xulosa', 'Ombor (yuklar)', s.stockVal, `${s.prodCount} tur`],
    ['Xulosa', 'Ombor (aksessuar)', s.akVal, ''],
    ['Xulosa', 'Xodimlar oyligi qarzi', s.workerDebt, `${s.workerCount} nafar`],
    ['Xulosa', 'Sof aktiv (own)', s.own, ''],
    ...getPeopleByKind(records, 'm').map((p) => ['Mijoz', p.n || 'Mijoz', bal(p, 'UZS'), p.ph || '']),
    ...getPeopleByKind(records, 't').map((p) => ['Taminotchi', p.n || 'Taminotchi', bal(p, 'UZS'), p.ph || '']),
    ...getPeopleByKind(records, 'x').map((w) => [
      'Xodim',
      w.n || 'Xodim',
      bal(w, 'UZS'),
      `Avans: ${workerAdvDue(w)}, Jarima: ${workerDueFines(w)}`,
    ]),
    ...getProds(records).map((p) => ['Mahsulot', p.n || '', p.q, `Narx: ${p.s || p.c || 0}`]),
  ];

  const csv = '\uFEFF' + rows.map((r) => r.map(csvEsc).join(',')).join('\r\n');
  triggerBlobDownload(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    `${safeFileSlug(workspaceName, 'daftarim')}_statistika_${dateStamp}.csv`,
  );
}

export function exportTextBriefReport(records: DaftarRecord[], workspaceName: string): void {
  const s = computeLiveStatsSummary(records);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const lines = [
    `${workspaceName || 'Daftarim Business'} — Biznes Xulosasi (${dateStamp})`,
    '========================================',
    `Sof aktiv (own): ${fmt(s.own)} so‘m`,
    `Kassa kirim: ${fmt(s.kIn)} so‘m`,
    `Kassa chiqim: ${fmt(s.kOut)} so‘m`,
    `Kassa qoldiq: ${fmt(s.kBal)} so‘m`,
    `Savdo aylanmasi: ${fmt(s.salesTotal)} so‘m (${s.salesCount} ta chek)`,
    `Mijozlar qarzi: ${fmt(s.clientDebt)} so‘m (${s.clientCount} ta)`,
    `Ta’minotchilarga qarz: ${fmt(s.supplierDebt)} so‘m (${s.supplierCount} ta)`,
    `Ombor (yuklar): ${fmt(s.stockVal)} so‘m (${s.prodCount} tur)`,
    `Ombor (aksessuar): ${fmt(s.akVal)} so‘m`,
    `Xodimlar oyligi qarzi: ${fmt(s.workerDebt)} so‘m (${s.workerCount} nafar)`,
    '',
    'Top qarzdor mijozlar:',
    ...(s.topDebtors.length > 0
      ? s.topDebtors.map((d, i) => `${i + 1}. ${d.name} — ${fmt(d.debt)} so‘m`)
      : ['— Hozircha qarzdor mijozlar yo‘q']),
    '',
    'Tayyorladi: Malika AI (Daftarim Business)',
  ];
  triggerBlobDownload(
    new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }),
    `${safeFileSlug(workspaceName, 'daftarim')}_xulosa_${dateStamp}.txt`,
  );
}

