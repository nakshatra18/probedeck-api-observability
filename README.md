# ProbeDeck

**API Health. Clearly in View.**

ProbeDeck is a JavaScript MERN application for API health monitoring and incident management. It records actual HTTP(S) checks in MongoDB Atlas, separates availability from latency health, detects state transitions, and calculates analytics only from persisted observations.

The frontend uses React and Vite. The backend is an Express/Node.js service using Mongoose.

## Features

- Email/password registration, login, logout, bcrypt password hashes, 12-hour JWT session cookies, CSRF protection, owner-scoped data, profile/email editing, and current-password-verified password changes.
- Monitor create/view/edit/delete, pause/resume, manual checks, HTTP(S), seven supported methods, configurable cadence/timeouts, per-monitor latency thresholds and consecutive slow-check limits, searchable lists, and persisted history.
- Actual backend checks store availability outcome, response time, HTTP status, timeout/error detail, and timestamps in separate MongoDB history documents. HTTP 200–399 is available; repeated successful responses over the configured latency threshold become `DEGRADED` without being counted as failed availability checks.
- `node-cron` scheduling starts only after MongoDB connects, suppresses overlapping checks, applies DNS-pinned SSRF protections, opens one incident on an UP/DEGRADED-to-DOWN transition, and resolves active incidents on recovery.
- Owner-scoped dashboard and analytics show totals, 24-hour status, selectable 24-hour/7-day/30-day or 1–90-day check aggregates, uptime and latency percentiles, per-monitor comparisons, and previous-period changes. No observations are synthesized.
- Incidents support open, acknowledged, and resolved states, severity, acknowledgement/resolution timestamps, duration, monitor/severity/status filters, and related check evidence.
- Optional Nodemailer SMTP alerts cover DOWN, recovery, and first DEGRADED transitions. Delivery requires server-side SMTP settings and explicit per-user opt-in; delivery errors never interrupt monitor processing.
- Responsive dark operations UI with status charts, Recharts, Tailwind utility support (prefixed and reset-free to retain current design), Axios, drawer-based monitor editing, route motion, skeletons, toasts, empty/error states, and confirmation dialogs.
- Multi-stage root Dockerfile builds the Vite application and runs the Express API serving the UI from one same-origin container.

## Problem statement

Teams need to know whether an API is reachable, how its response performance is changing, and when an outage recovers. A single successful HTTP response is not enough to represent sustained latency health, while synthetic historical values make dashboards untrustworthy.

## Solution

ProbeDeck runs bounded scheduled and manual HTTP(S) checks, stores each real result, separates availability from sustained latency degradation, transitions incidents, and derives dashboard/analytics metrics from owner-scoped MongoDB records. Optional SMTP notifications are event-driven and best-effort.

## Technology stack

- **Frontend:** React 19, Vite, React Router, Axios, Recharts, Lucide, Framer Motion, and prefixed Tailwind utilities.
- **Backend:** Node.js, Express 5, Mongoose, Zod, node-cron, Nodemailer, bcrypt, and JSON Web Tokens.
- **Data and verification:** MongoDB Atlas; Jest, Supertest, and disposable MongoDB Memory Server.
- **Runtime:** pnpm workspace and a multi-stage Dockerfile for same-origin SPA/API serving.

## Requirements

- Node.js 20 or newer.
- pnpm 11.25.0 (pinned in `package.json`).
- MongoDB Atlas cluster, database user, and network-access rule that permits the API host. No local database or substitute database is configured.

## Local setup

From the repository root:

```bash
corepack enable
corepack prepare pnpm@11.25.0 --activate
pnpm install
cp server/.env.example server/.env
```

Set `MONGODB_URI` in `server/.env` to the connection string Atlas shows under **Connect → Drivers**. Create a database user in Atlas, select a database name in the URI, and allow the API machine's outbound IP in **Network Access**. URL-encode reserved characters in the database username/password.

Do not paste credentials into Git, chat logs, Vite variables, or the Docker image. Startup fails closed if the initial database connection is unavailable.

Generate a random signing secret:

```bash
openssl rand -hex 32
```

Set that output as `JWT_SECRET` in `server/.env`; keep the file private. For local plain HTTP, keep `COOKIE_SECURE=false` and `COOKIE_SAME_SITE=lax`.

