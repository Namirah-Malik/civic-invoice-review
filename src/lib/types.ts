/**
 * Shared types and upload constraints for the civic invoice review prototype.
 * Imported by both server code (API route, Gemini client, validation) and UI components.
 */

export const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;

export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

/** Keep below Vercel's 4.5 MB serverless request body limit. */
export const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024;

/** Default Gemini model when GEMINI_MODEL is not overridden in env. */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

/**
 * Per-field extraction/validation status shown to accounts clerks.
 * - "ok": Extracted and passed validation checks.
 * - "needs_review": Extracted (or partially extracted) but flagged for human verification.
 * - "could_not_extract": Model could not find or parse a value for this field.
 */
export type FieldStatus = "ok" | "needs_review" | "could_not_extract";

/** High-level verdict for the uploaded invoice. */
export type OverallStatus = "ok" | "needs_review" | "possible_duplicate";

/** Machine-readable validation and duplicate-check flag codes. */
export type FlagCode =
  | "missing_required_field"
  | "line_items_mismatch"
  | "totals_mismatch"
  | "line_item_math_mismatch"
  | "possible_duplicate"
  | "extraction_incomplete";

export type InvoiceFieldKey =
  | "vendor"
  | "invoiceNumber"
  | "invoiceDate"
  | "dueDate"
  | "lineItems"
  | "subtotal"
  | "tax"
  | "total"
  | "currency";

/** A single line item extracted from the invoice table. */
export interface LineItem {
  description: string | null;
  quantity: number | null;
  unitPrice: number | null;
  lineTotal: number | null;
}

/** Structured invoice data returned by the extraction model. */
export interface ExtractedInvoice {
  vendor: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  lineItems: LineItem[];
  subtotal: number | null;
  tax: number | null;
  total: number | null;
  currency: string | null;
}

/** Review status and optional explanation for one extracted field. */
export interface FieldReview {
  status: FieldStatus;
  reason?: string;
}

/** Review status and optional explanation for one line item row. */
export interface LineItemReview {
  index: number;
  status: FieldStatus;
  reason?: string;
}

/** A single human-readable warning or blocking flag displayed at the top of the review. */
export interface ReviewFlag {
  code: FlagCode;
  severity: "warning" | "duplicate";
  message: string;
  field?: InvoiceFieldKey;
}

/** Details of a matching entry found in the in-memory session store. */
export interface DuplicateMatch {
  vendor: string | null;
  invoiceNumber: string | null;
  total: number | null;
  invoiceDate: string | null;
  matchedAt: string;
  matchedFileName?: string;
  matchType: "vendor_and_number" | "vendor_total_date";
}

/** Intermediate arithmetic figures so the UI can show transparent math checks. */
export interface MathSummary {
  lineItemsSum: number | null;
  expectedSubtotal: number | null;
  expectedTotal: number | null;
  statedSubtotal: number | null;
  statedTax: number | null;
  statedTotal: number | null;
  taxAssumedZero: boolean;
  tolerance: number;
}

/** Full deterministic validation + duplicate-check result attached to an extracted invoice. */
export interface InvoiceReviewResult {
  overallStatus: OverallStatus;
  fieldStatuses: Record<InvoiceFieldKey, FieldReview>;
  lineItemReviews: LineItemReview[];
  flags: ReviewFlag[];
  duplicateMatch: DuplicateMatch | null;
  mathSummary: MathSummary;
}

/** Metadata about the processed upload (no file contents stored server-side). */
export interface ExtractionMeta {
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  model: string;
  processedAt: string;
}

/** Success response returned by POST /api/extract. */
export interface ExtractApiSuccessResponse {
  invoice: ExtractedInvoice;
  review: InvoiceReviewResult;
  meta: ExtractionMeta;
}

/** Error codes returned by POST /api/extract for graceful client handling. */
export type ExtractApiErrorCode =
  | "invalid_file"
  | "file_too_large"
  | "missing_api_key"
  | "api_error"
  | "parse_error"
  | "server_error";

/** Error response returned by POST /api/extract. */
export interface ExtractApiErrorResponse {
  error: string;
  code: ExtractApiErrorCode;
}
