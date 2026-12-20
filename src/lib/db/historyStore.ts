import { db } from "./client";
import { processedInvoices, type ProcessedInvoiceRow } from "./schema";
import { eq, and, desc } from "drizzle-orm";

/**
 * Record a processed invoice into persistent history.
 * This is additive to the existing in-memory duplicateStore — if this fails
 * (e.g. DATABASE_URL not configured, or Supabase free-tier project paused
 * due to inactivity), we log the error and continue rather than failing the
 * whole extraction request. Persistent history is a nice-to-have on top of
 * the core extraction/validation flow, not a dependency of it.
 */
export async function recordInvoiceToHistory(data: {
  vendor: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  total: number | null;
  currency: string | null;
  overallStatus: string;
  flags: string[];
  fileName: string;
}): Promise<void> {
  if (!db) return; // DB not configured — skip silently, already warned at startup
  try {
    await db.insert(processedInvoices).values({
      vendor: data.vendor,
      invoiceNumber: data.invoiceNumber,
      invoiceDate: data.invoiceDate,
      total: data.total !== null ? data.total.toFixed(2) : null,
      currency: data.currency,
      overallStatus: data.overallStatus,
      flags: data.flags,
      fileName: data.fileName,
    });
  } catch (err) {
    console.error("[historyStore] Failed to record invoice to Supabase:", err);
    // Deliberately swallow the error — persistence is best-effort.
  }
}

/**
 * Check persistent history for a possible duplicate, matching the same two
 * strategies as the in-memory duplicateStore:
 *   1. normalized vendor + invoice number
 *   2. vendor + total + invoice date (fallback when invoice number missing)
 * Returns the matched row's file name and match type, or null if no match
 * or if the database is unavailable.
 */
export async function findDuplicateInHistory(data: {
  vendor: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  total: number | null;
}): Promise<{ matchedFileName: string | null; matchType: "vendor_and_number" | "vendor_total_date" } | null> {
  if (!db) return null;
  try {
    if (data.vendor && data.invoiceNumber) {
      const rows: ProcessedInvoiceRow[] = await db
        .select()
        .from(processedInvoices)
        .where(
          and(
            eq(processedInvoices.vendor, data.vendor),
            eq(processedInvoices.invoiceNumber, data.invoiceNumber)
          )
        )
        .orderBy(desc(processedInvoices.processedAt))
        .limit(1);
      if (rows.length > 0) {
        return { matchedFileName: rows[0].fileName, matchType: "vendor_and_number" };
      }
    }

    if (data.vendor && data.total !== null && data.invoiceDate) {
      const rows: ProcessedInvoiceRow[] = await db
        .select()
        .from(processedInvoices)
        .where(
          and(
            eq(processedInvoices.vendor, data.vendor),
            eq(processedInvoices.total, data.total.toFixed(2)),
            eq(processedInvoices.invoiceDate, data.invoiceDate)
          )
        )
        .orderBy(desc(processedInvoices.processedAt))
        .limit(1);
      if (rows.length > 0) {
        return { matchedFileName: rows[0].fileName, matchType: "vendor_total_date" };
      }
    }

    return null;
  } catch (err) {
    console.error("[historyStore] Failed to query Supabase for duplicates:", err);
    return null; // fail open — in-memory check still runs independently
  }
}

/** List processed invoices, newest first, for the /history page. */
export async function listHistory(limit = 100): Promise<ProcessedInvoiceRow[]> {
  if (!db) return [];
  try {
    return await db
      .select()
      .from(processedInvoices)
      .orderBy(desc(processedInvoices.processedAt))
      .limit(limit);
  } catch (err) {
    console.error("[historyStore] Failed to list history from Supabase:", err);
    return [];
  }
}