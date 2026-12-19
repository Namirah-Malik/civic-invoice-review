/**
 * Generates 5 synthetic test invoice PDFs in ./test-invoices/ using pdf-lib.
 * Run with: npm run generate-test-invoices
 *
 * Synthetic data only — do not use real supplier details.
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";

const OUTPUT_DIR = path.resolve(process.cwd(), "test-invoices");

const PAGE_WIDTH = 595.28; // A4 width (pt)
const PAGE_HEIGHT = 841.89; // A4 height (pt)
const MARGIN = 48;

// Colors (civic slate + muted grays)
const INK = rgb(0.11, 0.14, 0.18);
const MUTED = rgb(0.42, 0.46, 0.52);
const RULE = rgb(0.84, 0.87, 0.9);
const HEADER_BG = rgb(0.95, 0.96, 0.98);
const ACCENT = rgb(0.12, 0.25, 0.45);

const BASE_ITEMS = [
  {
    description: "A4 Recycled Copier Paper (Box of 5)",
    quantity: 10,
    unitPrice: 24.5,
    lineTotal: 245.0,
  },
  {
    description: "Black Laser Toner Cartridge",
    quantity: 4,
    unitPrice: 68.75,
    lineTotal: 275.0,
  },
  {
    description: "Archival Ring Binders (Pack of 10)",
    quantity: 6,
    unitPrice: 18.0,
    lineTotal: 108.0,
  },
];

function money(value) {
  return `£${value.toFixed(2)}`;
}

/** Deterministic PRNG (Mulberry32) so 04-messy.pdf looks identical on every run. */
function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Adds a translucent watermark, faint clutter lines, and dust speckles. */
function addScanNoise(page, boldFont) {
  const rng = createRng(20261219);

  // Subtle off-white tint speckles to mimic scanner dust
  for (let i = 0; i < 110; i++) {
    page.drawCircle({
      x: rng() * PAGE_WIDTH,
      y: rng() * PAGE_HEIGHT,
      size: 0.4 + rng() * 1.4,
      color: rgb(0.3, 0.3, 0.32),
      opacity: 0.08 + rng() * 0.14,
    });
  }

  // Faint random diagonal/horizontal clutter lines (e.g., crease or roller marks)
  for (let i = 0; i < 24; i++) {
    const startX = rng() * PAGE_WIDTH;
    const startY = rng() * PAGE_HEIGHT;
    const dx = (rng() - 0.5) * 260;
    const dy = (rng() - 0.5) * 80;
    page.drawLine({
      start: { x: startX, y: startY },
      end: {
        x: Math.max(0, Math.min(PAGE_WIDTH, startX + dx)),
        y: Math.max(0, Math.min(PAGE_HEIGHT, startY + dy)),
      },
      thickness: 0.4 + rng() * 0.9,
      color: rgb(0.35, 0.38, 0.42),
      opacity: 0.08 + rng() * 0.12,
    });
  }

  // Diagonal translucent "SCAN COPY" watermark across the page
  page.drawText("SCAN COPY", {
    x: 95,
    y: 290,
    size: 72,
    font: boldFont,
    color: rgb(0.55, 0.18, 0.18),
    opacity: 0.2,
    rotate: degrees(38),
  });

  // Secondary smaller stamp near top right
  page.drawText("RECEIVED - SCANNED", {
    x: 345,
    y: 770,
    size: 14,
    font: boldFont,
    color: rgb(0.2, 0.3, 0.45),
    opacity: 0.32,
    rotate: degrees(-11),
  });
}

