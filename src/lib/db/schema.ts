import { pgTable, serial, text, numeric, timestamp, jsonb } from "drizzle-orm/pg-core";
export const processedInvoices = pgTable("processed_invoices", {
  id: serial("id").primaryKey(),
  vendor: text("vendor"),
  invoiceNumber: text("invoice_number"),
  invoiceDate: text("invoice_date"), // stored as printed, not parsed as a Date
  total: numeric("total", { precision: 12, scale: 2 }),
  currency: text("currency"),
  overallStatus: text("overall_status").notNull(), // "ok" | "needs_review" | "possible_duplicate"
  flags: jsonb("flags").$type<string[]>().default([]),
  fileName: text("file_name"),
  processedAt: timestamp("processed_at", { withTimezone: true }).defaultNow().notNull(),
});

export type ProcessedInvoiceRow = typeof processedInvoices.$inferSelect;
export type NewProcessedInvoiceRow = typeof processedInvoices.$inferInsert;