import { NextResponse } from "next/server";
import { findDuplicate, recordInvoice } from "@/lib/duplicateStore";
import { findDuplicateInHistory, recordInvoiceToHistory } from "@/lib/db/historyStore";
import {
  extractInvoiceWithGemini,
  GeminiApiError,
  GeminiConfigError,
  GeminiParseError,
} from "@/lib/gemini";
import {
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
  type AllowedMimeType,
  type ExtractApiErrorCode,
  type ExtractApiErrorResponse,
  type ExtractApiSuccessResponse,
} from "@/lib/types";
import { validateInvoice } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 60;

function jsonError(
  error: string,
  code: ExtractApiErrorCode,
  status: number
): NextResponse<ExtractApiErrorResponse> {
  return NextResponse.json({ error, code }, { status });
}

function isAllowedMimeType(value: string): value is AllowedMimeType {
  return (ALLOWED_MIME_TYPES as readonly string[]).includes(value);
}

/**
 * Basic magic-byte check so renamed non-PDF/image files are rejected early.
 */
function matchesMagicBytes(buffer: Buffer, mimeType: AllowedMimeType): boolean {
  if (buffer.length < 4) return false;

  if (mimeType === "application/pdf") {
    // "%PDF"
    return (
      buffer[0] === 0x25 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x44 &&
      buffer[3] === 0x46
    );
  }

  if (mimeType === "image/jpeg") {
    // FF D8 FF
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimeType === "image/png") {
    // 89 50 4E 47 0D 0A 1A 0A
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  return false;
}

/**
 * POST /api/extract
 * Accepts multipart/form-data with a single "file" field (PDF, JPG, or PNG, <= 4 MB).
 * Extracts structured invoice JSON via Gemini (server-side only), runs deterministic
 * validation + duplicate checks (in-memory session store AND persistent Supabase
 * history), and records the invoice in both stores.
 */
export async function POST(request: Request) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonError(
      "Invalid request body. Send multipart/form-data with a 'file' field.",
      "invalid_file",
      400
    );
  }

  const uploaded = formData.get("file");
  if (!(uploaded instanceof File)) {
    return jsonError(
      "No file provided. Please attach a PDF, JPG, or PNG invoice in the 'file' field.",
      "invalid_file",
      400
    );
  }

  if (uploaded.size === 0) {
    return jsonError("The uploaded file is empty.", "invalid_file", 400);
  }

  if (uploaded.size > MAX_FILE_SIZE_BYTES) {
    const maxMb = (MAX_FILE_SIZE_BYTES / (1024 * 1024)).toFixed(0);
    return jsonError(
      `File is too large (${(uploaded.size / (1024 * 1024)).toFixed(2)} MB). Maximum allowed size is ${maxMb} MB.`,
      "file_too_large",
      413
    );
  }

  const mimeType = uploaded.type.toLowerCase();
  if (!isAllowedMimeType(mimeType)) {
    return jsonError(
      `Unsupported file type "${uploaded.type || "unknown"}". Upload a PDF, JPG, or PNG file.`,
      "invalid_file",
      400
    );
  }

  const fileBuffer = Buffer.from(await uploaded.arrayBuffer());
  if (!matchesMagicBytes(fileBuffer, mimeType)) {
    return jsonError(
      "File contents do not match its declared type. Please upload a valid PDF, JPG, or PNG invoice.",
      "invalid_file",
      400
    );
  }

  try {
    const { invoice, model } = await extractInvoiceWithGemini(
      fileBuffer,
      mimeType
    );

    const processedAt = new Date().toISOString();

    // Check both the fast in-memory (current session) store and the
    // persistent Supabase history (survives restarts / other sessions).
    // Either one finding a match is enough to flag it. Skip the Supabase
    // lookup if the in-memory store already found a match, to save a
    // round-trip.
    const inMemoryMatch = findDuplicate(invoice);
    const historyMatch = inMemoryMatch
      ? null
      : await findDuplicateInHistory({
          vendor: invoice.vendor,
          invoiceNumber: invoice.invoiceNumber,
          invoiceDate: invoice.invoiceDate,
          total: invoice.total,
        });
    const duplicateMatch = inMemoryMatch ?? historyMatch;

    const review = validateInvoice(invoice, duplicateMatch);

    recordInvoice(invoice, processedAt, uploaded.name);
    // Best-effort: failures here are caught and logged internally in
    // historyStore.ts and never throw, so a Supabase outage or missing
    // DATABASE_URL cannot break the core extraction/validation response.
    // Persistent history is additive, not a dependency of the main flow.
    await recordInvoiceToHistory({
      vendor: invoice.vendor,
      invoiceNumber: invoice.invoiceNumber,
      invoiceDate: invoice.invoiceDate,
      total: invoice.total,
      currency: invoice.currency,
      overallStatus: review.overallStatus,
      flags: review.flags ?? [],
      fileName: uploaded.name,
    });

    const payload: ExtractApiSuccessResponse = {
      invoice,
      review,
      meta: {
        fileName: uploaded.name,
        mimeType,
        fileSizeBytes: uploaded.size,
        model,
        processedAt,
      },
    };

    return NextResponse.json(payload, { status: 200 });
  } catch (error) {
    if (error instanceof GeminiConfigError) {
      return jsonError(error.message, "missing_api_key", 500);
    }
    if (error instanceof GeminiParseError) {
      return jsonError(error.message, "parse_error", 502);
    }
    if (error instanceof GeminiApiError) {
      return jsonError(error.message, "api_error", 502);
    }

    console.error("[api/extract] Unexpected error:", error);
    return jsonError(
      "An unexpected server error occurred while processing the invoice.",
      "server_error",
      500
    );
  }
}