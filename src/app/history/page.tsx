import { listHistory } from "@/lib/db/historyStore";

export const dynamic = "force-dynamic"; // always fetch fresh, never cache this page

function StatusPill({ status }: { status: string }) {
  const styles: Record<string, string> = {
    ok: "bg-emerald-50 text-emerald-700 border-emerald-200",
    needs_review: "bg-amber-50 text-amber-800 border-amber-200",
    possible_duplicate: "bg-rose-50 text-rose-800 border-rose-200",
  };
  const labels: Record<string, string> = {
    ok: "OK",
    needs_review: "Needs review",
    possible_duplicate: "Possible duplicate",
  };
  const cls = styles[status] ?? "bg-gray-50 text-gray-700 border-gray-200";
  return (
    <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      {labels[status] ?? status}
    </span>
  );
}

export default async function HistoryPage() {
  const rows = await listHistory(100);

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <h1 className="text-2xl font-bold text-gray-900">Processed Invoice History</h1>
      <p className="mt-1 text-sm text-gray-600">
        Read-only record of previously processed invoices, for reference only. This is
        not a payment ledger and does not represent approval or payment status.
      </p>

      <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        <strong>Known limitation:</strong> this page has no access control in the
        current prototype. In a production deployment, this would require
        authentication before deployment to real users.
      </div>

      {rows.length === 0 ? (
        <p className="mt-8 text-sm text-gray-500">
          No history yet — either no invoices have been processed, or persistent
          history is not configured (DATABASE_URL missing).
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-lg border border-gray-200">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-2 text-left font-semibold text-gray-700">Processed</th>
                <th className="px-4 py-2 text-left font-semibold text-gray-700">Vendor</th>
                <th className="px-4 py-2 text-left font-semibold text-gray-700">Invoice #</th>
                <th className="px-4 py-2 text-left font-semibold text-gray-700">Date</th>
                <th className="px-4 py-2 text-right font-semibold text-gray-700">Total</th>
                <th className="px-4 py-2 text-left font-semibold text-gray-700">Status</th>
                <th className="px-4 py-2 text-left font-semibold text-gray-700">File</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-2 text-gray-600 whitespace-nowrap">
                    {new Date(row.processedAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2 text-gray-900">{row.vendor ?? "—"}</td>
                  <td className="px-4 py-2 text-gray-900">{row.invoiceNumber ?? "—"}</td>
                  <td className="px-4 py-2 text-gray-600">{row.invoiceDate ?? "—"}</td>
                  <td className="px-4 py-2 text-right text-gray-900">
                    {row.total ? `${row.currency ?? ""} ${row.total}` : "—"}
                  </td>
                  <td className="px-4 py-2">
                    <StatusPill status={row.overallStatus} />
                  </td>
                  <td className="px-4 py-2 text-gray-500">{row.fileName ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}