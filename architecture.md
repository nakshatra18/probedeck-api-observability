# ProbeDeck — Architecture

## Product and stack

ProbeDeck records real HTTP(S) checks, separates availability from latency health, maintains monitor state and incidents, and reports metrics only from persisted observations. It is a JavaScript pnpm workspace: React 19 + Vite client in `client/`, a separate Express 5 / Node.js API in `server/`, and MongoDB Atlas accessed through Mongoose. The client uses React Router, Axios, Recharts, Tailwind CSS utilities (scoped with a `tw-` prefix and no preflight reset), and Framer Motion for restrained transitions. The backend uses node-cron and optional Nodemailer SMTP delivery; Jest/Supertest tests use disposable MongoDB Memory Server.

## Runtime boundaries

- `client/` owns SPA views, route guards, session UI, chart/table interactions, and presentation. In development Vite listens on port 3000 and proxies `/api` to Express on port 4000. The API client also accepts optional `VITE_API_BASE_URL` for a separate API origin; credentialed CORS reflects only the configured exact `CLIENT_ORIGIN`.
- `server/` owns validation, authentication, owner-scoped operations, the HTTP checker, APIs, static production serving, notification preferences/delivery, and Mongoose models.
- In production the root multi-stage `Dockerfile` builds the React SPA and runs the Node API in one container. Express serves `client/dist` and same-origin `/api`; the process listens on `PORT` (default 3000 in the container) or the local `API_PORT` (default 4000). The health probe is `/api/health/live`.
- `server/src/worker/scheduler.js` starts from `server/src/server.js` only after Mongoose connects. It runs in the API process, polls every five seconds, processes due monitors in batches of at most 25, and uses cron-tick overlap suppression plus per-monitor MongoDB leases.
- MongoDB collections are independent `User`, `Monitor`, `CheckResult`, and `Incident` documents. Check results are not embedded in monitors. In production automatic Mongoose index creation is disabled at connection time and the app explicitly invokes each loaded model's `createIndexes()` after connecting.
- API startup fails closed if `MONGODB_URI` is absent or the initial connection fails; it does not listen or start the scheduler. Authentication requires a non-placeholder `JWT_SECRET` of at least 32 characters.

## Check and state-transition flow

1. A manual route or scheduler calls `runMonitorCheck`.
2. An atomic `findOneAndUpdate` claims the monitor when its lease is free; scheduled runs also require the monitor to be active and due. The lease expires after 45 seconds.
3. The URL is parsed as HTTP(S), checked for disallowed hostnames, resolved with all DNS answers, and rejected if any answer is not globally routable unicast. Requests are socket-pinned to a vetted address; redirects repeat validation and DNS resolution.
4. The checker uses a bounded request timeout (1–30 seconds), reads no more than 64 KiB, follows at most four redirects, and does not forward credentials or user-controlled headers. HTTP 200–399 is available; network, timeout, DNS/SSRF, response-size, and HTTP status failures produce a down result.
5. A binary `CheckResult` (`up` or `down`) is stored. Available checks compare measured response time to the monitor's `latencyThresholdMs`; the monitor becomes `degraded` only after `degradedAfterChecks` consecutive slow successes, and returns to `up` after a successful check below threshold. Availability/uptime outcomes remain independent of this latency state.
6. Monitor state/response fields are updated and the lease is released. A down transition from `up` or `degraded` opens one incident; an up result from `down` resolves open or acknowledged incidents. An initial `unknown` to `down` result is recorded without opening an incident because it is not a transition from known availability.
7. DOWN, recovery, and first-DEGRADED-cycle messages dispatch after persistence. Repeated failures do not send repeated messages; a performance alert re-arms only after latency returns below threshold. SMTP is best-effort, bounded, and not a durable queue.

The checker supports `GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`, and `OPTIONS`. It does not send user-provided headers or request bodies. Monitor intervals are 30–86,400 seconds; a 5-second scheduler poll may start a due check shortly after its exact due time.

## Data integrity and access control

- Every monitor, check-history, incident, dashboard aggregate, analytics query, and notification preference is scoped by authenticated owner ID. Mongoose ObjectId references connect records; deleting a monitor removes its check history and incidents.
- `CheckResult` has monitor/time and owner/time indexes; monitors are indexed for owner, active/due state, and lease lookup. A partial unique index enforces at most one open incident per monitor. Production startup provisions model-declared indexes through `createIndexes()`; the deploy database user therefore needs normal index-creation privileges.
- Passwords use bcrypt hashes. JWTs use HS256, expire after 12 hours, and are stored in an HttpOnly cookie. The UI receives a CSRF token; cookie-authenticated writes require matching `X-CSRF-Token` and CSRF cookie. The backend also accepts bearer JWTs.
- Profile updates validate name/email and enforce unique normalized email. Password changes verify the current password, store a new bcrypt hash, and rotate the current cookie/CSRF pair. Existing JWT sessions on other devices are not revoked; no token-version/revocation store exists.
- Express Helmet headers, strict Zod schemas, bounded JSON request bodies, rate-limited login/registration, and exact-origin credentialed CORS are applied. Cookie flags are explicit: local HTTP uses `COOKIE_SECURE=false` and `COOKIE_SAME_SITE=lax`; same-origin HTTPS uses `COOKIE_SECURE=true` and typically `COOKIE_SAME_SITE=lax`; cross-site HTTPS requires `none` plus `secure`.

