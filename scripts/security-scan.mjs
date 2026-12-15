#!/usr/bin/env node
/**
 * Source-level security rules for AdminX. Runs in `npm run verify`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, extname } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");
const EXT = new Set([".ts", ".tsx"]);

const RULES = [
  [/dangerouslySetInnerHTML/, "raw HTML injection (dangerouslySetInnerHTML)"],
  [/\.(innerHTML|outerHTML)\s*=/, "raw HTML assignment"],
  [/insertAdjacentHTML|document\.write\(/, "raw HTML insertion"],
  [/\beval\(|new Function\(/, "dynamic code execution"],
  [/setTimeout\(\s*["'`]/, "string passed to setTimeout"],
  [/localStorage\.setItem\([^)]*(token|auth|session|jwt|refresh|access)/i, "auth material written to localStorage"],
  [/sessionStorage\.setItem\([^)]*access/i, "access token written to sessionStorage (must stay in memory only)"],
  [/console\.log\(/, "console.log (keep sensitive data out of logs)"],
];

const findings = [];

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full);
      continue;
    }
    if (!EXT.has(extname(entry))) continue;
    const lines = readFileSync(full, "utf8").split(/\r?\n/);
    lines.forEach((line, i) => {
      if (line.includes("security-scan: allow")) return;
      for (const [pattern, label] of RULES) {
        if (pattern.test(line)) findings.push(`${full.replace(ROOT, ".")}:${i + 1}  ${label}`);
      }
    });
  }
}

walk(SRC);

const vite = readFileSync(join(ROOT, "vite.config.ts"), "utf8");
if (/sourcemap:\s*true/.test(vite)) findings.push("./vite.config.ts  production source maps are enabled");

if (findings.length) {
  console.error("Security rule violations:\n");
  for (const f of findings) console.error("  " + f);
  process.exit(1);
}
console.log("security-scan: clean");
