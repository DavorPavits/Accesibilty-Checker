#!/usr/bin/env python3
"""
summarize.py — Summarize a pa11y JSON report using Qwen3-1.7B locally.

Usage:
    python summarize.py <path-to-pa11y-report.json>

Setup (one time):
    pip install transformers torch
"""

import sys
import json
from pathlib import Path
from datetime import datetime
from collections import Counter

try:
    from transformers import pipeline
except ImportError:
    print("Missing dependencies. Run:\n  pip install transformers torch")
    sys.exit(1)

# ── CONFIG ────────────────────────────────────────────────────────────────────
MODEL      = "Qwen/Qwen3-1.7B"   # ~1GB, no login needed, instruction-tuned
MAX_TOKENS = 800
MAX_ISSUES = 25

# ── COLORS ────────────────────────────────────────────────────────────────────
R, Y, B, BOLD, RESET = "\033[31m", "\033[33m", "\033[36m", "\033[1m", "\033[0m"

# ── HELPERS ───────────────────────────────────────────────────────────────────
def load_report(file_path: str) -> dict:
    p = Path(file_path)
    if not p.exists():
        print(f"{R}Error:{RESET} File not found: {file_path}")
        sys.exit(1)
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        print(f"{R}Error:{RESET} Could not parse JSON from {file_path}")
        sys.exit(1)


def build_prompt(report: dict) -> str:
    all_issues = []
    for detail in report.get("details", []):
        if detail.get("failed") or not detail.get("issues"):
            continue
        for issue in detail["issues"]:
            all_issues.append(issue)

    total  = len(all_issues)
    counts = Counter(i["message"] for i in all_issues)

    priority = {"error": 0, "warning": 1, "notice": 2}
    all_issues.sort(key=lambda i: (priority.get(i["type"], 9), -counts[i["message"]]))

    seen, deduped = {}, []
    for issue in all_issues:
        msg = issue["message"]
        if msg not in seen:
            seen[msg] = counts[msg]
            deduped.append(issue)

    trimmed   = deduped[:MAX_ISSUES]
    truncated = len(deduped) > MAX_ISSUES

    lines = []
    for issue in trimmed:
        count = seen[issue["message"]]
        freq  = f" [x{count}]" if count > 1 else ""
        lines.append(f"- [{issue['type'].upper()}]{freq} {issue['message']}")

    if truncated:
        lines.append(f"... and {len(deduped) - MAX_ISSUES} more unique issues (total: {total})")

    findings = "\n".join(lines)

    return (
        f"You are an accessibility expert reviewing WCAG 2 audit results from pa11y.\n\n"
        f"Write a concise developer-friendly summary structured as:\n"
        f"1. Overall Assessment - one short paragraph\n"
        f"2. Top 5 Critical Issues - why it matters + quick fix\n"
        f"3. Quick Wins - 2-3 easy fixes\n"
        f"4. Recurring Patterns - anything that repeats a lot\n\n"
        f"Be practical. No jargon. Here are the findings:\n\n"
        f"{findings}"
    )


# ── MAIN ──────────────────────────────────────────────────────────────────────
def main():
    if len(sys.argv) < 2:
        print(f"{R}Error:{RESET} No report file specified.")
        print("Usage: python summarize.py <path-to-pa11y-report.json>")
        sys.exit(1)

    report_path = sys.argv[1]
    report      = load_report(report_path)

    total_errors   = sum(r.get("errors", 0)   or 0 for r in report.get("summary", []))
    total_warnings = sum(r.get("warnings", 0) or 0 for r in report.get("summary", []))

    print(f"\n{BOLD}╔══════════════════════════════════════════════╗{RESET}")
    print(f"{BOLD}║        Pa11y AI Summary (Qwen3-1.7B)          ║{RESET}")
    print(f"{BOLD}╚══════════════════════════════════════════════╝{RESET}")
    print(f"  Model   : {MODEL}")
    print(f"  Report  : {Path(report_path).name}")
    print(f"  Errors  : {R}{total_errors}{RESET}  Warnings: {Y}{total_warnings}{RESET}")
    print(f"\n  {B}Loading model (~1GB download on first run, then cached)…{RESET}\n")

    pipe = pipeline(
        "text-generation",
        model=MODEL,
        device_map="auto",
    )

    prompt    = build_prompt(report)
    messages  = [{"role": "user", "content": prompt}]
    tok_count = len(prompt.split())
    print(f"  {B}Prompt: ~{tok_count} words — running inference…{RESET}\n")

    result  = pipe(messages, max_new_tokens=MAX_TOKENS, do_sample=False)
    summary = result[0]["generated_text"][-1]["content"]

    print(f"{BOLD}{'─'*60}{RESET}")
    print(f"{BOLD}SUMMARY{RESET}\n")
    print(summary)
    print(f"\n{BOLD}{'─'*60}{RESET}")

    summary_path = Path(report_path).with_suffix("").as_posix() + "-summary.md"
    Path(summary_path).write_text(
        f"# Accessibility Summary\n\n"
        f"**Report:** {Path(report_path).name}  \n"
        f"**Model:** {MODEL}  \n"
        f"**Generated:** {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}  \n\n"
        f"---\n\n{summary}",
        encoding="utf-8"
    )
    print(f"\n{BOLD}Saved:{RESET} {summary_path}\n")


if __name__ == "__main__":
    main()