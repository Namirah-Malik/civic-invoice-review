import type { DuplicateMatch, ExtractedInvoice } from "./types";

/**
 * In-memory duplicate-invoice store for the current Node.js server session.
 *
 * KNOWN LIMITATION (prototype only):
 * - Stored on `globalThis` so it survives Next.js dev hot reloads within one process.
 * - Resets whenever the server restarts or a serverless function cold-starts.
 * - NOT shared across multiple serverless instances (e.g., on Vercel).
 * - NOT a substitute for a council payment system of record / database.
 */
if (typeof window !== "undefined") {
  throw new Error(
    "src/lib/duplicateStore.ts is server-only and cannot run in the browser."
  );
}

interface StoredInvoiceRecord {
  vendor: string | null;
  invoiceNumber: string | null;
  total: number | null;
  invoiceDate: string | null;
  vendorKey: string | null;
  invoiceNumberKey: string | null;
  totalCents: number | null;
  invoiceDateKey: string | null;
  processedAt: string;
  fileName?: string;
}

const GLOBAL_STORE_KEY = "__civicInvoiceDuplicateStore" as const;

type GlobalWithStore = typeof globalThis & {
  [GLOBAL_STORE_KEY]?: StoredInvoiceRecord[];
};

function getStore(): StoredInvoiceRecord[] {
  const g = globalThis as GlobalWithStore;
  if (!g[GLOBAL_STORE_KEY]) {
    g[GLOBAL_STORE_KEY] = [];
  }
  return g[GLOBAL_STORE_KEY];
}

/** Normalize vendor names so minor casing/spacing/punctuation differences still match. */
function normalizeVendor(value: string | null): string | null {
  if (!value) return null;
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

/** Normalize invoice numbers (e.g. "NG-10234" and "ng 10234" -> "ng10234"). */
function normalizeInvoiceNumber(value: string | null): string | null {
  if (!value) return null;
  const cleaned = value.toLowerCase().replace(/[^a-z0-9]/g, "");
  return cleaned.length > 0 ? cleaned : null;
}

/** Normalize dates for comparison (trim and lowercase). */
function normalizeDate(value: string | null): string | null {
  if (!value) return null;
  const cleaned = value.trim().toLowerCase();
  return cleaned.length > 0 ? cleaned : null;
}

/** Round currency total to integer cents/pence for reliable equality checks. */
function toCents(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return Math.round(value * 100);
}

/**
 * Look up whether an extracted invoice matches one already seen in this session.
 * Matches on either:
 * 1. Normalized `vendor` + `invoiceNumber` (primary key)
 * 2. Normalized `vendor` + `total` (in cents) + `invoiceDate` (fallback when invoice number is missing or renumbered)
 */
export function findDuplicate(invoice: ExtractedInvoice): DuplicateMatch | null {
  const vendorKey = normalizeVendor(invoice.vendor);
  if (!vendorKey) return null;

  const invoiceNumberKey = normalizeInvoiceNumber(invoice.invoiceNumber);
  const totalCents = toCents(invoice.total);
  const invoiceDateKey = normalizeDate(invoice.invoiceDate);

  const store = getStore();

  // Check newest-to-oldest or oldest-to-newest — oldest shows the original submission.
  for (const existing of store) {
    if (existing.vendorKey !== vendorKey) continue;

    if (
      invoiceNumberKey !== null &&
      existing.invoiceNumberKey !== null &&
      existing.invoiceNumberKey === invoiceNumberKey
    ) {
      return {
        vendor: existing.vendor,
        invoiceNumber: existing.invoiceNumber,
        total: existing.total,
        invoiceDate: existing.invoiceDate,
        matchedAt: existing.processedAt,
        matchedFileName: existing.fileName,
        matchType: "vendor_and_number",
      };
    }

    if (
      totalCents !== null &&
      invoiceDateKey !== null &&
      existing.totalCents !== null &&
      existing.invoiceDateKey !== null &&
      existing.totalCents === totalCents &&
      existing.invoiceDateKey === invoiceDateKey
    ) {
      return {
        vendor: existing.vendor,
        invoiceNumber: existing.invoiceNumber,
        total: existing.total,
        invoiceDate: existing.invoiceDate,
        matchedAt: existing.processedAt,
        matchedFileName: existing.fileName,
        matchType: "vendor_total_date",
      };
    }
  }

  return null;
}

/**
 * Record an invoice in the in-memory session list so future uploads can be checked against it.
 * Only records entries that carry enough identity to match either duplicate rule.
 */
export function recordInvoice(
  invoice: ExtractedInvoice,
  processedAt: string = new Date().toISOString(),
  fileName?: string
): void {
  const vendorKey = normalizeVendor(invoice.vendor);
  if (!vendorKey) return;

  const invoiceNumberKey = normalizeInvoiceNumber(invoice.invoiceNumber);
  const totalCents = toCents(invoice.total);
  const invoiceDateKey = normalizeDate(invoice.invoiceDate);

  const canMatchByNumber = invoiceNumberKey !== null;
  const canMatchByTotalDate = totalCents !== null && invoiceDateKey !== null;
  if (!canMatchByNumber && !canMatchByTotalDate) return;

  getStore().push({
    vendor: invoice.vendor,
    invoiceNumber: invoice.invoiceNumber,
    total: invoice.total,
    invoiceDate: invoice.invoiceDate,
    vendorKey,
    invoiceNumberKey,
    totalCents,
    invoiceDateKey,
    processedAt,
    fileName,
  });
}

/** Number of invoices currently held in this server process's session memory. */
export function getSessionInvoiceCount(): number {
  return getStore().length;
}

/** Reset the in-memory session list (useful for unit tests). */
export function clearDuplicateStore(): void {
  const g = globalThis as GlobalWithStore;
  g[GLOBAL_STORE_KEY] = [];
}