## Analytics semantics and API additions

Dashboard counts reflect current stored monitor state, including paused monitors in the `paused` distribution bucket. Uptime uses actual `CheckResult` documents and `successful checks / total checks * 100`; an available result is HTTP 200–399, independently of latency degradation. Dashboard uptime and average latency use the last 24 hours. The response chart returns hourly buckets only where observations exist. Analytics accepts 1–90 days plus an optional owner-scoped monitor ID, compares the immediately preceding same-length period, and returns daily/per-monitor counts, min/max/average latency, MongoDB approximate P50/P95/P99, and slowest/fastest endpoints. P99 is withheld until at least 100 numeric latency samples exist. Zero-check periods remain `null`/empty; no observations are synthesized.

## Incident and notification semantics

Incidents include a title, description (while retaining the original `summary` for compatibility), severity, status (`open`, `acknowledged`, `resolved`), timestamps, and a derived duration. A unique partial index enforces one unresolved incident per monitor across open and acknowledged states. DOWN incidents default to critical. Acknowledgement requires the owner's session and CSRF token; recovery resolves either open or acknowledged incidents.

User email notifications default to off and include a configurable recipient plus DOWN, recovery, and performance preferences. Nodemailer uses `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, optional paired `SMTP_USER`/`SMTP_PASS`, and `SMTP_FROM` (falls back to the SMTP username). Missing SMTP configuration skips delivery. Send failures log only event/monitor ID or safe error name/code; they are contained and not retried. Real SMTP delivery has not been verified by the automated suite.

## Design system

- **Design movement:** restrained dark observability cockpit influenced by modern developer tools, with an editorial hierarchy rather than a generic admin template.
- **Core principles:** data provenance is visible; critical status is immediately scannable; dense history remains readable; actions are predictable, accessible, and reversible where possible.
- **Color philosophy:** deep navy keeps attention on signals; electric blue marks navigation and focus; green/red are reserved for persisted health states; amber/slate distinguish pending and paused without implying availability.
- **Layout paradigm:** persistent compact workspace rail beside a wide content column; metrics and contextual evidence panels form a layered workspace, with the monitor editor entering as a right-side drawer. Mobile collapses the rail behind a scrim and stacks content.
- **Signature elements:** small luminous workspace/status dots; fine blue-gray rules separating evidence; restrained glass-like topbar and drawer surfaces.
- **Interaction philosophy:** every control has a clear state, keyboard focus, success/error feedback, and confirmation for irreversible deletion. Charts and status changes use only backend data.
- **Animation:** short opacity/4–5px vertical transitions, slight card hover lift, drawer slide, and chart entrance; no continuous decorative motion. Respect `prefers-reduced-motion`.
- **Typography system:** native interface sans and compact monospaced labels for telemetry/HTTP values; short eyebrow labels carry navigation context while titles stay restrained.
- **Brand essence:** the focused operational console for developers who need trustworthy endpoint signals; precise, calm, dependable.
- **Brand voice:** concise and evidence-led. Examples: “No checks recorded yet.” / “This incident has 4 persisted checks.”
- **Wordmark and logo:** ProbeDeck wordmark with a radar mark, echoed in the collapsible sidebar and auth views.
- **Signature brand colors:** deep navy with signal blue and cyan; green, amber, and red identify distinct monitor states.

## Repository map

```text
client/src/App.jsx                 Lazy-loaded React route map
client/src/api/client.js           Axios cookie/CSRF client
client/src/auth/                   Session provider and protected routing
client/src/components/             Application shell, motion, toast/dialog/skeleton UI
client/src/pages/                  Auth, dashboard, monitor, incident, profile, analytics pages
client/src/styles.css              Responsive design system and tailored interaction styles
client/tailwind.config.cjs         Prefixed Tailwind configuration
server/src/config/                 Environment, Atlas connection, index provisioning
server/src/models/                 User, Monitor, CheckResult, Incident
server/src/routes/                 Auth/profile, monitor, overview/incident, and health routes
server/src/services/               Passwords, monitoring, HTTP checker, analytics
server/src/utils/                  Session, validation errors, SSRF and user views
server/src/worker/scheduler.js     node-cron loop
server/tests/                      Jest/Supertest integration suite
Dockerfile                         Multi-stage same-origin production container
requirements.md                    Product requirements and constraints
README.md                          Setup, API reference, tests, deployment and limitations
```

## Verification boundaries and limitations

Jest/Supertest uses `mongodb-memory-server`; it does not verify Atlas index provisioning, SMTP credentials/delivery, or deployment-specific TLS/cookie behavior. Those require runtime smoke tests. The scheduler is an in-process worker with DB-backed leases, not an independently deployed queue. There is no check-retention job, user-specified request headers/body/assertions, durable notification queue/retry, SMS/Slack integration, password recovery, cross-device JWT revocation, or shared distributed rate-limit store. See `README.md` for setup, API reference, and verification limits.
