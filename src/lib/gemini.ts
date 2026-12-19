import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { z } from "zod";
import {
  DEFAULT_GEMINI_MODEL,
  type AllowedMimeType,
  type ExtractedInvoice,
} from "./types";

/**
 * Guard against accidental import from a Client Component.
 * GEMINI_API_KEY must only ever be read on the server.
 */
if (typeof window !== "undefined") {
  throw new Error("src/lib/gemini.ts is server-only and cannot run in the browser.");
}

// ---------------------------------------------------------------------------
// Custom error classes so the API route can return accurate status codes
// ---------------------------------------------------------------------------

export class GeminiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiConfigError";
  }
}

export class GeminiApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiApiError";
  }
}

export class GeminiParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiParseError";
  }
}

// ---------------------------------------------------------------------------
// Extraction prompt & Gemini structured output schema
// ---------------------------------------------------------------------------

const EXTRACTION_PROMPT = `You are a careful accounts-payable data extractor for a city council finance team.
Extract the invoice fields from the attached document and return them strictly as JSON matching the requested schema.

Rules:
1. Extract values EXACTLY as printed on the invoice. Do NOT fix, recalculate, or guess arithmetic — if the printed subtotal, tax, total, or line item totals do not add up, copy the printed numbers faithfully so downstream validation can catch the discrepancy.
2. If a field is missing, blank, or illegible, return null. Never invent values.
3. Dates: extract dates exactly as printed on the invoice — do NOT infer, calculate, shift, or correct them. Convert to YYYY-MM-DD only when the printed format is unambiguous (e.g., 2026-11-12 or 12 Nov 2026); for ambiguous numeric formats like 03/04/2026, copy the printed string verbatim.
4. Numbers: return plain JSON numbers without currency symbols or thousands separators (e.g., 1250.5, not "$1,250.50").
5. Currency: return the 3-letter ISO 4217 code if clear (e.g., GBP, USD, EUR, AUD, CAD, NZD, INR); otherwise copy the printed symbol/code, or null if absent.
6. lineItems: include every billed line item row in order. Return an empty array [] if none are present.`;

const INVOICE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    vendor: {
      type: Type.STRING,
      nullable: true,
      description: "Supplier or vendor legal/trading name.",
    },
    invoiceNumber: {
      type: Type.STRING,
      nullable: true,
      description: "Unique invoice identifier/reference printed on the document.",
    },
    invoiceDate: {
      type: Type.STRING,
      nullable: true,
      description: "Invoice issue date (YYYY-MM-DD if unambiguous).",
    },
    dueDate: {
      type: Type.STRING,
      nullable: true,
      description: "Payment due date (YYYY-MM-DD if unambiguous).",
    },
    lineItems: {
      type: Type.ARRAY,
      description: "Individual billed line items shown on the invoice.",
      items: {
        type: Type.OBJECT,
        properties: {
          description: {
            type: Type.STRING,
            nullable: true,
            description: "Description of goods or services.",
          },
          quantity: {
            type: Type.NUMBER,
            nullable: true,
            description: "Quantity billed.",
          },
          unitPrice: {
            type: Type.NUMBER,
            nullable: true,
            description: "Price per unit.",
          },
          lineTotal: {
            type: Type.NUMBER,
            nullable: true,
            description: "Total printed for this line item.",
          },
        },
        required: ["description", "quantity", "unitPrice", "lineTotal"],
      },
    },
    subtotal: {
      type: Type.NUMBER,
      nullable: true,
      description: "Subtotal before tax, if printed.",
    },
    tax: {
      type: Type.NUMBER,
      nullable: true,
      description: "Tax/VAT/GST amount, if printed.",
    },
    total: {
      type: Type.NUMBER,
      nullable: true,
      description: "Final total amount payable.",
    },
    currency: {
      type: Type.STRING,
      nullable: true,
      description: "Currency code (e.g., GBP, USD, AUD) or printed symbol.",
    },
  },
  required: [
    "vendor",
    "invoiceNumber",
    "invoiceDate",
    "dueDate",
    "lineItems",
    "subtotal",
    "tax",
    "total",
    "currency",
  ],
};

// ---------------------------------------------------------------------------
// Defensive Zod normalization & parsing
// ---------------------------------------------------------------------------

/** Turn blank/whitespace-only strings into null. */
const nullableString = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  });

