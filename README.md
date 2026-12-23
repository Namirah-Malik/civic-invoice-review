# Civic Invoice Review: Namirah  Muskaan Malik

## The problem, in my words

A city council's accounts team receives hundreds of supplier invoices a week as PDFs and scans. Staff currently retype each one into the payment system by hand, which leads to data-entry mistakes and, in at least one case, a duplicate payment.

The real problem isn't "extract text from a PDF" — OCR alone doesn't help if a clerk still has to trust a number blindly. The actual problem is turning an unstructured document into structured data *while making it obvious which parts are safe to trust and which parts need a human to double-check*. A tool that confidently invents a wrong total is more dangerous than a tool that honestly says "I couldn't read this field." So the core design goal was: never present a guess as a fact, and make it visually impossible to miss a flagged field.

This prototype does not approve, reject, or process payments. It is a review aid for a human clerk, not a replacement for one.

## Questions I asked (and the answers), and questions I'd still ask

Since I don't have a real council contact for this assessment, I treated this section as "what I would ask before building this for real," and proceeded on stated assumptions where I had no answer.

Questions I'd ask, in priority order, with why each matters:

1. **What invoice formats actually arrive — PDF, scanned paper, email body text? Any non-English invoices?** This decides whether OCR quality and multi-language prompts are in scope at all. I assumed English, typed or scanned PDF/JPG/PNG only.
2. **Is there an existing approved-vendor list to match against, or does every invoice get treated as a cold submission?** A vendor master list would let the tool flag "unknown vendor" as its own risk signal, not just arithmetic. I assumed no vendor list is available yet.
3. **How is duplicate payment currently prevented, if at all?** This directly shapes how much weight to put on my duplicate-detection logic, and whether it needs to integrate with an existing system of record. I assumed there is no automated check today (consistent with the double-payment incident in the brief), so even a basic, imperfect check is a net improvement.
4. **What counts as "safe to approve" today — is there a tolerance for rounding, or does it need to match to the cent?** I assumed a small tolerance (±£0.05) is reasonable for arithmetic checks, matching floating-point/rounding noise rather than real errors.
5. **Can invoice data be sent to a third-party AI API (Google Gemini), or is there a data residency/privacy constraint for a public-sector body?** This is a real production blocker I can't resolve myself. I assumed, for this prototype only, that synthetic test data may be sent to Gemini's API, and I explicitly never processed real council invoices.
6. **Does the output need to feed into an existing payment system, or is this a standalone checking step for now?** I assumed standalone — no integration — since nothing in the brief described an existing system to integrate with.
7. **What's the expected volume and concurrency?** This affects whether extraction time is fast enough, and whether a free-tier API and free-tier database could realistically survive production load. I assumed low volume for this prototype and flagged scaling as future work.
8. **If invoice history is retained (see "What I built" below), how long should it be kept, and does storing even summary-level vendor/amount data long-term raise its own retention or privacy obligations for a public-sector body?** I added a basic history feature beyond the original brief because it seemed like an obvious real-world need, but I don't have a real answer to data retention policy, so I built it as a clearly-labeled prototype feature with no access control yet, rather than guessing at a retention period.

## Assumptions I made

