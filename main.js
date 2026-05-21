#!/usr/bin/env node

/**
 * pa11y-check.js
 * Accessibility checker for up to 10 URLs using Pa11y.
 *
 * Usage:
 *   node pa11y-check.js <url1> [url2] ... [url10]
 *
 * Or set URLs in the URLS array below and run with no arguments.
 */

const pa11y = require("pa11y");
const { writeFileSync } = require("fs");
const path = require("path");

// ─── CONFIG ──────────────────────────────────────────────────────────────────

// Hardcode up to 10 URLs here, OR pass them as CLI arguments
const HARDCODED_URLS = ["www.ysoft.gr"];

const OPTIONS = {
  chromeLaunchConfig: {
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
    ],
  },

  standard: "WCAG2AA", // WCAG2A | WCAG2AA | WCAG2AAA | Section508
  timeout: 30000,
  wait: 1000, // ms to wait after page load
  includeNotices: false,
  includeWarnings: true,
};

// ─── HELPERS ─────────────────────────────────────────────────────────────────

const SEVERITY_ICON = { error: "✖", warning: "⚠", notice: "ℹ" };
const SEVERITY_LABEL = {
  error: "\x1b[31mERROR\x1b[0m",
  warning: "\x1b[33mWARN\x1b[0m",
  notice: "\x1b[36mINFO\x1b[0m",
};

function printResult(url, result, index, total) {
  const errors = result.issues.filter((i) => i.type === "error").length;
  const warnings = result.issues.filter((i) => i.type === "warning").length;
  const notices = result.issues.filter((i) => i.type === "notice").length;

  const statusIcon = errors > 0 ? "✖" : warnings > 0 ? "⚠" : "✔";
  const statusColor =
    errors > 0 ? "\x1b[31m" : warnings > 0 ? "\x1b[33m" : "\x1b[32m";

  console.log(`\n${statusColor}${"─".repeat(70)}\x1b[0m`);
  console.log(`${statusColor}${statusIcon}\x1b[0m  [${index}/${total}] ${url}`);
  console.log(
    `     ${"\x1b[31m"}${errors} error(s)\x1b[0m  ${"\x1b[33m"}${warnings} warning(s)\x1b[0m  ${"\x1b[36m"}${notices} notice(s)\x1b[0m`,
  );

  if (result.issues.length === 0) {
    console.log("     \x1b[32m✔ No issues found!\x1b[0m");
    return;
  }

  result.issues.forEach((issue, i) => {
    console.log(
      `\n     ${i + 1}. [${SEVERITY_LABEL[issue.type] || issue.type}] ${issue.message}`,
    );
    if (issue.selector) console.log(`        Selector : ${issue.selector}`);
    if (issue.context)
      console.log(
        `        Context  : ${issue.context.replace(/\s+/g, " ").slice(0, 120)}`,
      );
    if (issue.code) console.log(`        Code     : ${issue.code}`);
  });
}

function buildReport(urlResults) {
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const report = {
    generated: new Date().toISOString(),
    standard: OPTIONS.standard,
    summary: urlResults.map(({ url, result, error }) => ({
      url,
      errors: error
        ? "N/A"
        : result.issues.filter((i) => i.type === "error").length,
      warnings: error
        ? "N/A"
        : result.issues.filter((i) => i.type === "warning").length,
      notices: error
        ? "N/A"
        : result.issues.filter((i) => i.type === "notice").length,
      failed: !!error,
      errorMessage: error?.message || null,
    })),
    details: urlResults.map(({ url, result, error }) => ({
      url,
      failed: !!error,
      errorMessage: error?.message || null,
      issues: result?.issues || [],
    })),
  };

  const filename = `pa11y-report-${ts}.json`;
  writeFileSync(filename, JSON.stringify(report, null, 2));
  return filename;
}

// ─── MAIN ─────────────────────────────────────────────────────────────────────

async function main() {
  // Collect URLs: CLI args take priority, then hardcoded list
  let urls =
    process.argv.slice(2).length > 0 ? process.argv.slice(2) : HARDCODED_URLS;

  if (urls.length === 0) {
    console.error("\x1b[31mError:\x1b[0m No URLs provided.");
    console.error("Usage:  node pa11y-check.js <url1> [url2] ... [url10]");
    process.exit(1);
  }

  if (urls.length > 10) {
    console.warn(
      `\x1b[33mWarning:\x1b[0m Only the first 10 URLs will be checked (${urls.length} provided).`,
    );
    urls = urls.slice(0, 10);
  }

  // Normalise: ensure https:// prefix
  urls = urls.map((u) => (/^https?:\/\//i.test(u) ? u : `https://${u}`));

  console.log(
    `\n\x1b[1m╔══════════════════════════════════════════════╗\x1b[0m`,
  );
  console.log(
    `\x1b[1m║         Pa11y Accessibility Checker           ║\x1b[0m`,
  );
  console.log(`\x1b[1m╚══════════════════════════════════════════════╝\x1b[0m`);
  console.log(`  Standard : ${OPTIONS.standard}`);
  console.log(`  URLs     : ${urls.length}`);
  console.log(`  Started  : ${new Date().toLocaleString()}\n`);

  const urlResults = [];

  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    process.stdout.write(`  Checking [${i + 1}/${urls.length}] ${url} … `);

    try {
      const result = await pa11y(url, OPTIONS);
      process.stdout.write("\x1b[32mdone\x1b[0m\n");
      urlResults.push({ url, result });
      printResult(url, result, i + 1, urls.length);
    } catch (err) {
      process.stdout.write("\x1b[31mfailed\x1b[0m\n");
      console.error(`     Error: ${err.message}`);
      urlResults.push({ url, result: null, error: err });
    }
  }

  // Summary table
  console.log(`\n\x1b[1m${"─".repeat(70)}\x1b[0m`);
  console.log("\x1b[1mSUMMARY\x1b[0m\n");
  console.log("  URL".padEnd(50) + "Errors  Warnings  Notices");
  console.log("  " + "─".repeat(66));
  urlResults.forEach(({ url, result, error }) => {
    const short = url.length > 46 ? url.slice(0, 43) + "..." : url;
    if (error) {
      console.log(`  ${short.padEnd(48)}\x1b[31mFAILED\x1b[0m`);
    } else {
      const e = result.issues.filter((i) => i.type === "error").length;
      const w = result.issues.filter((i) => i.type === "warning").length;
      const n = result.issues.filter((i) => i.type === "notice").length;
      const eColor = e > 0 ? "\x1b[31m" : "\x1b[32m";
      const wColor = w > 0 ? "\x1b[33m" : "\x1b[32m";
      console.log(
        `  ${short.padEnd(48)}${eColor}${String(e).padEnd(8)}\x1b[0m${wColor}${String(w).padEnd(10)}\x1b[0m${n}`,
      );
    }
  });

  // Save JSON report
  const reportFile = buildReport(urlResults);
  console.log(`\n\x1b[1mReport saved:\x1b[0m ${path.resolve(reportFile)}`);
  console.log(`\x1b[1mFinished :\x1b[0m ${new Date().toLocaleString()}\n`);
}

main().catch((err) => {
  console.error("Unexpected error:", err);
  process.exit(1);
});