/** Accept finite numbers or numeric strings (e.g. "1,250.50"); otherwise null. */
const nullableNumber = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((value) => {
    if (typeof value === "number") {
      return Number.isFinite(value) ? value : null;
    }
    if (typeof value === "string") {
      const cleaned = value.trim().replaceAll(",", "");
      if (cleaned.length === 0) return null;
      const parsed = Number(cleaned);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  });

const lineItemSchema = z.object({
  description: nullableString,
  quantity: nullableNumber,
  unitPrice: nullableNumber,
  lineTotal: nullableNumber,
});

const extractedInvoiceSchema = z.object({
  vendor: nullableString,
  invoiceNumber: nullableString,
  invoiceDate: nullableString,
  dueDate: nullableString,
  lineItems: z
    .union([z.array(lineItemSchema), z.null(), z.undefined()])
    .transform((items) => items ?? []),
  subtotal: nullableNumber,
  tax: nullableNumber,
  total: nullableNumber,
  currency: nullableString,
});

/** Strip accidental ```json ... ``` markdown fences around model output. */
function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

/** Parse and validate raw model text into a safe ExtractedInvoice object. */
export function parseInvoiceResponse(rawText: string): ExtractedInvoice {
  const cleaned = stripCodeFences(rawText);
  if (!cleaned) {
    throw new GeminiParseError("Gemini returned an empty response.");
  }

  let json: unknown;
  try {
    json = JSON.parse(cleaned);
  } catch {
    throw new GeminiParseError(
      "Gemini returned malformed JSON that could not be parsed."
    );
  }

  const parsed = extractedInvoiceSchema.safeParse(json);
  if (!parsed.success) {
    throw new GeminiParseError(
      "Gemini response did not match the expected invoice structure."
    );
  }

  return parsed.data;
}

// ---------------------------------------------------------------------------
// Friendly error mapping for common Gemini API failures
// ---------------------------------------------------------------------------

function getUpstreamStatus(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === "number") return status;
  }
  return undefined;
}

function toFriendlyApiError(error: unknown, model: string): GeminiApiError {
  const status = getUpstreamStatus(error);
  const rawMessage = error instanceof Error ? error.message : String(error);
  const lower = rawMessage.toLowerCase();

  if (
    status === 429 ||
    lower.includes("429") ||
    lower.includes("quota") ||
    lower.includes("rate")
  ) {
    return new GeminiApiError(
      `Gemini API rate limit or free-tier quota exceeded (${status ?? 429}). Wait a minute and try again.`
    );
  }
  if (
    status === 401 ||
    status === 403 ||
    lower.includes("401") ||
    lower.includes("403") ||
    lower.includes("api key") ||
    lower.includes("permission")
  ) {
    return new GeminiApiError(
      `Gemini API authentication failed (${status ?? 401}). Check that GEMINI_API_KEY in .env.local is valid.`
    );
  }
  if (
    status === 404 ||
    lower.includes("404") ||
    lower.includes("not found")
  ) {
    return new GeminiApiError(
      `Gemini model "${model}" was not found or is unavailable for this API key (${status ?? 404}). Check GEMINI_MODEL in .env.local.`
    );
  }
  if (
    status === 503 ||
    lower.includes("503") ||
    lower.includes("unavailable") ||
    lower.includes("overloaded") ||
    lower.includes("high demand")
  ) {
    return new GeminiApiError(
      `Gemini API is temporarily overloaded (${status ?? 503}). Please wait a moment and try again.`
    );
  }
  if (lower.includes("timeout") || lower.includes("aborted")) {
    return new GeminiApiError(
      "The request to Gemini timed out. Please try again with a smaller or clearer file."
    );
  }

  return new GeminiApiError(
    status
      ? `Gemini API returned HTTP ${status}. Check server logs for details.`
      : "Failed to extract invoice data from the Gemini API. Please try again."
  );
}

// ---------------------------------------------------------------------------
// Main extraction function
// ---------------------------------------------------------------------------

export interface GeminiExtractionResult {
  invoice: ExtractedInvoice;
  model: string;
}

/**
 * Send an uploaded invoice PDF or image to Gemini and return a parsed,
 * schema-validated ExtractedInvoice.
 */
export async function extractInvoiceWithGemini(
  fileBuffer: Buffer,
  mimeType: AllowedMimeType
): Promise<GeminiExtractionResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    throw new GeminiConfigError(
      "GEMINI_API_KEY is not configured. Copy .env.example to .env.local and add a valid Google AI Studio key."
    );
  }

  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const ai = new GoogleGenAI({ apiKey });

  let responseText: string | undefined;
  try {
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            { text: EXTRACTION_PROMPT },
            {
              inlineData: {
                mimeType,
                data: fileBuffer.toString("base64"),
              },
            },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: INVOICE_RESPONSE_SCHEMA,
        temperature: 0,
      },
    });

    responseText = response.text;
  } catch (error) {
    console.error("[gemini] generateContent failed:", error);
    throw toFriendlyApiError(error, model);
  }

  if (!responseText) {
    throw new GeminiParseError(
      "Gemini did not return any text content for this invoice."
    );
  }

  const invoice = parseInvoiceResponse(responseText);
  return { invoice, model };
}