async function buildInvoicePdf(spec) {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const rightEdge = PAGE_WIDTH - MARGIN;
  const contentWidth = rightEdge - MARGIN;
  let y = PAGE_HEIGHT - MARGIN;

  // Top accent bar
  page.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - 12,
    width: PAGE_WIDTH,
    height: 12,
    color: ACCENT,
  });

  // Title & vendor header
  page.drawText("INVOICE", {
    x: MARGIN,
    y: y - 22,
    size: 24,
    font: bold,
    color: ACCENT,
  });

  page.drawText(spec.vendor, {
    x: MARGIN,
    y: y - 48,
    size: 13,
    font: bold,
    color: INK,
  });

  let addrY = y - 64;
  for (const line of spec.vendorAddress) {
    page.drawText(line, {
      x: MARGIN,
      y: addrY,
      size: 9.5,
      font,
      color: MUTED,
    });
    addrY -= 13;
  }

  // Right-hand invoice metadata box
  const metaX = 355;
  const metaRows = [
    ["Invoice Number:", spec.invoiceNumber ?? ""],
    ["Invoice Date:", spec.invoiceDate],
    ["Due Date:", spec.dueDate],
    ["Currency:", spec.currency],
  ];

  let metaY = y - 22;
  for (const [label, value] of metaRows) {
    page.drawText(label, {
      x: metaX,
      y: metaY,
      size: 9.5,
      font: bold,
      color: MUTED,
    });
    page.drawText(value, {
      x: metaX + 95,
      y: metaY,
      size: 9.5,
      font: value ? bold : font,
      color: INK,
    });
    metaY -= 17;
  }

  // Divider below header
  y -= 118;
  page.drawLine({
    start: { x: MARGIN, y },
    end: { x: rightEdge, y },
    thickness: 1,
    color: RULE,
  });

  // Bill To block
  y -= 24;
  page.drawText("BILL TO", {
    x: MARGIN,
    y,
    size: 8.5,
    font: bold,
    color: MUTED,
  });
  page.drawText("Brampton Borough Council - Accounts Payable", {
    x: MARGIN,
    y: y - 16,
    size: 10.5,
    font: bold,
    color: INK,
  });
  page.drawText("Civic Centre, Market Square, Brampton, BR1 4AB", {
    x: MARGIN,
    y: y - 30,
    size: 9.5,
    font,
    color: MUTED,
  });
  page.drawText("PO Reference: PO-2026-8841", {
    x: MARGIN,
    y: y - 44,
    size: 9.5,
    font,
    color: MUTED,
  });

  // Line items table header
  y -= 78;
  const colDesc = MARGIN + 8;
  const colQty = 340;
  const colUnit = 408;
  const colTotal = 490;

  page.drawRectangle({
    x: MARGIN,
    y: y - 8,
    width: contentWidth,
    height: 24,
    color: HEADER_BG,
    borderColor: RULE,
    borderWidth: 0.75,
  });

  page.drawText("Description", { x: colDesc, y, size: 9, font: bold, color: INK });
  page.drawText("Qty", { x: colQty, y, size: 9, font: bold, color: INK });
  page.drawText("Unit Price", { x: colUnit, y, size: 9, font: bold, color: INK });
  page.drawText("Line Total", { x: colTotal, y, size: 9, font: bold, color: INK });

  // Line items rows
  y -= 30;
  for (const item of spec.lineItems) {
    page.drawText(item.description, {
      x: colDesc,
      y,
      size: 9.5,
      font,
      color: INK,
    });
    page.drawText(String(item.quantity), {
      x: colQty,
      y,
      size: 9.5,
      font,
      color: INK,
    });
    page.drawText(money(item.unitPrice), {
      x: colUnit,
      y,
      size: 9.5,
      font,
      color: INK,
    });
    page.drawText(money(item.lineTotal), {
      x: colTotal,
      y,
      size: 9.5,
      font,
      color: INK,
    });

    y -= 10;
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: rightEdge, y },
      thickness: 0.5,
      color: RULE,
    });
    y -= 20;
  }

  // Totals block
  y -= 12;
  const totalsLabelX = 390;
  const totalsValueX = 490;

  const totalsRows = [
    ["Subtotal", money(spec.subtotal), false],
    [`VAT (${spec.taxLabel})`, money(spec.tax), false],
    ["Total Due", money(spec.total), true],
  ];

  for (const [label, value, isGrand] of totalsRows) {
    if (isGrand) {
      page.drawRectangle({
        x: totalsLabelX - 10,
        y: y - 8,
        width: rightEdge - (totalsLabelX - 10),
        height: 26,
        color: HEADER_BG,
        borderColor: ACCENT,
        borderWidth: 0.75,
      });
    }

    page.drawText(label, {
      x: totalsLabelX,
      y,
      size: isGrand ? 11 : 9.5,
      font: isGrand ? bold : font,
      color: isGrand ? ACCENT : MUTED,
    });
    page.drawText(value, {
      x: totalsValueX,
      y,
      size: isGrand ? 11 : 9.5,
      font: isGrand ? bold : font,
      color: isGrand ? ACCENT : INK,
    });
    y -= isGrand ? 34 : 20;
  }

  // Optional note (e.g. subtle footer)
  y -= 20;
  page.drawLine({
    start: { x: MARGIN, y },
    end: { x: rightEdge, y },
    thickness: 0.75,
    color: RULE,
  });
  page.drawText(
    spec.footerNote ??
      "Payment Terms: Net 30 days. Synthetic test invoice generated for prototype evaluation.",
    {
      x: MARGIN,
      y: y - 16,
      size: 8.5,
      font,
      color: MUTED,
    }
  );
  page.drawText("Bank Details (Synthetic): Sort Code 00-00-00 | Account 12345678", {
    x: MARGIN,
    y: y - 30,
    size: 8.5,
    font,
    color: MUTED,
  });

  if (spec.noisy) {
    addScanNoise(page, bold);
  }

  return pdfDoc.save();
}

