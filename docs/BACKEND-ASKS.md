# Backend Asks for AdminX (`assignX-backend`)

This document tracks every endpoint, field, DTO update, and security change that AdminX needs from `nitin612/assignX-backend` when running with `VITE_BACKEND_MODE=rest`.

## 1. Infrastructure, CORS & Auth Asks

1. **CORS allowlist (`CORS_ORIGINS`)**:
   - Add AdminX local dev origin `http://localhost:3300` / `http://127.0.0.1:3300` and the deployed AdminX domain.
2. **HTTP-only cookie authentication (`AUTH-003` / NFR-011)**:
   - AdminX currently holds the access token strictly in JS memory and the refresh token in `sessionStorage` with `credentials: "include"`. Migrate `/auth/verify-code`, `/auth/2fa/validate`, `/auth/refresh`, and `/auth/logout` to set `HttpOnly; Secure; SameSite=Lax` cookies so no token value reaches JS.
3. **2FA enforcement & surface scoping on `/auth/request-code` and `/auth/verify-code` (`AUTH-002`, `AUTH-005`)**:
   - Current DTOs (`RequestCodeDto`, `VerifyCodeDto`) reject `surface` under `forbidNonWhitelisted: true`. Add `surface: "portal" | "adminx"` (or accept `expectedRoles: ["FOUNDER", "ADMIN"]`).
   - `verifyCode` currently skips `user.twoFactorEnabled` and issues tokens immediately. Require `requires2FA: true` + `tempToken` on `verifyCode` for all `FOUNDER` and `ADMIN` accounts so TOTP via `/auth/2fa/validate` is enforced server-side.
   - **Blocking:** AdminX now refuses any sign-in where `verify-code` returns tokens without `requires2FA`. It calls `/auth/logout` to end that session and shows the operator a message. Until this ask ships, no one can sign in to AdminX in REST mode.
   - Disable self-registration of privileged roles on `POST /auth/register` (`FND-001`).
4. **Step-up check for sensitive actions (new, blocking)**:
   - `POST /api/v1/auth/2fa/step-up`, authenticated, body `{ "code": "123456" }` (the current TOTP).
   - `200 { "stepUpToken": "<opaque>", "expiresInSeconds": 300 }` on a valid code. `400`/`401` on a wrong code. `429` with `Retry-After` after repeated failures.
   - AdminX asks for the code before role changes, bans, blacklist edits, revenue split / TDS / reserve config, manual P&L entries, PII unmask and TDS exports, and to unlock after the 15-minute idle lock. It sends the token as `X-Step-Up-Token` on every write.
   - The server should require a step-up token younger than 5 minutes on those `/admin/*` writes (or treat a session whose 2FA sign-in is younger than 5 minutes as fresh), and reject with `403 { "code": "STEP_UP_REQUIRED" }` otherwise. The client check alone is a convenience, not a control.
   - Until this endpoint exists, AdminX fails closed: those actions and the idle unlock are blocked with a plain message, and the operator must sign out and sign in again.
5. **CSRF (`X-CSRF-Token`)**:
   - Once auth moves to cookies, set a readable `XSRF-TOKEN` cookie and check it against the `X-CSRF-Token` header on every non-GET request. AdminX already sends it when the cookie exists. AdminX also sends `X-Requested-With: XMLHttpRequest` on writes.
6. **Cookie sessions on refresh and logout**:
   - AdminX calls `/auth/refresh` and `/auth/logout` with an empty body `{}` when it holds no refresh token, so both must accept the refresh token from the cookie. Align `SameSite` with the Supervisor Portal ask (`Strict` there, `Lax` above): one value for all staff consoles.
7. **IP Allowlist / VPN (`NFR-025`)**:
   - Restrict `/api/v1/admin/*` and deployed AdminX origin by IP allowlist or VPN where operationally feasible (`STAFF_IP_ALLOWLIST`).

---

## 2. Missing AdminX Endpoints (`AX-001` to `AX-010`)

