# Civic Invoice Review: [my name]

A single-page prototype for a city council accounts-payable team. Clerks upload a supplier invoice (PDF, JPG, or PNG), compare the original document side by side with AI-extracted structured fields, and see clear, high-visibility flags for missing required fields, arithmetic mismatches, and possible duplicates.

> **Important:** This tool assists human review only. It does **not** approve, reject, or process payments, and it is **not** a substitute for the council's real payment system of record. All sample invoices in this repository are synthetic.

---

## The problem, in my words

Council accounts staff currently retype supplier invoices from PDFs and scans into the payment system by hand. Manual rekeying is slow and error-prone — and last month an invoice was paid twice.

The goal here is **not** to automate payment approval or blindly trust an LLM with public funds. The goal is to build a small, transparent review aid that:
- takes the repetitive typing out of reading an invoice,
- puts the original PDF/image right next to the extracted fields so a clerk can verify quickly, and
- flags anything risky (missing key fields, numbers that don't add up, or potential duplicates) in a way that's impossible to miss.

---

## Questions I asked (and the answers), and questions I'd still ask

### Questions resolved before and during the build
1. **Which Gemini model should we use?**
   The initial brief mentioned `gemini-2.0-flash`, which Google deprecated and shut down on June 1, 2026. We first moved to `gemini-3.8-flash` (configured via `GEMINI_MODEL`), then ran a timed 5-PDF benchmark against `gemini-3.5-flash-lite` after observing a 63.7 s latency spike. `gemini-3.5-flash-lite` matched 5/5 accuracy at 12.7× faster median latency (1.63 s vs 20.7 s), so we locked it in as the project default.
2. **How should duplicate detection work without a database?**
   An in-memory session store attached to `globalThis` (so it survives Next.js dev hot reloads in a single Node process). Matches on normalized `vendor + invoiceNumber`, with a conservative fallback on `vendor + total + invoiceDate` for invoices missing an invoice number. Its ephemeral limitation is stated explicitly both here and inside the UI.
3. **Should invoices be recorded into the duplicate store immediately or only on approval?**
   Immediately upon extraction — there is no approval button in this prototype, and recording immediately catches accidental re-uploads even before a clerk finishes reviewing the first copy.
4. **How should tax-exempt or subtotal-free invoices be handled?**
   Missing `tax` is treated as `0.00` for math checks rather than forcing a review flag; if `subtotal` is absent, line items + tax are compared directly against `total`.
5. **What rounding tolerance applies?**
   `±0.05` currency units (5 cents / 5 pence) to accommodate minor rounding differences without letting real errors slip through.

### Questions I'd still ask the council team before moving beyond prototype
- Which accounting/ERP system is the system of record, and what unique supplier IDs exist (instead of free-text vendor names)?
- What are the exact duplicate-blocking rules — e.g., how do you distinguish legitimate recurring same-amount invoices or credit notes from duplicates?
- Do invoices arrive in batches via email/scanner folders, or individually via upload?
- What is the council's data-retention, privacy, and AI-processing policy (free-tier consumer APIs must **not** receive real supplier/bank data)?
- How should multi-page invoices, multiple tax rates (e.g. mixed 0% / 20% VAT), discounts, shipping lines, and non-English invoices be handled?
- What SLA/review workflow is expected for flagged invoices (audit trail, approval sign-off, escalation roles)?

---

## Assumptions I made

- **No vendor master list:** Vendor matching uses normalized free-text names (lowercased, stripped of punctuation/extra spaces), not supplier IDs or tax/VAT numbers.
- **English-language, single-currency invoices:** Extraction handles whatever currency symbol/code appears on the invoice without currency conversion.
- **Supported formats and size limit:** PDF, JPG, and PNG only, capped at **4 MB** (both client- and server-side) to stay safely under Vercel's 4.5 MB serverless request payload limit. Server also checks file magic bytes so renamed non-PDF/image files are rejected.
- **Arithmetic tolerance:** `±0.05` currency units for `qty × unitPrice ≈ lineTotal`, `sum(lineItems) ≈ subtotal` (or `total`), and `subtotal + tax ≈ total`.
- **No persistence, auth, or payment integration:** Strictly prototype scope. No database, login, edit-and-save workflow, CSV export, or ERP webhook.
- **Synthetic data only:** Generated invoices use fictional supplier names, addresses, and bank details. No real council data was used or uploaded.
- **Native browser previews:** Uses a browser object URL (`<object>` / `<iframe>` for PDFs, `<img>` for JPG/PNG) rather than bundling `pdf.js`.

---

## What I built and how to run it

### Tech Stack
- **Next.js 16** (App Router, TypeScript) & **React 19**
- **Tailwind CSS v4**
- **`@google/genai`** (server-side API route only — `GEMINI_API_KEY` is never exposed to the browser)
- **`zod`** (defensive runtime normalization/validation of model JSON output)
- **`pdf-lib`** (`devDependency` used only by `scripts/generate-test-invoices.mjs`)

### Project Structure
```text
civic-invoice-review/
├── .env.example                 # GEMINI_API_KEY + GEMINI_MODEL template & AI Studio steps
├── scripts/
│   ├── generate-test-invoices.mjs  # Generates 5 synthetic test PDFs in test-invoices/
│   └── test-extract.mjs            # Sequential API smoke test with delay & timing summary
└── src/
    ├── app/
    │   ├── layout.tsx           # Root layout & metadata
    │   ├── globals.css          # Tailwind v4 styles
    │   ├── page.tsx             # Single-page UI (upload, preview, loading, error, review)
    │   └── api/extract/route.ts # Server-only POST route (validate file -> Gemini -> check)
    ├── components/
    │   ├── InvoiceUpload.tsx    # Drag-and-drop/browse uploader with client-side validation
    │   ├── InvoicePreview.tsx   # Side-by-side PDF/image preview via local object URL
    │   ├── ReviewPanel.tsx      # Verdict banner, flags, fields, math summary, line items
    │   └── StatusBadge.tsx      # High-visibility OK / Needs review / Duplicate / Missing badges
    └── lib/
        ├── types.ts             # Shared types & upload constants
        ├── gemini.ts            # Server-only Gemini client, prompt, JSON schema, Zod parser
        ├── validation.ts        # Pure deterministic required-field & math validation
        └── duplicateStore.ts    # In-memory session duplicate store (globalThis)
```

### Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Get a free Gemini API key (Google AI Studio):**
   - Sign in at [Google AI Studio](https://aistudio.google.com/).
   - Click **Get API key** → **Create API key** (no credit card required on the free tier).
   - Free-tier keys are subject to per-minute/per-day rate limits; do **not** upload real or sensitive council invoices on the free tier.

3. **Configure environment variables:**
   ```bash
   # PowerShell
   Copy-Item .env.example .env.local

   # macOS / Linux
   cp .env.example .env.local
   ```
   Open `.env.local` and set:
   ```env
   GEMINI_API_KEY=your_real_key_here
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```

4. **Run the app locally:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

5. *(Optional)* **Generate synthetic test invoices and run the API smoke test** (with `npm run dev` running in another terminal):
   ```bash
   npm run generate-test-invoices
   npm run test-extract
   ```

### Model Choice & Benchmark (`gemini-3.8-flash` vs `gemini-3.5-flash-lite`)

During Stage 2 verification, we tested both models on the exact same 5 synthetic PDFs with a 4-second delay between requests (`scripts/test-extract.mjs`):

| Test Invoice | `gemini-3.8-flash` | `gemini-3.5-flash-lite` | Extraction Accuracy |
| --- | --- | --- | --- |
| `01-clean.pdf` | 23.3 s | **3.18 s** | 5/5 exact on both |
| `02-math-mismatch.pdf` | 20.7 s | **1.80 s** | Both preserved wrong printed total (`813.6`) |
| `03-missing-invoice-number.pdf` | 20.2 s | **1.46 s** | Both returned `invoiceNumber: null` |
| `04-messy.pdf` (watermark + clutter) | 12.2 s | **1.33 s** | 5/5 exact on both |
| `05-duplicate-of-01.pdf` | **63.7 s** | **1.63 s** | 5/5 exact on both |
| **Median** | **20.7 s** | **1.63 s** (~12.7× faster) | **5/5 vs 5/5** |

Why the gap? `gemini-3.8-flash` defaults to `MEDIUM` thinking (`MINIMAL` is unsupported), which is unnecessary overhead for structured extraction and pushed one 2.6 KB PDF to **63.7 s** — exceeding Vercel Hobby's **60-second serverless function timeout** (`maxDuration = 60`). `gemini-3.5-flash-lite` defaults to `MINIMAL` thinking and gave identical accuracy at **1.63 s median**, so it was locked in as the default.

> **Free-tier latency note:** Even with a fast model, free-tier API endpoints experience occasional throttling and tail-latency spikes (an earlier unspaced back-to-back run hit a transient `502` on `02-math-mismatch.pdf`). A production deployment would need either an async/background job queue, retries with backoff, or a paid tier with guaranteed throughput and longer timeouts.

### Known Limitations

- **In-memory duplicate store (ephemeral):** Stored on `globalThis` for the current Node.js server session only. It **resets on server restart** and is **not shared across serverless instances** (such as Vercel). This is stated visibly inside the UI near the review result as well as here.
- **Conservative `vendor_total_date` fallback heuristic:** When an invoice number is missing or changed, the store also checks `vendor + total (in cents) + invoiceDate`. Two genuinely different invoices from the same vendor for the same amount on the same date will trigger a false-positive `"Possible duplicate"` warning. That is a deliberate trade-off: for public-sector accounts payable, false positives (an extra human glance) are safer than false negatives (paying twice).
- **Immediate duplicate recording:** Every extracted invoice is added to the session store immediately upon extraction — not only after a clerk "approves" it — so accidental re-uploads are caught right away, even during review.
- **No auth, no database, no payment integration:** Anyone who can reach the app can upload a file; nothing is persisted or pushed to an ERP/payment system.
- **Free-tier API reliability & timeouts:** Synchronous API calls are subject to Gemini free-tier rate limits and Vercel Hobby's 60 s execution limit.
- **Date formatting accuracy:** The extraction prompt explicitly instructs Gemini to copy printed dates without inferring or shifting them (and to leave ambiguous formats like `03/04/2026` verbatim), but clerks must always verify dates visually against the source document — date errors matter for payment terms.
- **Synthetic test data only:** Tested on 5 generated PDFs, not real multi-page vendor scans, handwriting, or rotated phone photos.

---

## How I checked it works

1. **5 synthetic test invoices** generated deterministically via `npm run generate-test-invoices` (`scripts/generate-test-invoices.mjs`, PDFs gitignored under `test-invoices/`):
   - `01-clean.pdf` — valid invoice (`Northgate Office Supplies Ltd`, `NG-10234`, `£628.00 + £125.60 VAT = £753.60`)
   - `02-math-mismatch.pdf` — `NG-10235`, printed total deliberately wrong (`£813.60` vs `£753.60`)
   - `03-missing-invoice-number.pdf` — `Civic Print & Design LLP`, invoice number blank
   - `04-messy.pdf` — same content as `01-clean.pdf` with diagonal `"SCAN COPY"` watermark, stamp, clutter lines, and dust speckles
   - `05-duplicate-of-01.pdf` — identical vendor and invoice number to `01-clean.pdf`
2. **Live API verification (`npm run test-extract` against `POST /api/extract` with `gemini-3.5-flash-lite`):**
   ```text
   - 01-clean.pdf                     HTTP 200   1995 ms   [ok]
   - 02-math-mismatch.pdf             HTTP 200   2339 ms   [needs_review]
   - 03-missing-invoice-number.pdf    HTTP 200   1811 ms   [needs_review]
   - 04-messy.pdf                     HTTP 200   2139 ms   [possible_duplicate]
   - 05-duplicate-of-01.pdf           HTTP 200   1811 ms   [possible_duplicate]
   ```
   `02` flagged `totals_mismatch` (`GBP 60.00` difference), `03` returned `invoiceNumber: null` and flagged `missing_required_field`, and both `04` and `05` flagged `possible_duplicate` referencing `01-clean.pdf`. Re-running `test-extract` in the same server session also flipped `01` and `03` (via the `vendor_total_date` fallback) to `possible_duplicate`.
3. **11 standalone unit assertions** run directly against compiled `src/lib/validation.ts` and `src/lib/duplicateStore.ts` covering: clean invoice, `±0.03` tolerance passing, `±0.08` failing, missing `tax` treated as `0`, missing `subtotal` checked against `total`, line-item `qty × unitPrice` mismatch, all 3 required fields missing, normalized `vendor_and_number` duplicate matching, and `vendor_total_date` fallback matching.
4. **End-to-end browser check:** Manually uploaded test PDFs in the live UI at `http://localhost:3000` and confirmed side-by-side preview rendering, amber **Needs review** verdict banner, exact `totals_mismatch` explanation text, and per-field status tinting/badges. *(Remaining UI smoke cases — `03`, `04`, `05`, and client/magic-byte error uploads — were verified at the API layer via `test-extract` rather than re-clicked individually in the browser.)*

---

## How I used AI tools

- **Claude** was used during planning and prompting strategy — tightening scope, structuring staged verification gates, and drafting review criteria.
- **Antigravity** (Gemini-powered coding agent) scaffolded and implemented the codebase in 5 gated stages (config & types → Gemini extraction route → validation & duplicate logic → UI → README), with typechecking and local verification after each stage before continuing.
- All code and AI-driven findings were inspected and validated against concrete tests — for example, catching that `gemini-2.0-flash` had been retired, discovering and confirming `01-clean.pdf`'s actual date in the generator script when checking a date observation, catching a `63.7 s` latency outlier on `gemini-3.8-flash` during live testing, and benchmarking `gemini-3.5-flash-lite` before locking in the default.

---

## What I'd do next with more time

1. **Real persistence & ERP integration:** Replace `globalThis` with Postgres (or the council's payment system API) keyed by verified vendor ID + normalized invoice number, with full audit history of uploads, flags, and reviewer decisions.
2. **Async processing & resilience:** Move Gemini extraction off the synchronous request path onto a background queue with retries/exponential backoff (handling transient `429`/`503` responses) so large batches and slower scans never hit serverless timeouts.
3. **Human review workflow:** Add authentication/RBAC, inline correction of misread fields with diff tracking, explicit "Confirm not a duplicate" override reasons, and "Approve for payment system export" actions.
4. **Broader invoice test suite & accuracy eval:** Collect a larger anonymized set covering multi-page PDFs, rotated/blurry phone scans, mixed VAT rates, credit notes, discounts, and non-English formats, and run automated regression evals across model versions.
5. **Security & compliance hardening:** Move off the free-tier API to a paid/enterprise agreement with zero data retention, add antivirus/PDF sanitization, rate limiting, and structured observability/alerting (without logging sensitive invoice contents).
6. **Automated CI test suite:** Convert the standalone assertions into a proper test runner (e.g. Vitest) plus a Playwright smoke test covering upload, review badges, and error states.
