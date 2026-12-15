#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, extname } from "node:path";

const DIST = join(process.cwd(), "dist");
if (!existsSync(DIST)) {
  console.error("dist-scan: no dist folder. Run a build first.");
  process.exit(1);
}

const SECRET = new RegExp(["sb_" + "secret_", "service" + "_role", "rzp_(live|test)_", "-----BEGIN [A-Z ]*PRIVATE KEY"].join("|"));
const findings = [];

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full);
      continue;
    }
    if (extname(entry) === ".map") findings.push(`${full}  source map file`);
    if (![".js", ".css", ".html"].includes(extname(entry))) continue;
    const text = readFileSync(full, "utf8");
    if (/sourceMappingURL=/.test(text)) findings.push(`${full}  sourceMappingURL reference`);
    if (SECRET.test(text)) findings.push(`${full}  privileged key material`);

    // Check app bundle chunks (non-vendor) for banned copy strings ("escrow", em dash).
    const isVendor = /^(react|charts|motion|query|radix)-/.test(entry);
    if (!isVendor && [".js", ".html"].includes(extname(entry))) {
      if (/escrow/i.test(text)) findings.push(`${full}  contains banned word "escrow"`);
      if (text.includes("\u2014")) findings.push(`${full}  contains em dash`);
    }
  }
}

walk(DIST);

if (findings.length) {
  console.error("dist-scan found problems:\n");
  for (const f of findings) console.error("  " + f);
  process.exit(1);
}
console.log("dist-scan: clean (no source maps, no key material, no banned copy)");