None of `/api/v1/admin/*` exist in `assignX-backend` yet. When unimplemented, NestJS returns `404 Cannot GET /api/v1/admin/...`, and AdminX renders a neutral "Not connected yet" state without retrying.

### `GET /api/v1/admin/overview` (`AX-001`)
- **Roles:** `FOUNDER`, `ADMIN`
- **Response `200`:**
  ```json
  {
    "projectsByStatus": {
      "awaiting_quote": 10,
      "awaiting_payment": 14,
      "in_progress": 32,
      "in_review": 10,
      "delivered": 16,
      "completed": 104,
      "cancelled": 14
    },
    "queues": [
      { "queue": "quote", "label": "Quote queue", "count": 10, "breached": 4, "oldestAgeMinutes": 62, "slaTargetMinutes": 30 }
    ],
    "slaBreaches": [
      { "id": "br-1", "projectId": "...", "projectCode": "AX-000101", "projectTitle": "...", "queue": "quote", "overByMinutes": 32, "breachedAt": "2026-12-15T03:45:00.000Z", "escalatedTo": "QQD lead" }
    ],
    "stalledProjects": [],
    "revenue": { "todayInrMinor": 3000000, "monthInrMinor": 45200000, "capturedCountToday": 3, "capturedCountMonth": 42 },
    "alerts": [
      { "id": "alrt-1", "severity": "high", "type": "held_queue_age", "title": "...", "detail": "...", "since": "2026-12-15T03:30:00.000Z" }
    ],
    "totalProjects": 200,
    "activeProjects": 82
  }
  ```

### `GET /api/v1/admin/pnl` & `PUT /api/v1/admin/pnl/manual-entries` (`AX-002`)
- **Roles:** `FOUNDER`, `ADMIN` (`403` for `QQD`)
- **Ask for Decision 1 (33 / 33 / 34 split):** Add `supervisorShare` (integer INR minor units) to `totals`, `breakdown[]`, and `categoryMarginSeries[]`! Subtract `supervisorShare` alongside `doerCost` in `grossMargin`.
- **Query params:** `from=YYYY-MM-DD&to=YYYY-MM-DD&groupBy=category|supervisor|currency|urgency|doerLevel|acquisitionSource`
- **Response `200`:**
  ```json
  {
    "period": { "from": "2026-09-01", "to": "2026-12-15", "key": "2026-12", "label": "2026-09-01 to 2026-12-15" },
    "currenciesPresent": ["INR"],
    "totals": {
      "grossRevenue": 0,
      "refunds": 0,
      "netRevenue": 0,
      "doerCost": 0,
      "supervisorShare": 0,
      "paymentProcessing": 0,
      "chargebacks": 0,
      "creditsRedeemed": 0,
      "grossMargin": 0,
      "salaries": 0,
      "otherOpex": 0,
      "netMargin": 0
    },
    "breakdown": [
      { "key": "design", "label": "Design", "projects": 18, "grossRevenue": 0, "doerCost": 0, "supervisorShare": 0, "grossMargin": 0, "marginPct": 31.2 }
    ],
    "monthlyTrend": [],
    "categoryMarginSeries": []
  }
  ```
- **`PUT /api/v1/admin/pnl/manual-entries`** body: `{ "period": "2026-12", "salariesInrMinor": 18500000, "otherOpexInrMinor": 4200000, "reason": "..." }` (audited as `PNL_MANUAL_COST_UPDATED`). Also add `GET /api/v1/admin/pnl/manual-entries`.

### `GET /api/v1/admin/ledger` & `GET /api/v1/admin/ledger/:projectId` (`AX-003`)
- **Roles:** `FOUNDER`, `ADMIN`
- Align `ProjectStatus` (`awaiting_quote`, `awaiting_payment`, `in_progress`, `in_review`, `delivered`, `completed`, `cancelled`), `CancellationReason` (`client_cancelled`, `quote_expired`, `support_cancelled`, `refunded`), and `WorkCategory` slugs with the PRD §3.3 8-category configuration, and include `supervisorShareInr` on each ledger row.
- Detail response includes: `{ project, events, quotes, doers, transactions, payouts, refunds, reserve, invoices, flags, tickets, ratings, audit }`.

