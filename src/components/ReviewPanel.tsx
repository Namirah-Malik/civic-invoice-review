import type {
  ExtractApiSuccessResponse,
  FieldReview,
  FieldStatus,
  InvoiceFieldKey,
} from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

interface ReviewPanelProps {
  result: ExtractApiSuccessResponse;
  elapsedMs: number | null;
}

function formatMoney(value: number | null, currency: string | null): string {
  if (value === null) return "Not found";
  const formatted = value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency ? `${currency} ${formatted}` : formatted;
}

function fieldSurfaceClass(status: FieldStatus): string {
  switch (status) {
    case "needs_review":
      return "border-amber-400 bg-amber-50/90";
    case "could_not_extract":
      return "border-orange-400 bg-orange-50/90";
    case "ok":
    default:
      return "border-slate-200 bg-white";
  }
}

function bannerStyle(status: ExtractApiSuccessResponse["review"]["overallStatus"]) {
  switch (status) {
    case "possible_duplicate":
      return {
        container: "border-rose-500 bg-rose-50 text-rose-950",
        title: "Possible duplicate detected — hold before paying",
        subtitle:
          "This invoice matches one already processed in the current server session. Compare carefully with the payment system of record before approving.",
      };
    case "needs_review":
      return {
        container: "border-amber-500 bg-amber-50 text-amber-950",
        title: "Human review required before payment",
        subtitle:
          "One or more required fields are missing or arithmetic checks did not reconcile. Check the highlighted items against the source document.",
      };
    case "ok":
    default:
      return {
        container: "border-emerald-500 bg-emerald-50 text-emerald-950",
        title: "All automated checks passed",
        subtitle:
          "Required fields were extracted, line items and totals reconciled within tolerance, and no match was found in this session's duplicate list.",
      };
  }
}

/**
 * Displays the extraction verdict, active flags, per-field status badges,
 * math verification summary, and full line items table.
 */
