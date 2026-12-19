"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { ALLOWED_MIME_TYPES, MAX_FILE_SIZE_BYTES } from "@/lib/types";

interface InvoiceUploadProps {
  onFileSelect: (file: File) => void;
  disabled?: boolean;
}

const EXTENSION_TO_MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
};

function validateClientFile(file: File): string | null {
  if (file.size === 0) {
    return "The selected file is empty. Please choose a valid PDF, JPG, or PNG invoice.";
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    const maxMb = (MAX_FILE_SIZE_BYTES / (1024 * 1024)).toFixed(0);
    const actualMb = (file.size / (1024 * 1024)).toFixed(2);
    return `File is too large (${actualMb} MB). Maximum allowed size is ${maxMb} MB.`;
  }

  const declaredMime = file.type.toLowerCase();
  const extIndex = file.name.lastIndexOf(".");
  const ext = extIndex >= 0 ? file.name.slice(extIndex).toLowerCase() : "";
  const effectiveMime = declaredMime || EXTENSION_TO_MIME[ext] || "";

  if (!(ALLOWED_MIME_TYPES as readonly string[]).includes(effectiveMime)) {
    return `Unsupported file type "${file.type || ext || "unknown"}". Please upload a PDF, JPG, or PNG file.`;
  }

  return null;
}

/**
 * Drag-and-drop and click-to-browse uploader with client-side validation
 * matching the server's MIME type and 4 MB size limits.
 */
export function InvoiceUpload({ onFileSelect, disabled = false }: InvoiceUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);

  function handleCandidate(file: File | undefined) {
    if (!file || disabled) return;

    const validationError = validateClientFile(file);
    if (validationError) {
      setClientError(validationError);
      return;
    }

    setClientError(null);
    onFileSelect(file);
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    handleCandidate(file);
    // Reset value so re-selecting the exact same file triggers onChange again.
    event.target.value = "";
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!disabled) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    handleCandidate(file);
  }

  const maxMb = (MAX_FILE_SIZE_BYTES / (1024 * 1024)).toFixed(0);

  return (
    <div className="space-y-3">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        aria-label="Upload an invoice PDF, JPG, or PNG"
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(event) => {
          if (!disabled && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors focus:outline-none focus:ring-2 focus:ring-[#1e3a5f] focus:ring-offset-2 ${
          disabled
            ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
            : isDragging
              ? "cursor-pointer border-[#1e3a5f] bg-slate-100 text-slate-900"
              : "cursor-pointer border-slate-300 bg-white text-slate-700 hover:border-[#1e3a5f] hover:bg-slate-50"
        }`}
      >
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#1e3a5f]/10 text-[#1e3a5f]">
          <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"
            />
          </svg>
        </div>

        <p className="text-base font-semibold text-slate-900">
          Drop a supplier invoice here, or{" "}
          <span className="text-[#1e3a5f] underline underline-offset-2">
            browse files
          </span>
        </p>
        <p className="mt-1.5 text-sm text-slate-600">
          Accepted formats: PDF, JPG, PNG &middot; Maximum size: {maxMb} MB
        </p>
        <p className="mt-3 text-xs font-medium text-amber-800">
          Prototype only: please upload synthetic or non-sensitive sample invoices.
        </p>

        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          onChange={handleInputChange}
          disabled={disabled}
          className="hidden"
        />
      </div>

      {clientError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-950"
        >
          <svg className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path
              fillRule="evenodd"
              d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm-.75-5.25a.75.75 0 0 1 1.5 0v.01a.75.75 0 0 1-1.5 0v-.01ZM10 6a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 6Z"
              clipRule="evenodd"
            />
          </svg>
          <div>
            <p className="font-semibold">File could not be uploaded</p>
            <p>{clientError}</p>
          </div>
        </div>
      )}
    </div>
  );
}
