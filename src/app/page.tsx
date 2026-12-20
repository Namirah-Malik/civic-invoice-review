"use client";

import { useEffect, useState } from "react";
import { InvoicePreview } from "@/components/InvoicePreview";
import { InvoiceUpload } from "@/components/InvoiceUpload";
import { ReviewPanel } from "@/components/ReviewPanel";
import type {
  ExtractApiErrorResponse,
  ExtractApiSuccessResponse,
} from "@/lib/types";

type UiState =
  | { phase: "idle" }
  | { phase: "loading"; file: File }
  | { phase: "success"; file: File; result: ExtractApiSuccessResponse; elapsedMs: number }
  | { phase: "error"; file: File; message: string; code?: string };

export default function HomePage() {
  const [state, setState] = useState<UiState>({ phase: "idle" });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const activeFile = state.phase === "idle" ? null : state.file;

  // Create and revoke local browser object URL whenever the selected file changes.
  useEffect(() => {
    if (!activeFile) {
      setPreviewUrl(null);
      return;
    }

    const url = URL.createObjectURL(activeFile);
    setPreviewUrl(url);

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [activeFile]);

  async function processInvoice(file: File) {
    setState({ phase: "loading", file });

    const formData = new FormData();
    formData.append("file", file);

    const startedAt = performance.now();
    try {
      const response = await fetch("/api/extract", {
        method: "POST",
        body: formData,
      });

      const elapsedMs = Math.round(performance.now() - startedAt);
      const rawText = await response.text();

      let payload: unknown = null;
      try {
        payload = JSON.parse(rawText);
      } catch {
        setState({
          phase: "error",
          file,
          message:
            "The server returned an unexpected non-JSON response. Please check server logs and try again.",
          code: "invalid_response",
        });
        return;
      }

      if (!response.ok) {
        const err = payload as Partial<ExtractApiErrorResponse>;
        setState({
          phase: "error",
          file,
          message:
            err.error ||
            `Request failed with HTTP ${response.status}. Please try again.`,
          code: err.code,
        });
        return;
      }

      const data = payload as ExtractApiSuccessResponse;
      if (!data?.invoice || !data?.review || !data?.meta) {
        setState({
          phase: "error",
          file,
          message:
            "The extraction response was incomplete. Please try uploading the invoice again.",
          code: "incomplete_response",
        });
        return;
      }

      setState({ phase: "success", file, result: data, elapsedMs });
    } catch {
      setState({
        phase: "error",
        file,
        message:
          "Could not reach the server. Check your connection and confirm the app is running, then try again.",
        code: "network_error",
      });
    }
  }

  function handleReset() {
    setState({ phase: "idle" });
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="border-b border-slate-200 bg-[#1e3a5f] text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div>
            <h1 className="text-xl font-bold tracking-tight">
              Civic Invoice Review
            </h1>
            <p className="text-sm text-slate-200">
              City Council Accounts Payable &middot; Invoice Extraction &amp; Check Prototype
            </p>
          </div>

                  <div className="flex items-center gap-3">
            <a
              href="/history"
              className="rounded-lg border border-white/30 bg-white/10 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/20"
            >
              View history
            </a>

            {state.phase !== "idle" && (
              <button
                type="button"
                onClick={handleReset}
                className="rounded-lg border border-white/30 bg-white/10 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/20"
              >
                Upload another invoice
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Persistent human-in-the-loop disclaimer */}
      <div className="border-b border-amber-300 bg-amber-50">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-2.5 text-sm font-medium text-amber-950 sm:px-6 lg:px-8">
          <svg className="h-4 w-4 shrink-0 text-amber-700" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path
              fillRule="evenodd"
              d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495ZM10 6a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 6Zm0 8a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
              clipRule="evenodd"
            />
          </svg>
          <span>
            This tool assists human review only — it does{" "}
            <strong>not</strong> approve, reject, or process payments.
          </span>
        </div>
      </div>

      {/* Main workspace */}
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {state.phase === "idle" && (
          <div className="mx-auto max-w-2xl space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Upload an invoice to check
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Fields are extracted on the server and checked for missing required
                values, arithmetic discrepancies, and possible duplicates within
                this session.
              </p>
            </div>

            <InvoiceUpload onFileSelect={processInvoice} />

            <div className="grid grid-cols-1 gap-3 text-xs text-slate-600 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                <p className="font-semibold text-slate-900">1. Required fields</p>
                <p className="mt-1">Flags missing vendor, invoice number, or total.</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                <p className="font-semibold text-slate-900">2. Arithmetic check</p>
                <p className="mt-1">Verifies line items, subtotal, tax, and total (&plusmn;0.05).</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                <p className="font-semibold text-slate-900">3. Session duplicate check</p>
                <p className="mt-1">
                  Checks matches in-memory for this session only (resets on restart).
                </p>
              </div>
            </div>
          </div>
        )}

        {state.phase !== "idle" && (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* Left column: side-by-side invoice preview */}
            <div className="lg:sticky lg:top-6 lg:col-span-6">
              {previewUrl && (
                <InvoicePreview file={state.file} previewUrl={previewUrl} />
              )}
            </div>

            {/* Right column: loading / error / review */}
            <div className="lg:col-span-6">
              {state.phase === "loading" && (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center shadow-sm"
                >
                  <div
                    className="h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-[#1e3a5f]"
                    aria-hidden="true"
                  />
                  <h2 className="mt-5 text-base font-semibold text-slate-900">
                    Extracting invoice details&hellip;
                  </h2>
                  <p className="mt-1.5 max-w-sm text-sm text-slate-600">
                    Sending <span className="font-medium">{state.file.name}</span> for
                    structured extraction and validation. This typically takes a few
                    seconds.
                  </p>
                </div>
              )}

              {state.phase === "error" && (
                <div
                  role="alert"
                  className="space-y-4 rounded-xl border-2 border-rose-400 bg-rose-50 p-6 text-rose-950 shadow-sm"
                >
                  <div>
                    <h2 className="text-lg font-bold">
                      Could not process this invoice
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed">{state.message}</p>
                    {state.code && (
                      <p className="mt-2 font-mono text-xs text-rose-800">
                        Error code: {state.code}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => processInvoice(state.file)}
                      className="rounded-lg bg-[#1e3a5f] px-4 py-2 text-sm font-semibold text-white hover:bg-[#162d4a]"
                    >
                      Retry this file
                    </button>
                    <button
                      type="button"
                      onClick={handleReset}
                      className="rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-semibold text-rose-900 hover:bg-rose-100"
                    >
                      Choose a different file
                    </button>
                  </div>
                </div>
              )}

              {state.phase === "success" && (
                <ReviewPanel result={state.result} elapsedMs={state.elapsedMs} />
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