### `POST /api/v1/admin/people/search`, `GET /api/v1/admin/people`, `GET /api/v1/admin/people/:userId`, `POST /api/v1/admin/people/:userId/unmask-pii` (`AX-009`)
- **Roles:** `FOUNDER`, `ADMIN`
- **Privacy ask:** Provide `POST /api/v1/admin/people/search` `{ q, role, status, page }` so searching by email or phone never places PII into URL query strings or proxy access logs.
- `unmask-pii` `{ reason }` logs `PII_VIEWED` to `audit_logs` before returning decrypted PAN / payout account details.

### `GET /api/v1/admin/roles` & `POST /api/v1/admin/roles` (`AX-004`)
- **Authorization:** Only `FOUNDER` may `appoint` or `revoke` `QQD` and `ADMIN` (`403` for `ADMIN`, even though PRD §4.2 table listed Admin for QQD — documented open decision following FR-AX-003). `ADMIN` and `FOUNDER` may manage `SUPERVISOR` and `SUPPORT`.
- **Body:** `{ action: "appoint" | "revoke", email, fullName?, phoneE164?, role, reason }`
- **Errors:** `403` insufficient authority, `409` cross-surface identity clash (existing `CLIENT` or `DOER` email/phone), `422` revoking last `FOUNDER` or `SUPERVISOR` with active projects.

### `POST /api/v1/admin/ban`, `GET/POST /api/v1/admin/blacklist`, `DELETE /api/v1/admin/blacklist/:id` (`AX-005`)
- **Roles:** `FOUNDER`, `ADMIN` (`422` if target is staff)
- Removing a `DOER` must atomically: revoke access, hash PAN/phone/bank into `blacklist`, return active `ProjectDoer` allocations to supervisor sourcing queue, and queue a `BALANCE_SETTLEMENT` payout for `balanceAvailableInr` (`FR-AX-006`).
- Provide a Prisma `Blacklist` model (missing in current `schema.prisma`).

### `GET /api/v1/admin/config`, `GET /api/v1/admin/config/:key/history`, `PUT /api/v1/admin/config/:key` (`AX-006`)
- **Roles:** `FOUNDER`, `ADMIN` (`revenue_split` restricted to `FOUNDER` only)
- **Schema ask (`FND-006`):** Add `version Int @default(1)` to `Config` and a `ConfigHistory` table in `prisma/schema.prisma`.
- `PUT` body `{ value, expectedVersion, reason }` checks `expectedVersion`, returns `409` on conflict, validates schema, increments version, writes `ConfigHistory`, and appends `CONFIG_CHANGED` to `audit_logs`.
- Update TDS seed threshold default to `5000000` paise (INR 50,000 from FY 2025-26).

### `GET /api/v1/admin/audit` (`AX-007`)
- **Roles:** `FOUNDER`, `ADMIN`
- **Strictly read-only:** Never add `PUT`, `PATCH`, or `DELETE` endpoints on `/api/v1/admin/audit`. Enforce `BEFORE UPDATE OR DELETE` trigger on `audit_logs`.
- Query params: `actorId`, `role`, `action`, `targetType`, `targetId`, `from`, `to`, `cursor`, `limit`.

### `GET /api/v1/admin/exports/:type` & `GET /api/v1/admin/exports/jobs/:exportId` (`AX-008`)
- **Roles:** `FOUNDER`, `ADMIN`
- Types: `ledger | tds | gst | reconciliation | payouts | invoices | audit`; formats: `csv | xlsx`.
- Return file directly or `202 { exportId }` for background job polling. Log `EXPORT_PII` when `type === "tds"`. Reconcile totals to P&L for identical date windows.

### `GET /api/v1/admin/analytics/funnel` (`AX-010`)
- **Roles:** `FOUNDER`, `ADMIN`
- Query: `from`, `to`, `brand=assignx|dolancer`.
- Must never cross-link `assignx` and `dolancer` user IDs or include project descriptions, titles, chat bodies, or filenames.
