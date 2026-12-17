# AdminX round 2 status

Date: 2026-12-17. Brief: `ADMINX-ROUND2-PROMPT.md` (gaps AD-01 to AD-36). Backend checked: `assignX-backend` 546768d.

- `npm run verify` passes (typecheck, lint, 38 tests in 3 files, secrets, copy, security, demo build, dist scan). `npm run check:rest-build` and `npm run audit` (0 vulnerabilities) also pass.
- Live smoke test against the backend (round-2 rule 5) was **skipped**: Docker is not available on this machine. Sign-in against the real backend is still blocked until `verify-code` enforces 2FA (see `BACKEND-ASKS.md`, Blocking 1).
- Nothing is committed.

Totals: **Fixed 28**, **Done before round 2 (not counted) 2** (AD-10, AD-16), **Blocked by backend 4** (AD-18, AD-19, AD-32, AD-34), **Needs a decision 2** (AD-13, AD-14).

| Gap | Status | Where |
|---|---|---|
| AD-01 | Fixed. Appoint path can't demote a founder (422) or the last founder; revoke keeps a founder (422 `LAST_FOUNDER`); 409 when email or phone belongs to a client/doer, or to two different people. | `src/demo/db.ts:383` (assertKeepsAFounder), `src/demo/db.ts:459`; tests `src/test/round2.test.tsx:52,70,83` |
| AD-02 | Fixed and tested. Step-up no longer closes the dialog, so 409/422/403 stay visible in Roles, Bans and PII dialogs. Test: `src/test/stepup-errors.test.tsx` (409 shown after an accepted code; nothing runs after a rejected code). | `src/features/roles/RolesPage.tsx:75`, `src/features/bans/BansPage.tsx:169`, `src/features/people/PersonDetailPage.tsx` |
| AD-03 | Fixed. Seed audit is generated from the data: quotes, payments, credits, chargebacks, payouts, refunds, reserves, roles, bans, moderation, config. | `src/demo/seed.ts:1315` (buildSeedAudit); test `src/test/round2.test.tsx:174` |
| AD-04 | Fixed. 401 after a failed refresh signs out, clears cached data and returns to sign-in with a plain toast. | `src/api/client.ts:94`, `src/providers/SessionProvider.tsx:10`; test `src/test/round2.test.tsx:276` |
| AD-05 | Fixed. Real XLSX (OOXML zip via `fflate`), numbers as numeric cells, text never a formula. | `src/lib/export-file.ts:67`; test `src/test/round2.test.tsx:230` |
| AD-06 | Fixed. TDS export: one row per doer per FY quarter, doers only (no supervisor shares), full PAN from the vault, section from config, audited `EXPORT_PII`. Seeded masked PAN was a full PAN; now masked. | `src/demo/db.ts:1274`, `src/demo/seed.ts` (piiVault); test `src/test/round2.test.tsx:243` |
| AD-07 | Fixed. Ledger detail shows Payouts (status, UTR, executed by) and Refunds (recommended, decided, executed). | `src/features/ledger/ProjectDetailPage.tsx:262,308` |
| AD-08 | Fixed. Active queue is late only after the project deadline; 48 h stale progress stays a separate alert. | `src/lib/config.ts:60`, `src/demo/db.ts:212`, `src/features/overview/OverviewPage.tsx` |
| AD-09 | Fixed. New tests: last founder, cross-surface 409, config 409, audit row for every privileged action, P&L against independent ledger sums, no audit write routes, XLSX, TDS, export jobs, 401, request bodies, ticket-shaped adapters, copy scan. | `src/test/round2.test.tsx` (21 tests) |
| AD-10 | Done before round 2 (not counted). | - |
| AD-11 | Fixed. Store rejects a manual P&L reason under 3 characters when one is given (the AX-002 DTO has no reason, so it is optional). | `src/demo/db.ts:1182`; test `src/test/round2.test.tsx:160` |
| AD-12 | Fixed. Every export writes `EXPORT_CREATED`; TDS writes `EXPORT_PII`. | `src/demo/db.ts:1430`; test `src/test/round2.test.tsx:123` |
| AD-13 | Needs a decision. Free-text ledger search now goes in a POST body to `/admin/ledger/search` (proposed change to AX-003); without text the ticket's GET is used. Backend must agree to the route. | `src/api/admin.ts:134`; `docs/BACKEND-ASKS.md` (AX-003) |
| AD-14 | Needs a decision. Gross revenue stays the full quote with credits as their own line; the reconciliation export uses captured cash so it matches Razorpay. PRD 12.2 says gross is captured cash and also subtracts credits, which double-counts if both apply. | `src/demo/db.ts:1339`; `docs/BACKEND-ASKS.md` (AX-002) |
| AD-15 | Fixed. Part months get a day-based share of salaries and costs; the P&L note says so. | `src/demo/db.ts:981`; test `src/test/round2.test.tsx:222` |
| AD-16 | Done before round 2 (not counted). | - |
| AD-17 | Fixed. Presets: this month, this FY quarter (Q1 is Apr to Jun), last FY quarter, this financial year, custom. | `src/features/pnl/PnlPage.tsx:31`, `src/lib/datetime.ts:133` |
| AD-18 | Blocked by backend (AX-002). Real P&L lines from dated transactions are the server's job; the demo keeps the accrued view, reconciled to the ledger. | `src/demo/db.ts:1012` |
| AD-19 | Blocked by backend (OPS-001 feed). The three PRD 21.5 alert types, titles and severities are added; they appear once the server sends them. | `src/types/domain.ts:581`, `src/lib/config.ts:361` |
| AD-20 | Fixed. Overview refreshes every 60 s while visible. | `src/features/overview/OverviewPage.tsx:34` |
| AD-21 | Fixed. Demo analytics follow the chosen range (30 days, 90 days, 12 months), cohorts and medians come from the seed, by-source table added, invented external links removed. | `src/demo/db.ts:1596`, `src/features/analytics/AnalyticsPage.tsx:56`; test `src/test/round2.test.tsx:340` |
| AD-22 | Fixed. Store reads configured TDS rate and threshold, SLA targets and other config values. | `src/demo/db.ts:823` |
| AD-23 | Fixed. Removing a doer keeps each project's status; money not yet cleared is recorded in the audit and shown as still owed. | `src/demo/db.ts:865,880`, `src/features/bans/BansPage.tsx` |
| AD-24 | Fixed. Revenue today, P&L, exports, ledger and audit filters use IST days. | `src/demo/db.ts:265`, `src/lib/datetime.ts:120` |
| AD-25 | Fixed. Plain labels for audit actions, targets, transactions, payouts and refunds; jargon removed (PII codes, SLA, spec IDs, PRD section numbers in UI). | `src/lib/labels.ts:5`, `src/features/audit/AuditLogPage.tsx:115`, `src/features/people/PersonDetailPage.tsx:120`; test `src/test/round2.test.tsx:350` |
| AD-26 | Fixed. `MotionConfig reducedMotion="user"` around the app; alerts panel uses a spring. | `src/App.tsx:24` |
| AD-27 | Fixed in AdminX (demo computes on-time % and average rating per supervisor). Live mode shows "No data" until AX-002 adds the fields (asked). | `src/features/pnl/PnlPage.tsx:204`, `src/demo/db.ts:1103` |
| AD-28 | Fixed. CSP `connect-src 'self' https://api.assignx.in`, `img-src` without `https:`, fonts self-hosted (`@fontsource-variable`), Google Fonts removed. | `vercel.json:22`, `src/main.tsx:4`, `index.html` |
| AD-29 | Fixed. Narrow-screen notice shows below 1280 px. | `src/components/admin/kit.tsx:476` |
| AD-30 | Fixed. Exports handle a direct file (200, filename from Content-Disposition) or `202 { exportId }` then `{ status, url, expiresAt }`, with poll errors shown. | `src/api/admin.ts:237`, `src/features/exports/ExportsPage.tsx`; test `src/test/round2.test.tsx:264` |
| AD-31 | Fixed. Config uses FND-006 key names; added editors for `levels.demotion`, `doer.concurrencyCap`, `offer.expiryMinutes`, `revisions.free`, `flags.max`, `uploads`, `currencies`, two referral keys. `revenueSplit`, `urgency`, `levels.demotion` are marked proposed. | `src/lib/config-keys.ts:33`, `src/types/domain.ts:249`, `src/features/config/ConfigPage.tsx` |
| AD-32 | Blocked by backend (AX-006, AX-002 DTOs). AdminX now sends only `{ value, expectedVersion }` and `{ period, salariesInrMinor, otherOpexInrMinor }`; the reason field shows only in demo until the DTOs accept it. | `src/api/admin.ts:109,205`, `src/features/config/ConfigPage.tsx:70`, `src/features/pnl/PnlPage.tsx:62` |
| AD-33 | Fixed in AdminX. Phone goes as `{ phone, reason }` (AX-005); raw PAN and bank are a proposed change, so live mode offers phone only. DELETE has no body; reason kept in demo only. | `src/api/admin.ts:173`, `src/features/bans/BansPage.tsx:33`; test `src/test/round2.test.tsx:290` |
| AD-34 | Blocked by backend (AX-004 response, AX-007, error filter `code`). AdminX falls back to submitted names in toasts, hides the role filter and total in live mode, never sends `role`, and reads messages when `code` is missing. | `src/features/roles/RolesPage.tsx:21`, `src/features/audit/AuditLogPage.tsx:38`, `src/api/admin.ts:58` |
| AD-35 | Fixed. Adapters default every field for the ticket shapes (AX-001 overview, AX-002 P&L, AX-003 detail, AX-006 config, AX-010 analytics); retention is read from `/analytics/retention?cohort=month` and the page says when it is missing. | `src/api/adapters.ts:81,208,239`, `src/api/admin.ts:325`; tests `src/test/round2.test.tsx:298,316,327` |
| AD-36 | Fixed. People search body leaves out "All" filters. | `src/api/admin.ts:281` |

## Decisions needed

1. **AD-14, gross revenue.** Keep "full quote, credits as a separate cost" (as built), or switch to "captured cash" and stop subtracting credits?
2. **AD-13 / AX-009, free-text search routes.** Confirm the backend will add `POST /admin/ledger/search` and `POST /admin/people/search`, so names never go in URLs.
3. **CSP API origin.** `vercel.json` pins `https://api.assignx.in` (from `.env.example`). Change it if production uses another host.
