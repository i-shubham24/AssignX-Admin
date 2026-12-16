# AdminX (Assign Experts Control Console)

Founder and Admin control console for the Assign Experts platform. AdminX observes the business, configures business rules without deploys, audits privileged actions, and manages roles, bans, P&L, and statutory exports.

## Stack

- React 19, Vite 7, TypeScript (strict), Tailwind CSS v4
- TanStack Query v5, Zustand (UI state only), Radix UI, Framer Motion, Recharts, Sonner, Zod

## Environment Variables

Only the following variables are used:

- `VITE_BACKEND_MODE`: `demo` (in-memory seeded store) or `rest` (NestJS backend calls). Read at build time: a REST build contains no demo store, seed data or demo sign-in. Unset means demo for `npm run dev` and `--mode demo`, REST for every other build.
- `VITE_API_BASE_URL`: Base URL for `assignX-backend`, e.g. `http://localhost:3000/api/v1`
- `VITE_APP_ENV`: `development` | `staging` | `production`

Copy `.env.example` to `.env.local` for local overrides.

## Scripts

- `npm run dev` - Start Vite dev server at `http://127.0.0.1:3300` (demo mode)
- `npm run dev:rest` - Start dev server in REST mode
- `npm run build` - Production TypeScript + Vite build
- `npm run build:demo` - Demo mode build
- `npm run typecheck` - TypeScript strict check
- `npm run lint` - ESLint check
- `npm run test` - Run Vitest unit and UI verification tests
- `npm run verify` - Run typecheck, lint, test, secret scan, copy guard, security scan, build, and dist scan
- `npm run check:rest-build` - Build in REST mode and fail if any demo code or seed data is in the bundle
- `npm run audit` - Audit production dependencies (CI runs all three)

## Security & Deployment Notes

- **Network Restriction:** AdminX and `/api/v1/admin/*` must be restricted by IP allowlist or corporate VPN where operationally feasible.
- **Security Headers:** `vercel.json` enforces `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `X-Robots-Tag: noindex, nofollow, noarchive`.
- **Tokens & Idle Timeout:** Access tokens are kept strictly in memory (never `localStorage`), with a 15-minute idle lock and step-up authenticator re-authentication before sensitive role, moderation, revenue-split, or PII actions. Migration to HTTP-only SameSite cookies is tracked in `docs/BACKEND-ASKS.md`.
- **Fails closed in REST mode:** sign-in is refused if the backend doesn't ask for the authenticator code, and step-up and idle unlock are checked by `POST /auth/2fa/step-up`. Until the backend ships those (see `docs/BACKEND-ASKS.md`), REST sign-in and sensitive actions are blocked on purpose.
- **Backend Alignment:** Missing backend endpoints and DTO asks are documented in `docs/BACKEND-ASKS.md`.
