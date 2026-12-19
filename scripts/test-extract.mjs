/**
 * Sends every PDF in ./test-invoices/ sequentially to POST /api/extract
 * and prints the filename, HTTP status, and parsed JSON response (or error).
 *
 * Requires `npm run dev` to be running on http://localhost:3000 (or set EXTRACT_URL).
 * Run with: npm run test-extract
 */

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const INVOICES_DIR = path.resolve(process.cwd(), "test-invoices");
const ENDPOINT = process.env.EXTRACT_URL || "http://localhost:3000/api/extract";
const DELAY_MS = Number(process.env.DELAY_MS ?? 4000);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  let entries;
  try {
    entries = await readdir(INVOICES_DIR);
  } catch {
    console.error(
      "test-invoices/ directory not found. Run `npm run generate-test-invoices` first."
    );
    process.exit(1);
  }

  const pdfFiles = entries
    .filter((name) => name.toLowerCase().endsWith(".pdf"))
    .sort((a, b) => a.localeCompare(b));

  if (pdfFiles.length === 0) {
    console.error(
      "No PDF files found in test-invoices/. Run `npm run generate-test-invoices` first."
    );
    process.exit(1);
  }

  console.log(
    `Testing ${pdfFiles.length} invoice(s) against ${ENDPOINT} (${DELAY_MS} ms delay between requests)\n`
  );

  let hadUnexpectedError = false;
  const summary = [];

  for (let i = 0; i < pdfFiles.length; i++) {
    const fileName = pdfFiles[i];
    const filePath = path.join(INVOICES_DIR, fileName);
    const separator = "=".repeat(72);
    console.log(separator);
    console.log(`FILE: ${fileName}`);

    try {
      const buffer = await readFile(filePath);
      const formData = new FormData();
      const blob = new Blob([buffer], { type: "application/pdf" });
      formData.append("file", blob, fileName);

      const startedAt = Date.now();
      const response = await fetch(ENDPOINT, {
        method: "POST",
        body: formData,
      });
      const elapsedMs = Date.now() - startedAt;

      console.log(`HTTP ${response.status} ${response.statusText} (${elapsedMs} ms)`);
      summary.push({
        fileName,
        status: `${response.status}`,
        elapsedMs,
      });

      const rawBody = await response.text();
      let verdict = "";
      try {
        const parsed = JSON.parse(rawBody);
        if (parsed?.review?.overallStatus) {
          verdict = parsed.review.overallStatus;
        }
        console.log(JSON.stringify(parsed, null, 2));
      } catch {
        console.log("(Non-JSON response body)");
        console.log(rawBody);
      }
      summary[summary.length - 1].verdict = verdict;
    } catch (error) {
      hadUnexpectedError = true;
      summary.push({
        fileName,
        status: "FETCH_ERROR",
        elapsedMs: null,
      });
      console.error(
        `UNEXPECTED ERROR for ${fileName}:`,
        error instanceof Error ? error.message : String(error)
      );
    }

    console.log("");

    if (i < pdfFiles.length - 1 && DELAY_MS > 0) {
      console.log(`Waiting ${DELAY_MS} ms before next request...\n`);
      await sleep(DELAY_MS);
    }
  }

  console.log("=".repeat(72));
  console.log("TIMING SUMMARY");
  for (const row of summary) {
    const timing = row.elapsedMs === null ? "n/a" : `${row.elapsedMs} ms`;
    const verdict = row.verdict ? `  [${row.verdict}]` : "";
    console.log(
      `- ${row.fileName.padEnd(32)} HTTP ${row.status.padEnd(11)} ${timing.padEnd(10)}${verdict}`
    );
  }
  console.log("");

  if (hadUnexpectedError) {
    console.error(
      "One or more requests failed unexpectedly. Is `npm run dev` running?"
    );
    process.exit(1);
  }

  console.log("Finished testing all invoice files.");
}

main().catch((error) => {
  console.error("Fatal error in test-extract:", error);
  process.exit(1);
});