const TEST_INVOICES = [
  {
    fileName: "01-clean.pdf",
    vendor: "Northgate Office Supplies Ltd",
    vendorAddress: [
      "14 Station Road, Unit B",
      "Northgate Industrial Park, NG2 3LP",
      "VAT Reg: GB 000 1234 56",
    ],
    invoiceNumber: "NG-10234",
    invoiceDate: "2026-11-12",
    dueDate: "2026-12-12",
    currency: "GBP",
    lineItems: BASE_ITEMS,
    subtotal: 628.0,
    tax: 125.6,
    taxLabel: "20%",
    total: 753.6,
    noisy: false,
  },
  {
    fileName: "02-math-mismatch.pdf",
    vendor: "Northgate Office Supplies Ltd",
    vendorAddress: [
      "14 Station Road, Unit B",
      "Northgate Industrial Park, NG2 3LP",
      "VAT Reg: GB 000 1234 56",
    ],
    invoiceNumber: "NG-10235",
    invoiceDate: "2026-11-15",
    dueDate: "2026-12-15",
    currency: "GBP",
    lineItems: BASE_ITEMS,
    subtotal: 628.0,
    tax: 125.6,
    taxLabel: "20%",
    // Deliberately £60.00 higher than 628.00 + 125.60 = 753.60
    total: 813.6,
    noisy: false,
  },
  {
    fileName: "03-missing-invoice-number.pdf",
    vendor: "Civic Print & Design LLP",
    vendorAddress: [
      "7 Guildhall Lane",
      "Brampton, BR1 1QT",
      "VAT Reg: GB 000 5678 90",
    ],
    invoiceNumber: null,
    invoiceDate: "2026-11-18",
    dueDate: "2026-12-18",
    currency: "GBP",
    lineItems: [
      {
        description: "Council Meeting Agenda Booklets",
        quantity: 200,
        unitPrice: 1.75,
        lineTotal: 350.0,
      },
      {
        description: "Public Notice A2 Posters",
        quantity: 25,
        unitPrice: 6.4,
        lineTotal: 160.0,
      },
    ],
    subtotal: 510.0,
    tax: 102.0,
    taxLabel: "20%",
    total: 612.0,
    noisy: false,
  },
  {
    fileName: "04-messy.pdf",
    vendor: "Northgate Office Supplies Ltd",
    vendorAddress: [
      "14 Station Road, Unit B",
      "Northgate Industrial Park, NG2 3LP",
      "VAT Reg: GB 000 1234 56",
    ],
    invoiceNumber: "NG-10234",
    invoiceDate: "2026-11-12",
    dueDate: "2026-12-12",
    currency: "GBP",
    lineItems: BASE_ITEMS,
    subtotal: 628.0,
    tax: 125.6,
    taxLabel: "20%",
    total: 753.6,
    noisy: true,
  },
  {
    fileName: "05-duplicate-of-01.pdf",
    vendor: "Northgate Office Supplies Ltd",
    vendorAddress: [
      "14 Station Road, Unit B",
      "Northgate Industrial Park, NG2 3LP",
      "VAT Reg: GB 000 1234 56",
    ],
    invoiceNumber: "NG-10234",
    invoiceDate: "2026-11-12",
    dueDate: "2026-12-12",
    currency: "GBP",
    lineItems: BASE_ITEMS,
    subtotal: 628.0,
    tax: 125.6,
    taxLabel: "20%",
    total: 753.6,
    noisy: false,
  },
];

async function main() {
  await mkdir(OUTPUT_DIR, { recursive: true });

  for (const spec of TEST_INVOICES) {
    const bytes = await buildInvoicePdf(spec);
    const targetPath = path.join(OUTPUT_DIR, spec.fileName);
    await writeFile(targetPath, bytes);
    console.log(`Generated ${path.relative(process.cwd(), targetPath)} (${bytes.byteLength} bytes)`);
  }

  console.log(`\nDone. Created ${TEST_INVOICES.length} synthetic PDFs in test-invoices/.`);
}

main().catch((error) => {
  console.error("Failed to generate test invoices:", error);
  process.exit(1);
});
