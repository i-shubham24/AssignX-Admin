# Backend asks for AdminX

What AdminX needs from `assignX-backend` (checked against commit 546768d and
`documentation/backend-audit/backend-tickets.md`). AdminX already sends the ticket shapes
listed below; anything extra is written as a proposed change to a ticket. Keep this list short:
remove an item when it ships.

## Blocking

1. **2FA on `/auth/verify-code` (AUTH-002, AUTH-005).** `verifyCode` issues tokens without checking
   `twoFactorEnabled`. AdminX refuses any FOUNDER/ADMIN session that skipped TOTP and logs it out,
   so nobody can sign in to AdminX against the real backend until `verify-code` returns
   `{ requires2FA: true, tempToken }` for these roles. Also accept `surface: "adminx"` on
   `request-code` / `verify-code` (currently rejected by `forbidNonWhitelisted`).
2. **Step-up endpoint (new).** `POST /api/v1/auth/2fa/step-up` `{ code }` returns
   `{ stepUpToken, expiresInSeconds: 300 }`; `429` with `Retry-After` on repeated failures.
   AdminX sends `X-Step-Up-Token` on role, ban, blacklist, money-config, manual P&L, PII and TDS
   export writes. The server should reject those writes with `403 { code: "STEP_UP_REQUIRED" }`
   when the token is missing or stale. Until it exists, AdminX blocks those actions with a message.
3. **`/api/v1/admin/*` (AX-001 to AX-010) do not exist yet.** AdminX shows "Not connected yet".

## Proposed changes to tickets

| Ticket | Proposed change | Why |
|---|---|---|
| AX-001 | Optional extra fields: queue `label` and `slaTargetMinutes`; breach `projectTitle`, `overByMinutes`; alert `title`; revenue `capturedCountToday/Month`. | AdminX derives them when missing, but the server knows the configured targets. |
| AX-001 / OPS-001 | Alert feed includes PRD 21.5 types `screening_unavailable` (over 60 s), `internal_field_leak`, `endpoint_error_rate` (over 2%). | AdminX has labels for them; it can only show what the server sends. |
| AX-001 | Active queue target is the project deadline (`deadlineUtc`), not a fixed minute count. | PRD 5.2. 48 h stale progress stays a separate alert. |
| AX-002 | Add `supervisorShare` to totals and breakdown rows (33% split), `label` on rows, `monthlyTrend`, `categoryMarginSeries`, `currenciesPresent`; supervisor rows add `onTimePct`, `avgRating`. | PM split 33/33/34; PRD 12.2 asks for supervisor delivery performance. Missing fields show as 0 or "No data". |
| AX-002 | Add `GET /admin/pnl/manual-entries` (list) and optional `reason` on the PUT body. | AdminX lists past months; the reason field is only shown in demo until the DTO allows it. |
| AX-002 | Decide gross revenue: full quote (credits as a separate line, as built) or captured cash (then do not also subtract credits). | PRD 12.2 lists both, which double-counts credits if gross is cash. See ROUND2-STATUS "Needs a decision". |
| AX-003 | `POST /admin/ledger/search` `{ q, status?, category?, from?, to?, page? }` for free text. | Free text can be a client name; it must not go in the URL. Filters without text still use the ticket's GET. |
| AX-003 | Detail adds `doers`, `flags`, `tickets`, `ratings`. | Screen 3 shows them; AdminX defaults each to an empty list. |
| AX-004 | Return `fullName` and `email` with `{ userId, role, status }`; add `GET /admin/roles` (staff list). | AdminX falls back to the submitted values today. |
| AX-004 | Reject demoting or revoking the last active founder with `422 { code: "LAST_FOUNDER" }`, including through the appoint path. | Brief rule; demo enforces it. |
| AX-005 | Manual blacklist accepts raw `pan` and `bankAccount` (server hashes with its keyed HMAC, never stores or logs the raw value), alongside the ticket's `phone`. Optional `reason` on `DELETE /admin/blacklist/:id`. | The client cannot compute the server's HMAC. Live mode offers phone only until this ships. |
| AX-005 | `POST /admin/ban` returns `{ user, payoutQueuedInr, pendingBalanceInr, affectedProjects }`. | Shows the operator what was queued for payout. AdminX tolerates a smaller response. |
| AX-006 / FND-006 | Add keys `revenueSplit` (33/33/34), `urgency`, `levels.demotion`. Optional `reason` on the PUT body. `updatedBy` as `{ id, name }`. | PM split; PRD urgency tiers and demotion rules. AdminX marks these keys as proposed. |
| AX-007 | Optional `role` filter, `total`, and `reason` and `target.label` on items. | AdminX hides the role filter and the total in live mode until then. |
| AX-008 | No change. AdminX handles a direct file (200) or `202 { exportId }` then `{ status, url, expiresAt }`. TDS rows: one per doer per quarter, doers only, full PAN, audited `EXPORT_PII`. | Shapes match. |
| AX-009 | `POST /admin/people/search` `{ q, role?, status?, page? }` for free text; `POST /admin/people/:userId/unmask-pii` `{ reason }` audited `PII_VIEWED`. | Names, emails and phones must not go in the URL. "All" filters are left out of the body. |
| AX-010 | Funnel may include `bySource`. Retention stays at `GET /admin/analytics/retention?cohort=month` returning `{ cohorts: [{ month, label, acquired, converted, conversionPct, repeatClients, retentionPct }] }`. | AdminX calls both; when retention is missing it says so instead of showing zeros. |
| FND-005 | Audit catalogue adds `EXPORT_CREATED`, `EXPORT_PII`, `PII_VIEWED`, `CREDITS_REDEEMED`, `CHARGEBACK_RECORDED`, `PNL_MANUAL_COST_UPDATED`. | Every export and PII view is audited (PRD 12.4). |
| Error filter | `GlobalExceptionFilter` should pass `code` through (`{ statusCode, message, error, code }`). | AdminX keys plain messages on `CROSS_SURFACE`, `LAST_FOUNDER`, `HAS_ACTIVE_PROJECTS`; today it falls back to the message text. |

## Other

- **CORS:** allow `http://127.0.0.1:3300` and the deployed AdminX origin.
- **Cookies (AUTH-003):** move tokens to `HttpOnly; Secure` cookies with an `XSRF-TOKEN` cookie
  checked against `X-CSRF-Token`; `/auth/refresh` and `/auth/logout` must accept an empty body.
- **CSP:** `vercel.json` pins `connect-src` to `https://api.assignx.in`. If the API origin differs,
  update that one value.
- **Network:** restrict `/api/v1/admin/*` by IP allowlist or VPN where possible (NFR-025).