- English-language invoices only; no language detection or translation.
- Accepted file types: PDF, JPG, PNG; 4 MB max file size (comfortably under Vercel's serverless request body limit).
- No vendor master list — every vendor is treated as unverified.
- Arithmetic tolerance of ±£0.05 (or equivalent in other currencies) to allow for rounding, not real discrepancies.
- Missing tax is treated as £0 for arithmetic checks, rather than failing validation outright.
- Duplicate detection is a heuristic safety net, not a legal system of record. It matches on (a) normalized vendor + invoice number, or (b) vendor + total + invoice date as a fallback when the invoice number is missing or unreadable.
- No authentication, no payment system integration — intentionally out of scope for a prototype.
- Only synthetic, self-generated test invoices were used. No real council data was ever processed.
- Free-tier hosting and APIs only, as required by the brief.

## What I built and how to run it

A single-page Next.js (App Router, TypeScript) app. A clerk uploads a PDF/JPG/PNG invoice, the server sends it to Google's Gemini API for structured extraction, deterministic validation logic checks the result, and the UI shows the original document side-by-side with the extracted fields, each clearly marked OK / Needs review / Possible duplicate / Could not extract.

Beyond the original brief, I also added a **persistent invoice history** feature: every processed invoice is recorded to a small Supabase (Postgres) table, viewable read-only at `/history`. This serves two purposes — it lets a clerk look back at what's already been processed, and it makes duplicate detection survive a server restart, which the original in-memory-only approach could not do. This is additive: if Supabase isn't configured, the core extraction/validation/review flow still works exactly as before, falling back to in-memory-only duplicate detection for the current session.

**Stack:** Next.js + TypeScript + Tailwind CSS, Google Gemini API (`gemini-3.5-flash-lite`) for extraction, Drizzle ORM + Supabase (Postgres) for persistent history, in-memory tracking as a same-session fallback, deployed on Vercel's free Hobby tier.

### Setup

```bash
git clone <this-repo-url>
cd civic-invoice-review
npm install
cp .env.example .env.local
```

Get a free Gemini API key:
1. Go to https://aistudio.google.com/api-keys
2. Sign in with a Google account
3. Click "Create API key" (no credit card required for the free tier)
4. Paste it into `.env.local` as `GEMINI_API_KEY=your_key_here`

Run it locally:
```bash
npm run dev
```
Open http://localhost:3000.

### Supabase setup (for persistent history — optional but recommended)

1. Create a free project at https://supabase.com
2. In the Supabase dashboard, go to **SQL Editor** → New query, and run:
   ```sql
   create table if not exists processed_invoices (
     id serial primary key,
     vendor text,
     invoice_number text,
     invoice_date text,
     total numeric(12,2),
     currency text,
     overall_status text not null,
     flags jsonb default '[]'::jsonb,
     file_name text,
     processed_at timestamptz not null default now()
   );
   ```
3. Get your connection string: project dashboard → **Connect** button → **ORM → Drizzle** → **.env** tab → copy the string (it uses the Transaction pooler, required for serverless hosting like Vercel — host will contain `pooler.supabase.com`, port `6543`)
4. Add it to `.env.local` as `DATABASE_URL=your_connection_string_here`

If `DATABASE_URL` is not configured, the app still works fully — it falls back to in-memory-only duplicate detection for the current session, and the `/history` page shows a clear message rather than failing.

### Why gemini-3.5-flash-lite

I benchmarked two models on the same 5 test invoices:

| File | gemini-3.8-flash | gemini-3.5-flash-lite | Accuracy |
|---|---|---|---|
| 01-clean.pdf | 23.3s | 3.18s | Exact match on both |
| 02-math-mismatch.pdf | 20.7s | 1.80s | Preserved the wrong stated total on both (did not "fix" it) |
| 03-missing-invoice-number.pdf | 20.2s | 1.46s | Returned `null` on both (did not hallucinate a number) |
| 04-messy.pdf | 12.2s | 1.33s | Exact match through watermark/clutter on both |
| 05-duplicate-of-01.pdf | 63.7s | 1.63s | Exact match on both |
| **Median** | **20.7s** | **1.63s (~12.7x faster)** | **5/5 both models** |

`gemini-3.8-flash` was never less accurate, but its 63.7-second outlier is a real risk: Vercel's Hobby tier serverless functions typically time out around 60 seconds, so a single slow request could fail outright in production. `gemini-3.5-flash-lite` gave identical accuracy at a fraction of the latency, so it's the project default.

**This remains a known limitation**, not a solved problem: I benchmarked on 5 small synthetic invoices, not hundreds of real ones at varying complexity. A production deployment would need load testing against real invoice volume and more varied documents before trusting either model's speed or accuracy at scale.

## How I checked it works

I generated 5 synthetic test invoices (no real council data was used) covering the cases the brief specifically asks for, including "messy" ones:

1. **01-clean.pdf** — all fields present, arithmetic correct. Expected and got: fully "OK" verdict.
2. **02-math-mismatch.pdf** — line items correctly sum to £690.00 + £69.00 tax = £759.00, but the invoice deliberately states a wrong total of £819.00. Expected and got: "Needs review," with the exact discrepancy (£60.00) stated in plain language.
3. **03-missing-invoice-number.pdf** — invoice number field left blank on the source document. Expected and got: "Needs review," with the field correctly marked "Could not extract" rather than invented.
4. **04-messy.pdf** — same content as the clean invoice, but with a diagonal translucent "SCAN COPY" watermark, a stamp, and random clutter lines simulating a poor scan. Expected and got: correct extraction despite the visual noise, plus a correct "Possible duplicate" flag (it shares the vendor and invoice number with 01-clean.pdf).
5. **05-duplicate-of-01.pdf** — identical vendor and invoice number to 01-clean.pdf. Expected and got: correctly flagged "Possible duplicate," referencing which earlier invoice it matched.

I verified this at four levels:
- **Scripted, end-to-end**: `npm run generate-test-invoices` creates all 5 PDFs; `npm run test-extract` sends each through the real API route and prints a pass/fail-style summary table with HTTP status, timing, and the overall verdict for each.
- **Unit-level**: standalone assertions against the validation and duplicate-matching logic directly (11 cases, including rounding tolerance at the ±0.03/±0.08 boundary, missing-tax handling, missing-subtotal fallback math, and both duplicate-match strategies).
- **Manual, end-to-end in the browser**: uploaded test invoices through the actual UI at `localhost:3000` and visually confirmed the banner, per-field badges, and arithmetic breakdown matched what the source document actually said.
- **Persistence test**: after wiring up Supabase, I uploaded an invoice, confirmed it appeared on `/history`, fully restarted the dev server (killing the in-memory store), and confirmed the record was still visible on `/history` — proving it survives a restart, unlike the original in-memory-only approach. I then uploaded a duplicate of that invoice in the fresh session and confirmed it was still correctly flagged as a possible duplicate, sourced from persistent history rather than the (now-empty) in-memory store.

What the tool got wrong, honestly: nothing in this test set — all 5 cases extracted and flagged correctly. That's a good sign for this narrow set, but 5 invoices is not a representative sample of what a real council would see (handwriting, multi-page invoices, non-English text, severely degraded scans, unusual layouts). I'd treat "5/5 on synthetic tests" as encouraging, not as proof the tool is production-ready.

## How I used AI tools

I used two AI tools in combination, and I'm responsible for every line submitted:

- **Claude** — used for planning: deciding the scope, drafting the staged build plan, writing the prompts given to the coding agent, reviewing its output at each stage before approving the next one, verifying real-world facts (e.g. confirming `gemini-2.0-flash` had been deprecated and finding its replacement, and confirming the correct Supabase pooler connection string format from official docs rather than guessing), and directly writing code myself for the Supabase/history feature once the coding agent's free quota was exhausted.
- **Google Antigravity** (an agentic coding IDE, using a Gemini-based coding model) — used to write the core extraction/validation/UI code, staged deliberately: scaffold → extraction route → validation/duplicate logic → UI → README, with a manual test checkpoint after each stage rather than one large ungated build.

I reviewed and tested every stage myself before moving to the next, including running the actual test scripts and manually uploading real test files through the browser UI — I did not simply accept any AI tool's claims that something worked. When debugging the Supabase connection (a wrong hostname, then a stale password, then an incorrect domain suffix), I verified the correct connection string format against Supabase's own documentation rather than guessing or trusting assumed syntax.

## What I'd do next with more time

- Add authentication to the `/history` page before this could be used by real council staff — it currently has no access control, which is acceptable for a local prototype but not for any real deployment.
- Add pagination to the history list if invoice volume grows beyond what comfortably fits on one page.
- Test against a much larger and more varied set of real-world-style invoices (handwriting, multi-page, non-English, heavily degraded scans) rather than 5 synthetic ones.
- Add a vendor master list check, if the council can provide one, to flag unknown vendors as an additional risk signal.
- Load-test extraction latency and the free-tier API's and database's rate limits under realistic weekly invoice volume.
- Ask the council about data retention policy before treating the history feature as anything beyond a local prototype convenience — storing even summary-level invoice data long-term may have its own retention and privacy implications for a public-sector body that I'm not positioned to decide unilaterally.

# prompts pdf
https://drive.google.com/file/d/1TnL8i2BdhpgS1eIu4vqCRDCx08HP4eEv/view?usp=sharing
