import type {
  DuplicateMatch,
  ExtractedInvoice,
  FieldReview,
  InvoiceFieldKey,
  InvoiceReviewResult,
  LineItemReview,
  OverallStatus,
  ReviewFlag,
} from "./types";

/** Rounding tolerance in currency units (e.g., ±0.05 = 5 cents / 5 pence). */
export const MATH_TOLERANCE = 0.05;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatAmount(value: number, currency: string | null): string {
  const fixed = value.toFixed(2);
  return currency ? `${currency} ${fixed}` : fixed;
}

function isNonEmptyString(value: string | null): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNumber(value: number | null): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Pure, deterministic validation of an extracted invoice.
 *
 * Checks performed:
 * 1. Required fields: vendor, invoiceNumber, total
 * 2. Per-line-item math: quantity × unitPrice ≈ lineTotal (±MATH_TOLERANCE)
 * 3. Sum of line items vs subtotal (or vs total when subtotal is absent, treating missing tax as 0)
 * 4. Subtotal + tax (missing tax treated as 0) vs stated total (±MATH_TOLERANCE)
 * 5. Optional duplicate match supplied by duplicateStore.ts
 */
export function validateInvoice(
  invoice: ExtractedInvoice,
  duplicateMatch: DuplicateMatch | null = null
): InvoiceReviewResult {
  const flags: ReviewFlag[] = [];

  // Default statuses — overwritten below if missing or flagged.
  const fieldStatuses: Record<InvoiceFieldKey, FieldReview> = {
    vendor: { status: "ok" },
    invoiceNumber: { status: "ok" },
    invoiceDate: { status: "ok" },
    dueDate: { status: "ok" },
    lineItems: { status: "ok" },
    subtotal: { status: "ok" },
    tax: { status: "ok" },
    total: { status: "ok" },
    currency: { status: "ok" },
  };

  // -------------------------------------------------------------------------
  // 1. Required-field checks (vendor, invoiceNumber, total)
  // -------------------------------------------------------------------------
  if (!isNonEmptyString(invoice.vendor)) {
    fieldStatuses.vendor = {
      status: "could_not_extract",
      reason: "Vendor name is required but could not be extracted.",
    };
    flags.push({
      code: "missing_required_field",
      severity: "warning",
      field: "vendor",
      message: "Missing required field: vendor name.",
    });
  }

  if (!isNonEmptyString(invoice.invoiceNumber)) {
    fieldStatuses.invoiceNumber = {
      status: "could_not_extract",
      reason: "Invoice number is required but could not be extracted.",
    };
    flags.push({
      code: "missing_required_field",
      severity: "warning",
      field: "invoiceNumber",
      message: "Missing required field: invoice number.",
    });
  }

  if (!isFiniteNumber(invoice.total)) {
    fieldStatuses.total = {
      status: "could_not_extract",
      reason: "Total amount is required but could not be extracted.",
    };
    flags.push({
      code: "missing_required_field",
      severity: "warning",
      field: "total",
      message: "Missing required field: total amount.",
    });
  }

  // Informational statuses for non-required fields
  if (!isNonEmptyString(invoice.invoiceDate)) {
    fieldStatuses.invoiceDate = {
      status: "could_not_extract",
      reason: "Invoice date was not found on the document.",
    };
  }
  if (!isNonEmptyString(invoice.dueDate)) {
    fieldStatuses.dueDate = {
      status: "could_not_extract",
      reason: "Due date was not found on the document.",
    };
  }
  if (!isNonEmptyString(invoice.currency)) {
    fieldStatuses.currency = {
      status: "could_not_extract",
      reason: "Currency was not found on the document.",
    };
  }
  if (!isFiniteNumber(invoice.subtotal)) {
    fieldStatuses.subtotal = {
      status: "could_not_extract",
      reason: "Subtotal was not printed separately on the document.",
    };
  }

  const taxAssumedZero = !isFiniteNumber(invoice.tax);
  if (taxAssumedZero) {
    fieldStatuses.tax = {
      status: "could_not_extract",
      reason: "Tax/VAT not printed; treated as 0.00 for math checks.",
    };
  }

  // -------------------------------------------------------------------------
  // 2. Per-line-item validation & sum calculation
  // -------------------------------------------------------------------------
  const lineItemReviews: LineItemReview[] = [];
  let lineItemsSumRaw = 0;
  let numericLineTotalCount = 0;
  let missingLineTotalCount = 0;
  let anyLineItemFlagged = false;

  if (invoice.lineItems.length === 0) {
    fieldStatuses.lineItems = {
      status: "could_not_extract",
      reason: "No line items were extracted from the invoice.",
    };
    flags.push({
      code: "extraction_incomplete",
      severity: "warning",
      field: "lineItems",
      message: "No line items were extracted — verify the invoice manually.",
    });
  } else {
    invoice.lineItems.forEach((item, index) => {
      const lineTotal = item.lineTotal;
      const quantity = item.quantity;
      const unitPrice = item.unitPrice;

      if (isFiniteNumber(lineTotal)) {
        lineItemsSumRaw += lineTotal;
        numericLineTotalCount += 1;
      } else {
        missingLineTotalCount += 1;
      }

      if (
        isFiniteNumber(quantity) &&
        isFiniteNumber(unitPrice) &&
        isFiniteNumber(lineTotal)
      ) {
        const expectedLineTotal = round2(quantity * unitPrice);
        const diff = Math.abs(expectedLineTotal - lineTotal);
        if (diff > MATH_TOLERANCE) {
          anyLineItemFlagged = true;
          const label = item.description ?? `Line item ${index + 1}`;
          const reason = `Qty (${quantity}) × unit price (${formatAmount(unitPrice, invoice.currency)}) = ${formatAmount(expectedLineTotal, invoice.currency)}, but printed line total is ${formatAmount(lineTotal, invoice.currency)}.`;
          lineItemReviews.push({
            index,
            status: "needs_review",
            reason,
          });
          flags.push({
            code: "line_item_math_mismatch",
            severity: "warning",
            field: "lineItems",
            message: `${label}: ${reason}`,
          });
          return;
        }
        lineItemReviews.push({ index, status: "ok" });
        return;
      }

      // Incomplete line item (e.g., flat fee without qty/unitPrice is common, so only warn if total is missing).
      if (!isFiniteNumber(lineTotal)) {
        anyLineItemFlagged = true;
        lineItemReviews.push({
          index,
          status: "could_not_extract",
          reason: "Line total could not be extracted.",
        });
      } else {
        lineItemReviews.push({ index, status: "ok" });
      }
    });

    if (anyLineItemFlagged) {
      fieldStatuses.lineItems = {
        status: "needs_review",
        reason:
          missingLineTotalCount > 0
            ? `${missingLineTotalCount} line item(s) are missing a line total.`
            : "One or more line items do not match qty × unit price.",
      };
    }
  }

  const lineItemsSum =
    numericLineTotalCount > 0 && missingLineTotalCount === 0
      ? round2(lineItemsSumRaw)
      : null;

  const effectiveTax = isFiniteNumber(invoice.tax) ? invoice.tax : 0;

  // -------------------------------------------------------------------------
  // 3. Line-items sum vs subtotal (or total if subtotal is absent)
  // -------------------------------------------------------------------------
  let expectedSubtotal: number | null = null;
  let expectedTotal: number | null = null;

  if (lineItemsSum !== null) {
    expectedSubtotal = lineItemsSum;

    if (isFiniteNumber(invoice.subtotal)) {
      const diff = Math.abs(lineItemsSum - invoice.subtotal);
      if (diff > MATH_TOLERANCE) {
        const message = `Line items sum to ${formatAmount(lineItemsSum, invoice.currency)}, but stated subtotal is ${formatAmount(invoice.subtotal, invoice.currency)} (difference: ${formatAmount(diff, invoice.currency)}).`;
        fieldStatuses.lineItems = { status: "needs_review", reason: message };
        fieldStatuses.subtotal = { status: "needs_review", reason: message };
        flags.push({
          code: "line_items_mismatch",
          severity: "warning",
          field: "subtotal",
          message,
        });
      }
    } else if (isFiniteNumber(invoice.total)) {
      // No subtotal printed — compare line items + tax directly against total.
      expectedTotal = round2(lineItemsSum + effectiveTax);
      const diff = Math.abs(expectedTotal - invoice.total);
      if (diff > MATH_TOLERANCE) {
        const taxNote = taxAssumedZero ? " (missing tax treated as 0.00)" : ` + tax ${formatAmount(effectiveTax, invoice.currency)}`;
        const message = `Line items (${formatAmount(lineItemsSum, invoice.currency)})${taxNote} = ${formatAmount(expectedTotal, invoice.currency)}, but stated total is ${formatAmount(invoice.total, invoice.currency)} (difference: ${formatAmount(diff, invoice.currency)}).`;
        fieldStatuses.lineItems = { status: "needs_review", reason: message };
        fieldStatuses.total = { status: "needs_review", reason: message };
        flags.push({
          code: "line_items_mismatch",
          severity: "warning",
          field: "total",
          message,
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // 4. Subtotal + tax (missing tax = 0) vs stated total
  // -------------------------------------------------------------------------
  if (isFiniteNumber(invoice.subtotal) && isFiniteNumber(invoice.total)) {
    expectedTotal = round2(invoice.subtotal + effectiveTax);
    const diff = Math.abs(expectedTotal - invoice.total);
    if (diff > MATH_TOLERANCE) {
      const taxLabel = taxAssumedZero
        ? "0.00 (no tax printed)"
        : formatAmount(effectiveTax, invoice.currency);
      const message = `Subtotal (${formatAmount(invoice.subtotal, invoice.currency)}) + tax (${taxLabel}) = ${formatAmount(expectedTotal, invoice.currency)}, but stated total is ${formatAmount(invoice.total, invoice.currency)} (difference: ${formatAmount(diff, invoice.currency)}).`;
      fieldStatuses.total = { status: "needs_review", reason: message };
      if (fieldStatuses.subtotal.status === "ok") {
        fieldStatuses.subtotal = { status: "needs_review", reason: message };
      }
      flags.push({
        code: "totals_mismatch",
        severity: "warning",
        field: "total",
        message,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 5. Duplicate check flag
  // -------------------------------------------------------------------------
  if (duplicateMatch) {
    const matchedRef = duplicateMatch.matchedFileName
      ? ` (${duplicateMatch.matchedFileName})`
      : "";
    const reasonText =
      duplicateMatch.matchType === "vendor_and_number"
        ? `Possible duplicate: same vendor ("${duplicateMatch.vendor}") and invoice number ("${duplicateMatch.invoiceNumber}") already processed in this session${matchedRef}.`
        : `Possible duplicate: same vendor ("${duplicateMatch.vendor}"), total (${duplicateMatch.total !== null ? formatAmount(duplicateMatch.total, invoice.currency) : "unknown"}), and invoice date (${duplicateMatch.invoiceDate ?? "unknown"}) already processed in this session${matchedRef}.`;

    flags.push({
      code: "possible_duplicate",
      severity: "duplicate",
      field:
        duplicateMatch.matchType === "vendor_and_number"
          ? "invoiceNumber"
          : "total",
      message: reasonText,
    });

    if (duplicateMatch.matchType === "vendor_and_number") {
      fieldStatuses.invoiceNumber = {
        status: "needs_review",
        reason: "Matches an invoice number already seen for this vendor in this session.",
      };
    }
  }

  // -------------------------------------------------------------------------
  // Overall verdict (duplicate takes highest precedence)
  // -------------------------------------------------------------------------
  let overallStatus: OverallStatus = "ok";
  if (duplicateMatch) {
    overallStatus = "possible_duplicate";
  } else if (flags.length > 0) {
    overallStatus = "needs_review";
  }

  return {
    overallStatus,
    fieldStatuses,
    lineItemReviews,
    flags,
    duplicateMatch,
    mathSummary: {
      lineItemsSum,
      expectedSubtotal,
      expectedTotal,
      statedSubtotal: invoice.subtotal,
      statedTax: invoice.tax,
      statedTotal: invoice.total,
      taxAssumedZero,
      tolerance: MATH_TOLERANCE,
    },
  };
}