Email is optional. Follow the [Gmail SMTP setup](#gmail-smtp-setup) section, configure all six `SMTP_*` variables in the backend environment, then sign in, set the notification recipient, and enable preferences under **Settings**.

The test-email endpoint sends only to that saved recipient. No SMTP credentials are sent to the browser.

A real Gmail SMTP test email was successfully sent and received during local verification. This confirms the configured SMTP test-email path, but does not by itself verify the complete automated DOWN, recovery, and DEGRADED notification lifecycle.

Run both services from the repository root:

```bash
pnpm dev
```

Open `http://localhost:3000`. Vite serves the React UI and proxies `/api` to Express on `http://127.0.0.1:4000`. Keep `API_PORT=4000` unless you also change `client/vite.config.js`.

To start only one development service, run:

```bash
pnpm --filter @api-sentinel/server dev
pnpm --filter @api-sentinel/client dev
```

The frontend expects the API on port `4000` unless its Vite proxy configuration is changed.

### Useful commands

```bash
pnpm install   # restore workspace dependencies
pnpm test      # Jest/Supertest; uses disposable mongodb-memory-server
pnpm check     # client production build plus server checks
pnpm build     # client production build only
```

API startup requires a valid `MONGODB_URI` and a successful initial database connection; otherwise the process exits non-zero before listening and the scheduler remains stopped.

After successful startup, `/api/health/live` reports process liveness and `/api/health/ready` reports database readiness.

The Jest suite uses a temporary in-memory MongoDB and does not read/write Atlas. `mongodb-memory-server` may download a MongoDB binary on its first test run.

## Environment variables

| Variable | Required | Purpose / example |
|---|---|---|
| `MONGODB_URI` | For persistence/live monitoring | Atlas SRV connection URI. Set in the backend runtime only. |
| `API_PORT` | No | Local Express listen port, default `4000`; standard `PORT` takes precedence when supplied by a container host. |
| `PORT` | No | Container listen port; Docker defaults to `3000`. |
| `NODE_ENV` | No | `development` locally; `production` in deployment. |
| `CLIENT_ORIGIN` | For cross-origin UI/API | Exact allowed browser origin; local default `http://localhost:3000`. Same-origin deployment does not need a wildcard. |
| `JWT_SECRET` | For auth | Random value of at least 32 characters; never commit or bundle it. |
| `COOKIE_SECURE` | HTTPS deployment | `false` for local HTTP; `true` for HTTPS. |
| `COOKIE_SAME_SITE` | No | `lax` for local or same-origin HTTPS; use `none` with `COOKIE_SECURE=true` only when cross-site cookie use is necessary. |
| `VITE_API_BASE_URL` | No | Optional public API origin at build time; leave unset for Vite proxy and same-origin container. Contains no secret. |
| `SMTP_HOST` | When email is enabled | Gmail: `smtp.gmail.com`. |
| `SMTP_PORT` | When email is enabled | Gmail STARTTLS: `587`. |
| `SMTP_SECURE` | When email is enabled | Set explicitly to `false` for port 587; use `true` only with implicit-TLS port 465. |
| `SMTP_USER` | When email is enabled | Gmail account address used for SMTP authentication. |
| `SMTP_PASS` | When email is enabled | Google App Password; never use the normal account password. |
| `SMTP_FROM` | When email is enabled | Sender address; for Gmail, use the same account as `SMTP_USER`. |

Cookie attributes are explicit; they are not inferred from `NODE_ENV` or an internal proxy protocol. Embedded cross-site Preview may require `COOKIE_SAME_SITE=none` and `COOKIE_SECURE=true`, though browser third-party-cookie restrictions can still block cookies.

## Gmail SMTP setup

1. Enable 2-Step Verification on the Google account that will send ProbeDeck notifications. Create a Google App Password for this application; use that generated password, not the Google account password. Remove spaces shown in Google's grouped display before setting `SMTP_PASS`. Google Workspace administrators may disable App Passwords.
2. Set these values in the private `server/.env` file or the deployment's backend secret store. The `.env.example` contains placeholders only:

```dotenv
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-address@gmail.com
SMTP_PASS=your-16-character-google-app-password
SMTP_FROM=your-address@gmail.com
```

3. Restart the API after changing the environment. Open **Settings → Email notifications**, configure the notification recipient and preferences, and save. The API reports missing/invalid variable names only; it never returns configured values.
4. Click **Send test email**. The API performs a real SMTP transport verification, then sends a fixed test message only to the saved notification recipient. Success is shown only after Nodemailer reports the send operation completed. Also check Gmail Sent and the recipient inbox/spam folder.

**Verification result:** A real test email was successfully sent through the configured Gmail SMTP account and received in the Gmail inbox during local testing. This verifies the SMTP test-email flow. Automated DOWN, recovery, and DEGRADED notification cycles still require separate end-to-end verification.

The account has no independent email-address verification workflow. A test email can only go to the recipient address saved to that account, but ownership of that address is not verified by ProbeDeck. SMTP verification or sending errors are logged with only safe error names/codes; the frontend receives generic failure feedback.

## Architecture

```mermaid
flowchart LR
  Browser["React + Vite SPA"] -->|"same-origin /api, cookies + CSRF"| API["Express / Node"]
  API --> Auth["JWT / bcrypt / owner-scoped services"]
  API --> Mongo[("MongoDB Atlas via Mongoose")]
  Cron["node-cron after DB connect"] --> Due["Due-monitor query"]
  Due --> Lease["Atomic per-monitor lease"]
  Lease --> Checker["HTTP(S) checker + DNS/SSRF guard"]
  Checker --> Result["CheckResult history"]
  Result --> Transition["Availability + latency state transition"]
  Transition --> Mongo
  API --> Aggregates["Dashboard + analytics"]
  Aggregates --> Mongo
  Transition --> Alerts["Optional SMTP notifications"]
  Alerts --> SMTP["Configured mail provider"]
```

More details and design decisions are in [`architecture.md`](architecture.md); product scope is in [`requirements.md`](requirements.md).

## Application workflow

1. A user registers or signs in; the API issues an HttpOnly JWT cookie and CSRF token.
2. The user creates a monitor with a public HTTP(S) URL, method, schedule, timeout, and optional latency policy.
3. A manual request or the scheduler claims a MongoDB lease, validates the target/DNS/redirects, runs a bounded check, and stores the real result.
4. Availability remains `up`/`down`; repeated slow successful checks can mark the monitor `degraded`. DOWN/recovery transitions update one active incident and can dispatch one event email per transition when SMTP and user preferences are configured.
5. Dashboard and analytics pages query owner-scoped persisted data. With no checks, metrics stay empty or null instead of showing sample values.

## Backend architecture

Express routes apply Zod validation, session/CSRF checks, owner scoping, and centralized error responses.

Authentication and notification preferences live in the auth router; monitor CRUD and history use the monitor services; overview/analytics and incident lifecycle endpoints use owner-scoped aggregations.

The monitoring service claims a MongoDB lease, calls the bounded SSRF-aware HTTP checker, persists a `CheckResult`, updates monitor state, and handles incident transitions. The scheduler calls the same service for due monitors. Nodemailer delivery runs after state persistence and is deliberately best-effort.

## Database models

- **`User`:** normalized account email and bcrypt password hash, plus email-notification opt-in, recipient, and per-event preferences. SMTP credentials are never stored in MongoDB.
- **`Monitor`:** owner, HTTP(S) URL/method, cadence/timeout, latency threshold and required consecutive slow checks, current availability/performance state, latest result fields, and scheduler lease fields.
- **`CheckResult`:** one immutable observation per run, scoped to owner and monitor, with `up`/`down` availability outcome, timestamp, response time, status, and safe error fields. It is not embedded in the monitor.
- **`Incident`:** owner/monitor, title/description, severity, open/acknowledged/resolved state, start/acknowledgement/resolution timestamps, and summary. A partial unique index prevents multiple active incidents for one monitor.

## Security considerations

Passwords are bcrypt-hashed. JWT sessions use an HttpOnly cookie; unsafe cookie-authenticated requests require the matching CSRF cookie/header.

API queries enforce user ownership, schemas reject unknown fields, and login/registration/test-email routes are rate-limited.

Monitor URLs reject credentials and local/private/reserved destinations; DNS results and each redirect are revalidated, requests are pinned to a vetted public IP, timeouts are bounded, and response bodies are capped.

Notification settings and test-mail routes are authenticated; SMTP values remain server-side, logs omit credentials, and test email is sent only to the requesting user's saved recipient. ProbeDeck does not independently verify mailbox ownership.

## API reference

All endpoints begin with `/api`. JSON errors use:

```json
{
  "error": {
    "code": "...",
    "message": "..."
  }
}
```

Cookie-authenticated writes require the CSRF token returned by login/registration in `X-CSRF-Token`; the Axios client handles cookies and that header.

| Method | Path | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/health/live` | Public | Process liveness (does not mean Atlas is connected). |
| `GET` | `/api/health/ready` | Public | Database readiness; `503` while disconnected. |
| `POST` | `/api/auth/register` | Public | Create account; `{name,email,password}`; password 8–72 characters. |
| `POST` | `/api/auth/login` | Public | Start session; `{email,password}`. |
| `GET` | `/api/auth/me` | Session | Current account and CSRF token. |
| `PATCH` | `/api/auth/me` | Session + CSRF | Update `{name}` and/or `{email}`. |
| `PATCH` | `/api/auth/password` | Session + CSRF | Change `{currentPassword,newPassword}`; rotates current session cookie. |
| `POST` | `/api/auth/logout` | Session + CSRF | Clear current session cookies. |
| `GET` | `/api/monitors?search=&status=&page=&limit=` | Session | Owner's monitor list; states: `all`, `up`, `down`, `degraded`, `unknown`, `paused`. |
| `POST` | `/api/monitors` | Session + CSRF | Create `{name,url,method,intervalSeconds,timeoutMs,latencyThresholdMs,degradedAfterChecks}`. |
| `GET` | `/api/monitors/:monitorId` | Session | Owner's monitor and summary. |
| `PATCH` | `/api/monitors/:monitorId` | Session + CSRF | Update fields, latency policy, or `{isActive:false/true}` to pause/resume. |
| `DELETE` | `/api/monitors/:monitorId` | Session + CSRF | Delete monitor and associated history/incidents. |
| `POST` | `/api/monitors/:monitorId/check` | Session + CSRF | Run one actual check now; `409` if a check is already running. |
| `GET` | `/api/monitors/:monitorId/history` | Session | Up to 100 latest persisted check results. |
| `GET` | `/api/dashboard` | Session | Current counts/distribution, 24-hour check metrics, response trend, recent persisted check activity, recent incidents, and monitors. |
| `GET` | `/api/analytics?days=7&monitorId=` | Session | Owner-scoped uptime/check counts, latency min/max/average/P50/P95/P99, per-monitor comparisons, slowest/fastest endpoints, and preceding-period deltas. `days` is 1–90; P99 is withheld until 100 latency samples. |
| `GET` | `/api/incidents?status=&severity=&monitorId=&search=&page=&limit=` | Session | Owner-scoped incident list and filters; states are `open`, `acknowledged`, `resolved`. |
| `GET` | `/api/incidents/:incidentId` | Session | Owner-scoped incident details plus checks in its incident window. |
| `POST` | `/api/incidents/:incidentId/acknowledge` | Session + CSRF | Acknowledge an open incident. |
| `POST` | `/api/incidents/:incidentId/resolve` | Session + CSRF | Resolve an open or acknowledged incident. |
| `GET` / `PATCH` | `/api/auth/notifications` | Session / Session + CSRF | Read or update email recipient, opt-in, and DOWN/recovery/performance preferences. |
| `POST` | `/api/auth/notifications/test` | Session + CSRF, rate-limited | Verify SMTP and send the fixed test message only to the authenticated user's saved notification recipient. |

Supported checker methods are `GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`, and `OPTIONS`. Intervals are 30–86,400 seconds; timeouts are 1,000–30,000 ms. HTTP 200–399 is up after allowed redirects are followed. Every redirect is revalidated, DNS is pinned to a vetted public address, response reads are capped at 64 KiB, and user credentials/headers/body are not forwarded.

## Testing and verification

Jest/Supertest integration tests cover authentication/cookies/CSRF, notification preferences and test-email authorization, mocked SMTP configuration/verification/send/failure handling, threshold-based degraded transitions, alert deduplication/re-arming/failure containment, owner-scoped CRUD and analytics, empty periods, response-time percentiles, incident acknowledgement/recovery/uniqueness, timeouts, response-size limits, DNS/redirect SSRF protection, scheduler cadence/overlap, readiness/liveness, and CORS.

Tests use disposable MongoDB Memory Server and controlled HTTP fixtures; no real SMTP credentials are needed and fixture records are not used in app-facing metrics.

Latest executed automated verification:

- `pnpm test` — passed **8 suites / 57 tests**.
- `pnpm check` — passed the Vite production build and server syntax checks.
- `pnpm build` — passed the client production build.

A separate real Gmail SMTP test email was successfully sent and received during local verification. The automated test suite uses mocked SMTP and does not itself verify external email delivery.

### Manual notification verification

Use only a monitor endpoint you control and can deliberately switch between HTTP 200, HTTP 503, and a delayed response. Enable notifications and click **Send test email** first. Do not generate fake database history or use a third-party endpoint you do not control.

- **Test A — DOWN:** run a check against the healthy endpoint and confirm UP. Change the controlled endpoint to return HTTP 503, update the monitor if needed, and trigger a manual check. Confirm one DOWN incident and one DOWN email.
- **Test B — duplicate suppression:** trigger additional checks while the endpoint remains at 503. Confirm check history continues growing but no additional DOWN email is sent for that same outage.
- **Test C — recovery:** restore the controlled endpoint to HTTP 200 and trigger a check. Confirm the incident resolves and one recovery email arrives with recovery time and incident duration.
- **Test D — DEGRADED:** set a latency threshold and consecutive-check count on a controlled endpoint. Keep each response slower than the threshold but within the request timeout, then run enough checks to reach the configured count. Confirm DEGRADED and one performance email. Return latency below threshold to clear the state before testing a new alert cycle.

Do not treat a successful transporter creation or `verify()` handshake by itself as successful email delivery. The test endpoint reports success only after the actual test `sendMail` call resolves.

## Atlas and SMTP verification boundaries

Atlas connectivity was previously confirmed in the local development environment, but the committed automated tests still use disposable MongoDB Memory Server. Production Atlas access, index provisioning, sustained live monitoring, and the public container deployment remain unverified.

A real Gmail SMTP test email was successfully sent and received during local testing. The complete automated DOWN, recovery, and DEGRADED notification lifecycle has not yet been independently verified end to end.

Production index provisioning and live monitor checks must also be verified in the target runtime.

Production startup explicitly creates model-declared indexes after MongoDB connects. The Atlas database user must be permitted to create indexes; confirm this during the first deployment and inspect logs/readiness if index creation fails.

## Prepare and deploy (not published from this workspace)

The root `Dockerfile` is a multi-stage production build that compiles the existing Vite client, installs only backend production dependencies in the runtime image, and serves the SPA and `/api` from one Express origin.

It honors `PORT` (default `3000`) and has an unauthenticated `/api/health/live` container health check. This workspace has not built/pushed a public image or deployed it.

1. Create an Atlas cluster and database user; set a restrictive Atlas Network Access rule for the deployment host's outbound IP/range. Put the Atlas URI in the host's runtime secret store as `MONGODB_URI`, not in a Docker `ARG`, frontend variable, or committed file.
2. Generate `JWT_SECRET` with `openssl rand -hex 32`. Configure `NODE_ENV=production`, that secret, `COOKIE_SECURE=true`, and `COOKIE_SAME_SITE=lax` for same-origin HTTPS; set the `PORT` expected by the container platform (the image defaults to `3000`). Do not set `VITE_API_BASE_URL` for the same-origin container build.
3. Build/test locally:

   ```bash
   docker build -t probedeck:local .
   ```

   Optional local image check after configuring a private environment file:

   ```bash
   docker run --rm -p 3000:3000 --env-file /secure/path/probedock.env probedeck:local
   ```

   Verify `/api/health/live` and `/api/health/ready` are both 200. Initial Atlas connection must succeed before the process listens; if a connection drops after startup, readiness becomes 503.
4. Push the image to the chosen container registry, deploy it with the container port and health path above, add runtime secrets in that platform's secret/environment settings, then inspect startup logs and readiness. Do not use demo checks; create an authorized monitor and verify actual status/latency/check-history documents.
5. Keep this app unpublished until the full runtime test above passes. This repository does not automatically publish a project or create an Atlas cluster.

## Custom domain

For a generic container host, first deploy and verify the platform's service hostname and HTTPS certificate. In that host's domain settings, add the exact hostname, then copy the DNS record name/value it provides into the authoritative DNS provider for that domain.

Do not invent a CNAME/A target: use the hosting provider's current values. Wait for TLS/DNS validation, then load the custom hostname and verify `/api/health/live`, `/api/health/ready`, login cookies, and SPA deep links.

Keep the client and API same-origin when possible; if separate, set `CLIENT_ORIGIN` to the exact frontend origin, set `VITE_API_BASE_URL` at frontend build time to the API origin, and use secure cross-site cookie settings only when required.

For a Manus-hosted publication, publish a verified checkpoint first. Then open the project's **Dashboard → Settings → Domains**, add the hostname, and follow the DNS values shown there at your DNS provider. Do not guess hostnames or DNS targets. This workspace has not been published or connected to a custom domain.

## Screenshots and demo

The following screenshots demonstrate the ProbeDeck application interface and its core capabilities.

### Dashboard
![ProbeDeck Dashboard](screenshots/dashboard.png)

### API Monitors
![ProbeDeck Monitors](screenshots/monitors.png)

### Incident Management
![ProbeDeck Incident Management](screenshots/incident-management.png)

### Analytics
![ProbeDeck Analytics](screenshots/analytics-overview.png)

### Notification and Security Settings
![ProbeDeck Settings](screenshots/settings-notifications.png)

**Note:** Screenshots show local demonstration data. They do not represent production monitoring results.

## Code0 and Development Activity Record

Code0 was used as an AI-assisted development tool during ProbeDeck's implementation and refinement.

| Development Activity | How Code0 Helped | Verification / Outcome |
|---|---|---|
| Backend API development | Assisted with API implementation, authentication, and database-related logic. | Backend functionality covered by automated tests. |
| Monitoring and latency detection | Helped refine availability checks, latency thresholds, and degradation handling. | Tested monitoring transitions and recovery scenarios. |
| Uptime and latency analytics | Assisted with analytics calculations, percentile metrics, and edge-case handling. | Tests covered empty periods and P99 sample requirements. |
| Incident management and notifications | Helped implement incident lifecycle logic and SMTP notification functionality. | Added tests for incident transitions and notification behaviour. |
| Security and debugging | Assisted with SMTP validation, authenticated test-email functionality, CSRF protection, and rate limiting. | Automated checks passed; a real SMTP test email was received in Gmail. |

**Validation:** The final backend test run reported 57 passing tests across 8 suites. Project checks and the frontend production build also passed. These were automated development-environment checks, not an independent audit.

**Known limitations:** The complete live DOWN/recovery/DEGRADED notification lifecycle has not yet been verified, and the application is not deployed to production.

## Known limitations

- Atlas connectivity was confirmed in the local development runtime. Production Atlas access/index provisioning, sustained live monitoring, and the public container deployment remain unverified.
- The scheduler runs in the API process. MongoDB leases and the open-incident unique index protect overlapping workers, but this is not a separate queue service. Each poll considers at most 25 due monitors.
- The checker does not support custom request headers, bodies, or body assertions. Notifications currently support SMTP email only; delivery is not queued or retried after provider/process failure.
- Check history has no automatic retention policy. Monitor history is limited to the latest 100 records and is not paginated.
- Authentication has no password recovery. Password changes rotate the current session cookie but do not revoke JWTs on other devices; the process-local auth rate limit is not shared among replicas.
- Analytics group only recorded observations; uptime is not a synthetic availability estimate for time periods with no checks.

## Future improvements

- Add durable notification queueing, retry/backoff, delivery audit history, and recipient mailbox verification.
- Add check-history pagination/retention, stronger incident reporting, and distributed rate limiting for multi-instance deployments.
- Add optional assertions/request configuration behind a carefully reviewed security model, plus more accessibility and authenticated end-to-end UI coverage.