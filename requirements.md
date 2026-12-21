# ProbeDeck — Requirements

## Product
ProbeDeck is an API health monitoring and incident management platform with the tagline “API Health. Clearly in View.” Keep the existing codebase, use understandable modular JavaScript, and verify observable behavior before describing it as complete.

## Architecture
- MongoDB Atlas through Mongoose; Express/Node API; React with Vite; frontend and backend source remain separate.
- JavaScript only, not TypeScript. Do not replace the existing MERN architecture with another framework, database, or proprietary service.
- Use React Router, Recharts, Axios, node-cron, Jest/Supertest, Tailwind CSS, and tasteful Motion/Framer Motion effects where appropriate.

## Product experience
- Premium responsive dark-navy SaaS UI with blue/cyan accents, distinct UP/DOWN/DEGRADED/PAUSED indicators, restrained surfaces, clear typography, and collapsible desktop plus mobile navigation.
- Pages: login, registration, dashboard, monitors, monitor add/edit/detail/history, incidents and incident detail, analytics, settings, and profile/account management.
- Dashboard contains current totals (including degraded monitors and active incidents), persisted-check uptime and response-time trends, incidents, status distribution, and recent persisted monitoring activity.
- Analytics supports 24-hour, 7-day, and 30-day views, optional monitor scoping, previous-period comparison, latency percentiles, and slowest/fastest monitor comparisons. P99 remains unavailable until at least 100 latency samples exist.
- Optional SMTP email notifications are controlled by server environment configuration and explicit per-user preferences. DOWN, recovery, and performance alerts are transition-based; delivery errors never interrupt check or incident processing.
- Include real loading skeletons, helpful empty/error states, toast feedback, accessible destructive confirmation, searchable/filterable lists, animated route/chart/card interactions, and a sliding monitor editor.
- Avoid decorative nonfunctional controls, fabricated metrics, sample monitoring results, and hardcoded secrets.

## Functional requirements
- Registration/login/logout, bcrypt password hashing, JWT sessions, protected routes, owner-scoped data, profile/email editing, and password change with current-password verification.
- Create, view, edit, delete, enable/disable, and manually check HTTP/HTTPS monitors; support GET/POST/PUT/PATCH/DELETE, validated cadence and timeout values.
- Configure per-monitor latency thresholds and consecutive slow checks; show availability and degraded performance as separate states.
- Actual backend HTTP checks record elapsed time, status codes, failures and timeouts in separate MongoDB check-history documents.
- node-cron checks begin only after the database connects; overlap is prevented. UP/DEGRADED-to-DOWN opens one incident; recovery resolves open or acknowledged incidents; duplicate active incidents are prevented.
- Incidents support open, acknowledged, and resolved states, severity, timestamps, elapsed duration, and owner-scoped status/severity/monitor filters.
- HTTP 200–399 is available. A monitor becomes degraded only after its configured number of consecutive available checks exceed its latency threshold; one-off slow checks do not change availability.
- Validate public URL targets and protect against SSRF, private/loopback/link-local/metadata destinations, unsafe DNS, redirects, oversized and slow responses.
- Dashboard and analytics use actual persisted observations only. Empty observations stay null/empty rather than being synthesized.

## Data and security
- Separate User, Monitor, CheckResult, and Incident Mongoose models with references/indexes; no unlimited embedded check arrays.
- Validate inputs, enforce ownership on the server, use centralized API errors, exact-origin credentialed CORS, CSRF protection for cookie-authenticated writes, and do not forward monitored service credentials.
- Keep Atlas, signing, and optional SMTP credentials in runtime environment variables; never bake secrets into frontend bundles, repository files, or images.
- Ensure production index definitions are provisioned after connection and production liveness remains separate from database readiness.

## Delivery and verification
- Local run commands, environment setup, API documentation, architecture, tests, known limitations, deployment preparation, and custom-domain guidance belong in project documentation.
- Verify Jest/Supertest behavior, dependency installation, client build, JavaScript syntax, responsive presentation, and browser interactions. Explicitly distinguish disposable-memory tests/browser-preview checks from Atlas and SMTP verification.
- Prepare but do not publish any public deployment until the implementation is verified and a real Atlas connection plus real health checks can be tested. Do not claim live monitoring is verified without those checks.
- Preserve existing working features; implement changes in phases and test after major phases.
