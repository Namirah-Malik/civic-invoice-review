"use client";

interface InvoicePreviewProps {
  file: File;
  previewUrl: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Displays the uploaded invoice PDF or image via a local browser object URL
 * so clerks can visually compare every extracted value against the source document.
 */
export function InvoicePreview({ file, previewUrl }: InvoicePreviewProps) {
  const isPdf =
    file.type.toLowerCase() === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf");

  return (
    <section
      aria-label="Original invoice preview"
      className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-slate-900">
            Source Document
          </h2>
          <p className="truncate text-xs text-slate-600">
            {file.name} &middot; {formatBytes(file.size)}
          </p>
        </div>

        <a
          href={previewUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          Open in new tab
        </a>
      </div>

      <div className="bg-slate-200/70">
        {isPdf ? (
          <object
            data={previewUrl}
            type="application/pdf"
            aria-label={`PDF preview of ${file.name}`}
            className="h-[68vh] min-h-[520px] w-full bg-white"
          >
            <iframe
              src={previewUrl}
              title={`PDF preview of ${file.name}`}
              className="h-[68vh] min-h-[520px] w-full border-0 bg-white"
            />
            <div className="flex flex-col items-center justify-center gap-2 p-8 text-center text-sm text-slate-700">
              <p>Inline PDF preview is not available in this browser.</p>
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#1e3a5f] underline"
              >
                Open {file.name} in a new tab
              </a>
            </div>
          </object>
        ) : (
          <div className="flex max-h-[72vh] min-h-[420px] items-start justify-center overflow-auto p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt={`Uploaded invoice ${file.name}`}
              className="h-auto max-w-full rounded border border-slate-300 bg-white object-contain shadow-sm"
            />
          </div>
        )}
      </div>
    </section>
  );
}