export function ReviewPanel({ result, elapsedMs }: ReviewPanelProps) {
  const { invoice, review, meta } = result;
  const banner = bannerStyle(review.overallStatus);

  const headerFields: Array<{
    key: Exclude<InvoiceFieldKey, "lineItems">;
    label: string;
    value: string | null;
    isMoney?: boolean;
  }> = [
    { key: "vendor", label: "Vendor name", value: invoice.vendor },
    { key: "invoiceNumber", label: "Invoice number", value: invoice.invoiceNumber },
    { key: "invoiceDate", label: "Invoice date", value: invoice.invoiceDate },
    { key: "dueDate", label: "Due date", value: invoice.dueDate },
    { key: "currency", label: "Currency", value: invoice.currency },
    {
      key: "subtotal",
      label: "Subtotal",
      value: invoice.subtotal !== null ? formatMoney(invoice.subtotal, invoice.currency) : null,
      isMoney: true,
    },
    {
      key: "tax",
      label: "Tax / VAT",
      value: invoice.tax !== null ? formatMoney(invoice.tax, invoice.currency) : null,
      isMoney: true,
    },
    {
      key: "total",
      label: "Total payable",
      value: invoice.total !== null ? formatMoney(invoice.total, invoice.currency) : null,
      isMoney: true,
    },
  ];

  const { mathSummary } = review;

  return (
    <section aria-label="Extracted invoice review" className="space-y-5">
      {/* Overall verdict banner */}
      <div
        role="status"
        className={`rounded-xl border-2 border-l-8 p-5 shadow-sm ${banner.container}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold leading-snug">{banner.title}</h2>
          <StatusBadge status={review.overallStatus} size="lg" />
        </div>
        <p className="mt-1.5 text-sm leading-relaxed opacity-90">{banner.subtitle}</p>

        {review.flags.length > 0 && (
          <ul className="mt-4 space-y-2 border-t border-current/15 pt-3 text-sm">
            {review.flags.map((flag, index) => (
              <li
                key={`${flag.code}-${flag.field ?? "general"}-${index}`}
                className="flex items-start gap-2 rounded-md bg-white/75 px-3 py-2 font-medium text-slate-900"
              >
                <span className="mt-0.5 inline-block h-2 w-2 shrink-0 rounded-full bg-current" aria-hidden="true" />
                <span>{flag.message}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Duplicate-check prototype limitation disclosure */}
      <div className="rounded-lg border border-slate-300 bg-slate-100/90 px-4 py-3 text-xs leading-relaxed text-slate-700">
        <p className="font-semibold text-slate-900">
          Duplicate-check limitation (prototype)
        </p>
        <p className="mt-0.5">
          Duplicates are checked against an <strong>in-memory list for the current server session only</strong>{" "}
          — it resets on server restart and is not shared across serverless instances, so it is{" "}
          <strong>not</strong> a substitute for the council&apos;s payment system of record.
          Each uploaded invoice is recorded immediately upon extraction (even if flagged for review)
          to catch accidental re-uploads right away.
        </p>
      </div>

      {/* Extracted fields grid */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Extracted Invoice Fields
          </h3>
          <p className="text-xs text-slate-600">
            Compare every value below directly against the source document on the left.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
          {headerFields.map((field) => {
            const fieldReview: FieldReview = review.fieldStatuses[field.key];
            const isDuplicateNumber =
              review.duplicateMatch?.matchType === "vendor_and_number" &&
              field.key === "invoiceNumber";
            const badgeStatus = isDuplicateNumber
              ? "possible_duplicate"
              : fieldReview.status;
            const surface = isDuplicateNumber
              ? "border-rose-400 bg-rose-50/90"
              : fieldSurfaceClass(fieldReview.status);

            return (
              <div
                key={field.key}
                className={`rounded-lg border p-3.5 ${surface}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    {field.label}
                  </span>
                  <StatusBadge status={badgeStatus} size="sm" />
                </div>

                <p
                  className={`mt-2 break-words text-base font-semibold ${
                    field.value === null ? "italic text-slate-500" : "text-slate-950"
                  } ${field.isMoney ? "tabular-nums" : ""}`}
                >
                  {field.value ?? "Not found"}
                </p>

                {fieldReview.reason && (
                  <p className="mt-1.5 text-xs font-medium text-slate-800">
                    {fieldReview.reason}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Arithmetic check summary */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Arithmetic Verification
          </h3>
          <span className="text-xs text-slate-600">
            Tolerance: &plusmn;{mathSummary.tolerance.toFixed(2)}
          </span>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-slate-500">Line items sum</dt>
            <dd className="mt-0.5 font-semibold tabular-nums text-slate-900">
              {formatMoney(mathSummary.lineItemsSum, invoice.currency)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Stated subtotal</dt>
            <dd className="mt-0.5 font-semibold tabular-nums text-slate-900">
              {formatMoney(mathSummary.statedSubtotal, invoice.currency)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">
              Tax {mathSummary.taxAssumedZero ? "(assumed 0)" : ""}
            </dt>
            <dd className="mt-0.5 font-semibold tabular-nums text-slate-900">
              {mathSummary.taxAssumedZero
                ? formatMoney(0, invoice.currency)
                : formatMoney(mathSummary.statedTax, invoice.currency)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Expected vs stated total</dt>
            <dd className="mt-0.5 font-semibold tabular-nums text-slate-900">
              {mathSummary.expectedTotal !== null
                ? formatMoney(mathSummary.expectedTotal, invoice.currency)
                : "n/a"}{" "}
              <span className="font-normal text-slate-500">/</span>{" "}
              {formatMoney(mathSummary.statedTotal, invoice.currency)}
            </dd>
          </div>
        </dl>
      </div>

      {/* Line items table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Line Items ({invoice.lineItems.length})
            </h3>
            {review.fieldStatuses.lineItems.reason && (
              <p className="mt-0.5 text-xs font-medium text-amber-900">
                {review.fieldStatuses.lineItems.reason}
              </p>
            )}
          </div>
          <StatusBadge status={review.fieldStatuses.lineItems.status} size="sm" />
        </div>

        {invoice.lineItems.length === 0 ? (
          <p className="p-4 text-sm italic text-slate-600">
            No line items were extracted from this document.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Description</th>
                  <th className="px-3 py-2.5 text-right">Qty</th>
                  <th className="px-3 py-2.5 text-right">Unit price</th>
                  <th className="px-3 py-2.5 text-right">Line total</th>
                  <th className="px-4 py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {invoice.lineItems.map((item, idx) => {
                  const rowReview = review.lineItemReviews[idx];
                  const rowStatus: FieldStatus = rowReview?.status ?? "ok";
                  const rowBg =
                    rowStatus === "needs_review"
                      ? "bg-amber-50"
                      : rowStatus === "could_not_extract"
                        ? "bg-orange-50"
                        : "bg-white";

                  return (
                    <tr key={idx} className={rowBg}>
                      <td className="px-4 py-3 align-top">
                        <p className="font-medium text-slate-900">
                          {item.description ?? (
                            <span className="italic text-slate-500">Not found</span>
                          )}
                        </p>
                        {rowReview?.reason && (
                          <p className="mt-1 text-xs font-medium text-amber-950">
                            {rowReview.reason}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right align-top tabular-nums text-slate-800">
                        {item.quantity ?? "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right align-top tabular-nums text-slate-800">
                        {item.unitPrice !== null
                          ? formatMoney(item.unitPrice, invoice.currency)
                          : "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right align-top font-semibold tabular-nums text-slate-900">
                        {item.lineTotal !== null
                          ? formatMoney(item.lineTotal, invoice.currency)
                          : "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                        <StatusBadge status={rowStatus} size="sm" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Extraction metadata footer */}
      <p className="text-xs text-slate-500">
        Model: <span className="font-mono">{meta.model}</span>
        {elapsedMs !== null && <> &middot; Processed in {(elapsedMs / 1000).toFixed(2)}s</>}
        {" "}&middot; Checked at {new Date(meta.processedAt).toLocaleTimeString()}
      </p>
    </section>
  );
}
