#!/usr/bin/env node
/**
 * Enforces hard copy rules on AdminX source:
 * 1. Never use the word "escrow" (client funds are held in the company account).
 * 2. No em dashes, en dashes, or double hyphens standing in for dashes.
 * 3. No spec requirement IDs (FR-AX-NNN, NFR-NNN, BR-NNN) inside JSX UI copy.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, extname } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");
const SCAN_EXT = new Set([".ts", ".tsx", ".css", ".html"]);

const RULES = [
  [/escrow/gi, 'the word "escrow" (use "held in the company account" or "Pending")'],
  [/\u2014/g, "an em dash (use a comma, period, or colon)"],
  [/\u2013/g, "an en dash (use a comma, period, or colon)"],
  [/\s--\s/g, "a double hyphen standing in for a dash"],
];

const JSX_SPEC_JARGON = /\b(FR-AX-\d+|FR-SV-\d+|FR-DO-\d+|FR-PR-\d+|NFR-\d+|BR-\d+)\b/;

const findings = [];

function scanFile(full) {
  if (!SCAN_EXT.has(extname(full))) return;
  if (full.includes(".test.")) return;
  const text = readFileSync(full, "utf8");
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const [pattern, label] of RULES) {
      pattern.lastIndex = 0;
      if (pattern.test(line)) {
        findings.push(`${full.replace(ROOT, ".")}:${index + 1}  contains ${label}`);
      }
    }
    if (extname(full) === ".tsx" && !/^\s*(\/\/|\*)/.test(line) && JSX_SPEC_JARGON.test(line)) {
      findings.push(`${full.replace(ROOT, ".")}:${index + 1}  contains spec ID jargon in UI code`);
    }
  });
}

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (entry.startsWith("._")) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full);
      continue;
    }
    scanFile(full);
  }
}

walk(SRC);
scanFile(join(ROOT, "index.html"));

if (findings.length > 0) {
  console.error("Copy rule violations:\n");
  for (const finding of findings) console.error("  " + finding);
  process.exit(1);
}

console.log("copy-guard: clean");
