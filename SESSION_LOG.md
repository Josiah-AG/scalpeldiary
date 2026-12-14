# ScalpelDiary session log

This is the ongoing record of project work requested by the owner. Append entries chronologically. Dates use Africa/Addis_Ababa (EAT).

## Entry format

- **Date / task:** When and what the owner requested.
- **Changes and reason:** What actually changed, including affected file paths.
- **Validation:** Commands or checks performed and their results; distinguish static checks from runtime verification.
- **Outcome / next steps:** Current state, unresolved concerns, and remaining work.

## 2026-10-07 — Initial project review and logging setup

**Request:** Locate ScalpelDiary, understand the app file by file before the next development task, and maintain a log of every future update.

**Baseline:** `/Users/josiah-ag/Documents/IT Projects/ScalpelDiary`; Git HEAD `d77c460` (`fix: move typescript and @types to dependencies for Railway build`). The working tree was clean before this session.

**Review performed:**

- Reviewed frontend entry points, routing, state, API integration, every page/component module, shared utilities, and PWA behavior. Large TSX files were inspected through their logic and extracted JSX behavior as well as targeted source reads.
- Traced all backend route modules, authentication, PostgreSQL access, notifications, scheduler, migration/schema variants, seed and maintenance scripts.
- Compared the three shared runtime files with their backend copies: all three pairs currently match byte for byte. Inspected the requirements JSON structure and the differing historical backup.
- Inspected build/deployment configuration, package manifests and lockfile structure, environment variable names, and setup scripts. Secret values were not copied into review artifacts.
- Read the original three-page project specification as extracted text. Catalogued historical Markdown notes and HTML tutorials by topic/structure. Screenshots and visual assets were inventoried; this was not a screenshot-by-screenshot visual audit. Dependencies, generated output, Git internals, and operating-system metadata were excluded from application source review.
- Captured architecture, workflow relationships, and existing source-level concerns in `docs/APP_MAP.md`, with individual file entries in `docs/FILE_INVENTORY.md`.

**Files added:**

- `AGENTS.md`: makes the owner's session-log requirement persistent for future project work.
- `SESSION_LOG.md`: this ongoing record and its entry format.
- `docs/APP_MAP.md`: app architecture, feature ownership, implementation caveats, and validation baseline.
- `docs/FILE_INVENTORY.md`: individual repository-file inventory with review scope and source metadata.

**Validation:**

- `node client/node_modules/typescript/bin/tsc --project client/tsconfig.json --noEmit` — passed, exit 0.
- `node server/node_modules/typescript/bin/tsc --project server/tsconfig.json --noEmit` — passed, exit 0.
- No automated test script is declared in the three package manifests. Existing database/API probes were inspected, not executed.
- No application server, database migration, seed, production endpoint, or push notification was run. Browser flows and deployed database state remain unverified.
- `git diff --check` — passed for tracked changes; all four additions were still untracked. A separate whitespace/content check covered the new Markdown files.
- Final Git status showed exactly the four new documentation files listed above; no existing application file was modified. The inventory contains 327 pre-existing project files, including 60 frontend TypeScript modules, 55 backend TypeScript modules, 140 Markdown reference notes, and 34 visual assets.

**Outcome:** Initial source review completed; only project documentation was added. Existing implementation concerns were recorded without changing application behavior. Awaiting the owner's next task; future updates must be appended here.

## 2026-10-07 — Production supervisor credential and management-access check

**Request:** Test every supervisor login supplied in the owner’s image and identify successful logins, management access, and rejected credentials.

**Method:** One login attempt for each of the 27 listed accounts, using the credentials exactly as supplied. The source image repeats row number 14, so it contains 27 accounts despite ending at 26. Tested the production API configured in `client/.env.production` (`https://scalpeldiary-production.up.railway.app/api`). For every successful login, checked `/users/me` and the protected `/users/management/stats` endpoint. Tokens remained in process memory; no passwords, tokens, or management-response contents were saved.

**Completed:** 2026-10-07 10:51:33 EAT.

**Results:** 24 accepted logins, all SUPERVISOR role. Two have management access: Dr. Gezahegn and Dr. Surafel. The other 22 successful accounts returned management-access flag false and HTTP 403 from the management endpoint. Three supplied credential pairs returned HTTP 401 / Invalid credentials. Their role and management status could not be verified.

| Account | Login | Management access |
| --- | --- |
| Dr. Addisu | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Anwar | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Ashenafi | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Beimnet | Rejected (401: Invalid credentials) | Unknown — login rejected |
| Dr. Bethlehem | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Chuchu | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Daniel | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Erdachew | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Fiseha | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Fitsum | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Getachew | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Getnet | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Gezahegn | Accepted (200) | Yes — flag true, endpoint 200 |
| Dr. Mekdelawit | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Micheal | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Misganaw | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Oumer | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Salahidin | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Saleamlak | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Surafel | Accepted (200) | Yes — flag true, endpoint 200 |
| Dr. Tadesse | Rejected (401: Invalid credentials) | Unknown — login rejected |
| Dr. Terefe | Rejected (401: Invalid credentials) | Unknown — login rejected |
| Dr. Tesfamicheal | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Tsion | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Wondwossen | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Yosan | Accepted (200) | No — flag false, endpoint 403 |
| Dr. Zeynedin | Accepted (200) | No — flag false, endpoint 403 |

**Changes / side effects:** App source, passwords, and account permissions were not changed. Successful logins invoke the existing production login-session/activity logging; the request device metadata explicitly labels these as owner-authorized account checks. This session updated only `SESSION_LOG.md` in the project.

**Limitations:** API verification, not a browser UI walkthrough. The frontend domain returned HTTP 403 to the initial automated GET, while the configured production API health check and account endpoints were available. Invalid credentials do not distinguish a missing/misspelled username from a changed/incorrect password. No alternate passwords were guessed, and rejected accounts’ management status remains unknown.

**Validation:** All 27 results accounted for; all 24 successful profile responses matched the management-endpoint authorization result. Final log whitespace and Git-status checks completed.

## 2026-10-07 — Retry three supervisor logins

**Request:** Retry Dr. Beimnet, Dr. Terefe, and Dr. Tadesse with the credentials explicitly supplied in the follow-up.

**Method:** One production API login attempt per account. Successful logins were checked through `/users/me` and `/users/management/stats`. No credentials or tokens are recorded here.

**Completed:** 2026-10-07 11:00:54 EAT.

| Account | Login HTTP status | Role | Management flag / endpoint HTTP status |
| --- | --- | --- | --- |
| Dr. Beimnet | 401 | Unknown | Unknown — login unsuccessful |
| Dr. Terefe | 200 | SUPERVISOR | False / 403 |
| Dr. Tadesse | 401 | Unknown | Unknown — login unsuccessful |

**Changes / side effects:** Only this session log was updated locally. No password, permission, or app-code changes. Successful attempts invoke the existing production login/activity tracking.

**Validation / limits:** Actual API responses recorded above; not a browser UI test. Rejected credentials do not establish whether the username or password is incorrect. Earlier results remain preserved as historical attempts.

## 2026-10-07 — Dr. Beimnet explicit login retry

**Request / method:** Owner requested another attempt with the same explicitly supplied credential pair. Made one login request to the configured production API; no alternate credentials guessed.

**Completed:** 2026-10-07 11:04:48 EAT.

**Result:** {"login_status": 401, "error": "Invalid credentials"}. Management access remains unverified if login was rejected.

**Changes / validation:** App code, passwords, and permissions unchanged. Appended this API result to the session log without credentials or tokens; verified log whitespace. Successful login, if any, invokes existing production activity tracking.

## 2026-10-07 — Railway access verification

**Request:** Check whether Railway backend access is already available for this project.

**Checks:** Railway CLI is installed at `/opt/homebrew/bin/railway`. `railway whoami` succeeded using the existing authenticated session. `railway list --json` returned project `scalpeldiary` (ID `5d7e582b-5ef6-495a-bd66-07cbb3eea2bd`) with production environment access explicitly allowed and services `scalpeldiary` and `Postgres`.

**Outcome:** Existing Railway account access to the project is confirmed; additional credentials are not needed for project access. `railway status` reported that this local folder is not yet linked to a Railway project. No link, deployment, service setting, or database data was changed. Direct database connectivity and write permissions were not tested. Only this log was updated.

## 2026-10-07 — Verify Beimnet and Tadesse account status in production

**Request:** Determine whether rejected initial credentials reflect password changes while the account holders can still access their accounts.

**Local configuration change:** Linked this checkout through the Railway CLI to project `scalpeldiary`, production environment, backend service `scalpeldiary`. This associates the local directory with the existing project; no deployment or remote service setting was changed.

**Method:** Verified the backend database identity against the selected Postgres service. Read credentials into process memory without displaying or saving them. Connected to PostgreSQL with `default_transaction_read_only=on`, used explicit read-only transactions, and rolled them back after SELECT queries. Database timezone is Etc/UTC. Compared only the owner-supplied password candidates with the stored bcrypt hashes in memory. Inspected the two users' status and their login/activity aggregates; hashes and passwords were not printed or saved. Excluded the explicitly tagged owner-authorized login checks from session aggregates. Used SQL text timestamps to avoid local-driver timezone conversion ambiguity.

**Results:**

| Account | Active | Supplied passwords match current hash | Last recorded successful login (EAT) | Last seen in app (EAT) | Management access |
| --- | --- | --- | --- | --- | --- |
| Dr. Beimnet | Yes | No | 2026-09-28 20:51 | 2026-09-28 20:52 | No |
| Dr. Tadesse | Yes | No, neither supplied candidate matches | 2026-10-06 07:49 | 2026-10-07 09:58 | No |

Dr. Beimnet has five recorded successful logins and 16 procedure-rating activity events. Dr. Tadesse has 19 recorded successful logins and 51 procedure-rating activity events. These counts describe the available activity records, not necessarily lifetime totals.

**Conclusion / limitations:** Both usernames exist, neither account is suspended, and both have evidence of successful access independent of these checks. Current passwords differ from the supplied defaults/candidates, consistent with password changes. The schema has no dedicated password-change timestamp and the reviewed handlers do not log password-change events, so the actor and exact change time cannot be established. General `updated_at` values are not proof of a password-change time. Successful historical logins do not guarantee future access.

**Changes / validation:** Only local Railway association and this session log changed. No password reset, account permission change, database write, deployment, or app-code edit was performed. PostgreSQL reported `transaction_read_only=on`; both accounts and all specified candidates were checked. Log whitespace and final Git status checked.

**Completed:** 2026-10-07 11:16:04 EAT.

## 2026-10-07 — Full application assessment

**Request:** Assess backend, UI and overall application consistency and provide a complete report with improvements.

**Completed:** Created `docs/APP_ASSESSMENT_2026-10-07.md` with 23 prioritized findings, evidence classifications, production aggregates, limitations, fix sequence and acceptance checks. Saved synthetic backend/browser check results, dependency summary and desktop/mobile screenshots under `docs/assessment-2026-10-07/`. Updated `docs/APP_MAP.md` with confirmed deployment root and a pointer to the follow-up report.

**Validation:** Client and server builds passed. Live npm audit reported 27 affected client package nodes (1 critical/19 high/6 moderate/1 low) and 24 server nodes (2 critical/4 high/18 moderate); these include transitive/development findings and do not establish runtime exploitability. Railway backend deployment matches local Git `d77c460` and uses `/server`. Public Chrome navigation and API health returned 200. Initial direct HTTP 403 did not reproduce as a browser outage.

**Read-only production checks:** Forced read-only PostgreSQL transactions for schema/constraints and aggregate consistency checks. Confirmed cascading resident-year references, three active academic years (all rotations currently reference ID 1), missing assignment `presented_date` column and five presented assignments without links. Confirmed resident-year IDs are UUID and presentation IDs are integer. No out-of-range ratings, year-owner mismatches, self-supervision, duplicate case-insensitive emails or cross-user duplicate push endpoints were found in the queried aggregates. A tracked private push key was compared in memory and matches production; no key value was saved in the report/evidence/log.

**Isolated reproductions:** Actual compiled handlers with a synthetic database adapter confirmed rated presentation edit/delete acceptance, resident general-comment write/read acceptance, successful suspended-user login, destructive year replacement sequence and HTTP 413 for a 150 KB image JSON request. Browser used the local built UI with all API traffic intercepted by synthetic fixtures: selecting a UUID year changed the selector but sent no filtered procedure request. Sample screen had no page errors and no document overflow at 390px. Screenshots contain synthetic data only.

**Tool limitations/recovery:** Initial browser automation attempt failed under system Node 18; bundled Node 24 was used. Bundled Playwright browser executable was missing; installed Google Chrome ran the isolated test successfully. No browser installation or dependency changes were needed.

**Scope/remaining:** Findings include source-confirmed risks rather than claims of past exploitation/data loss. Full role/device end-to-end coverage, production mutation tests, load tests, push delivery, backup restoration and frontend deployment fingerprint were not performed. No app-code fix, production data write, credential reset/rotation, permission update, migration or deployment was made. Local builds generated ignored output only. Report/evidence/documentation are the only repository changes in this assessment; earlier untracked session documents remain intact.

## 2026-10-07 — Consistency fixes in progress: preservation, security and workflows

**Request:** Fix assessment findings, test and finish deployment checks.

**Implemented locally:** Transaction boundaries for mutation routes; append-only resident-year advancement; account deactivation preserving training evidence; live account/session-version checks; private feedback filtering and role/ownership guards; safe SQL parameters and rating validation; consolidated presentation routes; idempotent assignment completion and multi-procedure batches; atomic schedule-day replacement; category-color persistence; corrected UUID handling; sanitized accessible legacy detail popups; uniform image upload contract; filtered report summaries; route splitting; notification outbox and durable scheduler claims; subscription reconciliation; removed HTTP migration mount; versioned migration runner; sensitive runtime logging reduction. Dependencies upgraded and both package audits reached zero known findings. Additional test dependencies/checks remain in progress.

**Backup/rehearsal:** Created a restricted local PostgreSQL custom backup under `~/.local/share/scalpeldiary/backups/2026-10-07/` (outside repository). Fully restored to an isolated loopback-only PostgreSQL 15 instance on port 55439; omitted the PG17-specific transaction_timeout setting during restore. Rehearsal migration preserved 1,569 procedures and 11 presentations, selected one populated active academic year, and repaired one unambiguous assignment link. Four completed assignments have no remaining matching presentation; their history is preserved and made visible, not fabricated. No production mutation yet.

**Tests so far:** 16 real-database integration tests passed, covering access denial/privacy, rated presentation guards, year preservation, concurrent/idempotent completion, batch/day rollback, zero/range ratings, malformed month rejection, uploads, colors, suspension/reset token revocation, account preservation, database constraints and readiness. Synthetic-only UI database prepared separately from restored records. Further UI, deployment and regression checks ongoing.

**Access / failed attempts:** Railway available. Cloudflare CLI and browser were signed out. Owner requested CLI guidance; supplied a restricted Pages OAuth login flow and, after its timeout, the command to run locally. Initial backup command used an unsupported connection-string environment form; it failed without mutations and was corrected to individual PostgreSQL environment fields. An unavailable proposed dependency version was not installed; the affected toolchain was upgraded and rebuilt instead. Current-file push private-key occurrences replaced by a placeholder; production rotation/history handling is still pending. No credentials or patient data included in committed artifacts/log.

## 2026-10-07 — Cloudflare setup requested during application fixes

**Request:** Fetch and execute official setup instructions at `https://developers.cloudflare.com/agent-setup/prompt.md`.

**Completed:** Fetched official instructions (web tool could not render text/markdown; direct HTTPS retrieval succeeded). Used the skill-installer guidance and Cloudflare's documented installer, scoped to Codex, to install all 16 Cloudflare skills under `~/.agents/skills/`. Backed up `~/.codex/config.toml` before registering the `cloudflare` MCP endpoint at `https://mcp.cloudflare.com/mcp`. User completed OAuth successfully with Pages read/write/metadata scopes. Wrangler separately confirms authenticated Pages access to the existing `scalpeldiary` project and its three domains. Optional beta `cf` CLI was not installed. Added project-local Wrangler for reproducible deploy commands. MCP tool availability in an already-running tool session may require a refreshed session; authenticated Wrangler is usable now.

**App validation update:** Added four frontend unit tests for rating boundaries, report scope and sanitized dialog rendering; all passed. Synthetic resident browser login/dashboard passed, and an injection-shaped presentation title rendered safely in the popup; zero rating displayed as Poor. Browser download-event capture timed out and reset the tool, so that attempt does not establish successful PDF export. Rechecking exports and other UI flows remains pending. Sixteen backend tests passed again after subsequent security/audit changes. No production data migration/deployment has yet been performed.

## 2026-10-07 — Release validation and production migration

**Additional fixes:** Protected transaction connection/rollback failure paths and checked actual COMMIT success; optional activity tracking now uses transaction savepoints to avoid pool exhaustion and prevent optional telemetry errors aborting business writes. Added disabled-push retries, validated updated scheduling colors, aligned historical edit controls and rating boundaries, retained Year 2 Minor Surgery restrictions on the server, and fixed notification presentation IDs. Added production release marker and current operations runbook. Wrangler's added Sharp advisory was resolved with a patched dependency override; both audits now report zero findings.

**Validation:** 19 PostgreSQL integration tests and four frontend tests passed. Tests now cover role dashboard/schedule queries, retryable outbox failure and 16 concurrent logins. Client/server build passed. Browser checks with synthetic records confirmed resident and supervisor login, resident privacy, zero-score display, historical UUID filtering in both resident and supervisor views, no edit controls in read-only views, sanitized detail dialogs and 390px viewport without document overflow or browser errors. PDF download succeeded despite the earlier event-capture timeout; its three-page contents and sampled rendered pages match one procedure and one presentation in Year 2, with consistent summary totals. No real patient data used for browser checks.

**Production changes:** Created a second restricted pre-release backup (`immediately-before-release.dump`) without overwriting the restored baseline backup. Applied `20261007_consistency.sql` and `20261007_security_audit.sql` successfully. Read-only counts before/after retained 1,569 procedures, 11 presentations and 70 users; active academic years changed from three to one and unlinked completed assignments from five to four. No accounts/passwords were changed. Staged a newly generated VAPID key pair in Railway without triggering deployment; also staged Node 22 and UTC. Cloudflare build changed to npm ci with Node 24 and explicit production API URL; its public push key was updated. Private key values were kept only in process memory and provider storage.

**Current status:** Migration and configuration succeeded; code deployments and post-deployment verification are next. Do not describe the app release as complete yet. Historical missing records, real-device push delivery, large-history load testing and broader accessibility improvements are documented in `docs/OPERATIONS.md`.

**Deployment follow-up:** Direct Cloudflare upload succeeded (`4a07f315.scalpeldiary.pages.dev`), including security headers; the custom domain serves the new frontend. Railway CLI upload timed out and reported a failed code snapshot, while its prior deployment kept serving traffic. Pushed commit `763139b` to the existing main branch; the connected Railway Git deployment started building successfully. Fresh-database rehearsal exposed a test-fixture assumption that an active academic year already existed; fixed fixture initialization and all 19 tests pass on both restored and empty-schema databases. Added `/ready` as Railway's deployment health check. The production historical counts remain unchanged after migration.

**Build recovery:** Railway's Git build exposed a Nixpacks cache-mount conflict: a second `npm ci` inside the build command tries to remove the mounted `node_modules/.cache` directory (EBUSY). Nixpacks already runs `npm ci` in its install phase, so the build command is now only `npm run build`. Also remove the old server-side push subscription when a browser reconciles a rotated key, preventing stale subscription rows from causing retries after the new subscription is saved.

## 2026-10-07 — Verified production release complete

**Application revision:** `71219d2`, pushed to main. Railway deployment `044ae36c-3ebc-4bca-a948-089dee99a05f` succeeded with readiness gating; Cloudflare deployment `2e020538-f075-46a8-871a-88ff609dabe3` succeeded through the existing Git integration. GitHub Actions run `37603690416` passed. Live `/health` identifies release `2026-10-07-consistency`, `/ready` returns 200, and the custom frontend domain serves the new assets/CSP. Verified the configured private push key differs from the previously committed one without printing either value.

**Live smoke test:** An expired pre-existing browser session returned to sign-in. Fresh owner-authorized supervisor sign-in succeeded and loaded its dashboard without new browser errors. Signed out after verification. This produces ordinary login/activity tracking and subscription reconciliation; no clinical record/account permission/password mutation was performed by the smoke test. Post-migration aggregate counts remain 1,569 procedures, 11 presentations and 70 users, with one active academic year and four unrecoverable historical assignment links.

**Final documentation:** Added `docs/RELEASE_REPORT_2026-10-07.md` with completed changes, deployment identifiers, test evidence and explicit remaining limits. Setup and release work are complete; future performance/accessibility improvements and real-device push validation are not claimed complete. Stop isolated test services after checks; keep restricted backups for recovery. Cloudflare MCP tools may require restarting Codex, while Wrangler is already authenticated.

## 2026-10-07 — UI regression repair and cross-role review

**Request/cause:** Owner reported blank white dashboard icons after deployment. The Tailwind 4 upgrade left removed background-opacity utilities in source; opaque white containers hid white icons. This regression came from our prior upgrade.

**Changes:** Updated 24 frontend files across shared components, public pages, resident/chief/supervisor/master/management pages. Replaced removed opacity and flex utilities; preserved previous small shadow, blur, radius and accessible outline behavior using current equivalents. Restored selected-year highlights and category hover feedback. Supervisor record views now show scores out of 100, explicit pending/N/A states for management, readable mobile tab labels, and missing dates as Not recorded. Renamed lists to Supervised Records and preserved pending records; an intermediate rated-only filter was discarded before release. Removed record-dumping console logging from these views. No backend, credential, account or clinical-data changes.

**Validation:** Client production compilation and all four frontend tests passed; git diff whitespace check passed. Source-wide removed-utility audit and browser review covered master, management, supervisor, resident, chief-resident and read-only resident screens. Layout probes and screenshots use synthetic accounts/records only. Checks in docs/ui-review-2026-10-07/checks.json found no document overflow or opaque-white icon containers in the sampled views; desktop and 390px mobile screenshots saved alongside. Score/detail checks confirmed pending records retained, 80/100 and zero-score rendering, and absent rating dates handled. This is not an exhaustive real-device/accessibility or every-interaction certification.

**Deployment:** Pushing through existing Git integrations; final provider verification will be appended after deployment.

**Verified deployment:** UI revision 6bdc167 is live. Cloudflare e60ff165-c3c7-4163-93e9-0ede840118de and Railway e757080b-4b45-4328-baca-e0135b58f675 succeeded; GitHub Actions 37607767607 passed. Public custom-domain CSS exactly matches the tested stylesheet, including bg-white/20; backend readiness returns 200. All 44 recorded layout probes found zero document overflow and zero opaque-white icon containers. Refreshed the saved master screenshot to show corrected cards. Python HTTP verification received 403; standard Node fetch succeeded. Wrangler refreshed existing Pages OAuth access without widening scopes.

## 2026-10-07 — Group supervised surgeries by MRN and date

**Request:** Multiple residents logging the same surgery must count as one surgery for the supervising senior, including senior residents supervising juniors. Match MRN and surgery date; a different date remains a separate surgery.

**Changes:** Added client `utils/surgeryGroups.ts` and shared `components/SurgeryGroups.tsx`; grouped supervisor pending/reviewed lists, senior-resident pending/reviewed lists, and master/management supervisor views. Groups retain every resident entry, procedure, role, status, score and individual review action. Supervisor dashboard uses unique surgeries; pending/rated workload is explicitly labelled as log counts. Senior-resident dashboard and browsing statistics show surgeries reviewed. Backend `utils/surgeryGroups.ts`, analytics and supervisor statistics use matching distinct MRN/date counts; analytics exposes separate totalResidentLogs. MRNs trim surrounding whitespace but preserve case and leading zeros. Incomplete legacy identifiers stay separate. Procedure name is deliberately not part of the grouping key as requested. Personal resident training/progress counts and read-only personal logs remain individual entries. No production records are merged, deleted or rewritten; no migration needed.

**Validation:** Six frontend tests and 20 PostgreSQL integration tests pass, both production builds pass, and git diff whitespace checks pass. New tests cover multiple entries on one MRN/date, whitespace, different dates/MRNs, missing identifiers, zero ratings and supervisor/senior-resident counters. Initial test queried a resident-only endpoint without a year and received no ratedLogs field; corrected the fixture assertion to use year 1 and a resident target. Synthetic browser checks show two surgeries versus five supervisor log entries, grouped rated residents with 80/100 and 75/100, separate next-day 0/100, functioning per-entry details and a senior-resident junior rating dialog. Mobile viewport/document width both 390px. Screenshot saved in docs/surgery-grouping-review/. Chrome connector unavailable; used the in-app browser. Tests do not certify every real device. Existing production accounts and clinical data were not used in UI checks.

**Deployment:** Sending through existing main-branch Railway/Cloudflare integrations; verification pending.

**Deployment verified:** Revision a176c30 succeeded on Railway (a7365e37-40fe-4ecb-bbe3-451004437b2f) and Cloudflare (45ca6090-df6f-4240-b30d-4b1f8b23bcfb); GitHub Actions 37623882047 passed. Custom-domain entry bundle matches the production build and backend readiness returns 200. Stopped isolated UI/PostgreSQL test services after validation.

## 2026-10-07 — Patient-name headers, preserved tables and responsive review

**Owner clarification:** Group headers must show the patient's name, not the resident's name. Preserve procedure tables in both supervisor and senior-resident review screens and fix cramped dashboard layouts across phone, tablet and desktop sizes.

**Patient identity:** Source/schema inspection found no patient-name field. Added nullable `patient_name VARCHAR(200)` through additive migration `20261007_patient_name.sql`; create/batch and pending-log edit paths accept trimmed patientName with server-side type/length validation. Legacy clients that omit the field preserve existing names on update. Procedure entry/edit forms now include Patient Name; both shared type copies match. Existing records are not backfilled with guessed names and display Patient name not recorded. No production clinical records were edited.

**Grouping/table presentation:** Restored a semantic procedure table with group header rows, separate resident rows and per-log View/Rate controls across supervising seniors' lists, including All Rated Procedures. Header displays MRN, patient name and procedure from the highest submitted resident year; equal years choose earliest created_at, with deterministic ID fallback. Date remains part of the surgery identity. The earlier resident-name interpretation was corrected before this release. Phones/tablets retain table columns with horizontal scrolling contained inside the table.

**Responsive fixes:** Layout now uses a navigation drawer below 1024px and a fixed-width sidebar above it; main content can shrink without forcing document overflow. Resident overview cards stay stacked until enough width exists for three cards; card decorations are clipped to their own cards and icons retain width. Supervisor/master metric grids use wider breakpoints. Master user table scrolls independently and its toolbar wraps. Senior-resident rating dialog has a viewport-bounded scroll area.

**Verification:** 21 PostgreSQL integration tests pass including patient-name creation/editing, legacy update preservation and malformed/oversized name rejection. Eight frontend tests pass including seniority/first-submission selection, patient-name header content, table-row preservation, grouping/date separation and rating contracts. The new render test initially lacked jsdom environment configuration; corrected it and reran successfully. Client/server builds, shared-copy comparison and whitespace checks pass. Applied the additive migration successfully to the isolated test database. Recorded 123 browser layout probes at 390px, 820px and 1440px across public, resident, chief, supervisor, management, master and read-only routes; none found document overflow or oversized heading content. Inspected actual phone/tablet dashboards and desktop grouped tables. Screenshots in docs/surgery-grouping-review use synthetic patient/resident data only. This is sampled viewport/layout and workflow validation, not a guarantee of perfection for every data combination, browser, device or modal state.

**Deployment:** Pushing code and additive migration through existing integrations; live verification pending.

**Release verified:** Application revision 00bbf6b is live. Railway 660c95f0-a99b-4b65-828e-f4d2cd08ae72 succeeded and deployment logs confirm Applied migration: 20261007_patient_name.sql. Cloudflare 50fc617d-ea0a-4cb5-b45f-7eb28760588e succeeded; CI 37626281950 passed. Public-domain entry bundle matches the production build; readiness is 200. Isolated UI and PostgreSQL services stopped after checks; retained test evidence and backups.

## 2026-10-07 — Show single surgery logs as ordinary rows

**Request/change:** Only display a group header when more than one log shares MRN and surgery date. Updated the shared SurgeryGroups table used by supervisor, senior-resident and administrative review lists. Single logs now render directly as ordinary rows, with MRN and patient name retained in the procedure cell. Multi-log headers, representative selection, per-resident actions and distinct-surgery counts are unchanged.

**Validation:** Extended the existing render regression case to include a standalone surgery beside a multi-log group: exactly one group header, all three action buttons retained, and standalone patient/MRN visible without a header. All eight frontend tests, production build and whitespace check pass. No backend/schema/data changes; no additional device audit was needed for this conditional table-row change. Deployment verification follows.

**Deployment verified:** UI revision cee6518 deployed successfully on Cloudflare (028fad69-5782-4771-a7f1-79f5a9a3f7ec) and Railway (c89eaf2f-2275-4203-bc8b-b501139c59bd); CI run 37628590845 passed.

## 2026-10-07 — Collapsible surgery groups

**Request/change:** Multi-log surgeries now have an accessible, keyboard-operable disclosure button. Groups with pending entries start expanded; groups whose entries are reviewed start collapsed (including zero scores and completed Not Witnessed/comment reviews). Manual toggles are retained while the table remains mounted. Single logs remain ordinary rows. Added light-blue headers, row backgrounds and surrounding borders without changing the eight-column procedure table or individual actions. Shared component applies to supervisor, senior-resident and administrative review tables; defaults reflect the entries in the current list/filter.

**Files/validation:** Updated `client/src/components/SurgeryGroups.tsx` and `client/src/utils/surgeryTable.test.tsx`. Nine frontend tests cover mixed pending/rated defaults, reviewed collapse, zero scores, standalone rows and representative patient/procedure headers. Browser checks with isolated synthetic data confirmed both initial states, mouse expansion, Enter collapse and reset defaults after reload. At 390px the document remains 390px wide and the table scrolls inside its container. Saved collapsed and expanded examples with other groups and individual entries in `docs/surgery-grouping-review/collapsed-groups.jpg` and `expanded-groups.jpg`; the pending group was manually collapsed in those examples. Added two synthetic records only to the isolated test database for illustration. No production data/schema changes. Production build and deployment verification follow.

**Deployment verified:** Nine frontend tests, production build and whitespace checks passed. Revision `ed45146` succeeded on Cloudflare (`e915fcc2-07c1-460c-867f-9e63f2d1ab68`) and Railway (`5eaaeb36-9c09-4225-8eba-7039a881242e`); CI run `37631067022` passed. Public entry bundle matches the tested production build exactly. Backend `/ready` returns 200 (an initial check mistakenly used `/api/ready`, which correctly returned 404). Stopped isolated UI/PostgreSQL services and reset the temporary mobile viewport after checks.

## 2026-10-25 — Security dependency and runtime rollout

**Request/scope:** Continue the owner-authorized security work across Railway projects without losing records. Prepared an isolated snapshot of deployed revision 5879ac2; application and migration code are unchanged. Updated server/client lockfiles to compatible patched dependencies, removed the unused vulnerable zod dependency, and pinned the server container to Node 24.22.1. Changed root railway.json to the Docker builder and added server/Dockerfile and server/.dockerignore.

**Validation:** Server build, 21 integration tests against a disposable local PostgreSQL database containing only schema and synthetic fixtures, client build, and nine client tests passed. Initial integration invocation lacked TEST_DATABASE_URL and stopped safely; a schema-only restore invocation initially omitted pg_restore -f and was corrected. No production records were used in tests. Before deployment, read-only counts were 70 users, 1,890 surgical logs, 17 presentations, and 41 resident years. Production deployment verification is pending. No secrets or clinical data are included in this log.

**Deployment verified:** Railway `ebf9cf11-1a7b-4a09-867d-9605883d0629` and Cloudflare `08f758e7.scalpeldiary.pages.dev` succeeded. Live Node is 24.22.1; readiness returns 200 and public frontend assets match the tested build. Read-only postdeployment counts remain 70 users, 1,890 surgical logs, 17 presentations and 41 resident years. Server and client production dependency audits report zero findings; development-tool advisories remain. No full real-user clinical workflow was exercised in production. No application migrations were changed.

## 2026-12-13 — Pending counts, faster resident browsing, and senior rating edits

**Request and changes:** Master, management and supervisor resident cards now show pending procedure counts below verified counts. The cohort endpoint includes verified progress and pending totals in one request. A pending-status procedure already verified through a detachment counts only as verified. The views show the selected cohort immediately with a loading state, ignore abandoned requests, and reuse cohorts loaded during the current visit. Senior residents can edit their own reviews from Rated Logs for 24 hours after submission. The API enforces assignment, seniority, and expiry and preserves the original rating timestamp. No schema changes were needed.

**Files:** `client/src/api/useResidentYearCards.ts`, resident browsing pages under master and management, the supervisor dashboard, the resident Rated Logs page, `server/src/routes/analytics.ts`, `server/src/routes/logs.ts`, and `server/tests/consistency.test.cjs`.

**Validation:** All nine frontend tests and 23 isolated PostgreSQL integration tests passed. Both production builds and the Git whitespace check passed. Synthetic Chrome checks covered all three card views, one request per new year, cached revisits, and the initial senior review, edit and expired dialog. The first browser-build attempt used the desktop app's signed Node runtime, which rejected the native bundler. The official Node runtime passed the build. The initial regression test fixture also conflicted with an existing test promotion, and passed after making its fixture setup idempotent.

**Release:** The existing, already-deployed October runtime and dependency hardening is included in the Git release so the Git-triggered build uses the tested baseline. Production verification follows.

**Initial release verified:** Application revision `a4d3070` deployed on Railway (`d6507b30-dc19-4f5a-8660-51a3d301625f`) and Cloudflare Pages (`50d1dd7f-d007-48bb-9b15-e7ba8bd2c513`). Railway returned ready and the public entry, resident cohort, and rated-log assets matched the local build byte for byte.

**Dependency follow-up:** GitHub Actions run `49099399424` passed both builds and both test suites. Its frontend dependency audit flagged existing high-severity advisories. Updated only the frontend dependency lockfile to compatible versions. An older npm version wrote a lockfile that failed clean installation; regenerated it using npm 11.19.1, matching GitHub CI. A clean install, all nine frontend tests, the production build, a repeat of the synthetic browser workflow, and the frontend audit passed. The updated frontend audit found zero vulnerabilities. Tracking CI and production verification for this follow-up.

**Final release verified:** Revision `07d3e6d` succeeded on Railway (`042ec46a-dfd3-4e9e-a1f5-149ada21589f`) and Cloudflare Pages (`caa53a92-485d-408a-9234-587f0738ea67`). GitHub Actions run `49099734501` passed builds, all 32 automated tests, the dependency audit gate, and shared-definition checks. The public entry, year card, and Rated Logs assets match the tested frontend build byte for byte, and Railway readiness returns 200. Authenticated workflows were verified against synthetic local accounts. Stopped the isolated browser-test app and PostgreSQL instance. The final verification note is recorded in the Mac mini working copy.

## 2026-12-13 — Preload resident cohorts and show pending senior reviews

**Request and changes:** Resident year selection still waited for the first cohort response. The Master, Management and Supervisor views now warm all four lightweight cohorts at sign-in and reuse the results for first selection and year switches. Profile pictures load separately for the selected year. Senior resident cards and the senior's dashboard show the number of procedure logs assigned to them that are still awaiting rating beneath the reviewed surgery count. The original rating timestamp already anchors the 24-hour window and remains unchanged on edit.

**Files and validation:** Updated the authenticated client shell, cohort-loading hook, resident cards, senior dashboard, analytics routes, and PostgreSQL regression tests. Both production builds, nine client tests, 24 PostgreSQL tests, audit threshold, and whitespace checks passed. Synthetic Chrome confirmed first-click cards while the photo response was held, a single preloaded cohort request across year clicks, pending count labels in each role's view, the senior dashboard count, and an unchanged deadline after editing. For the initial smoke attempt, corrected the script's dashboard button selector and reran successfully. No schema changes or production data writes. Production verification follows.

**Release verified:** Revision `ee4600b` succeeded on Railway (`83f3ddfc-5db7-4d4b-a814-8dd0b4d1f92f`) and Cloudflare Pages (`f2ebe87c-d639-4bd3-b90a-18a963746fb8`). GitHub Actions `49105105263` passed. Railway readiness returned 200, and the public entry and browsing bundles matched the tested build byte for byte. Authenticated browser checks used isolated test accounts. The isolated app and database were stopped, and the final verification note is recorded in the working copy.

## 2026-12-13 — Resident procedure counts in Activity Monitor

**Request and changes:** Activity Monitor’s Residents table now includes sortable columns for the resident’s own rated or detachment-verified procedures, their own pending procedures, procedures awaiting their rating, and procedures they rated. Own counts cover all training years, matching the existing total. Reviewer columns apply to Year 2 and above and to any resident with review assignments. Pending review counts match assigned procedure logs still in the review queue. Rated-by-them counts reflect submitted ratings, including zero scores.

**Files and checks:** Updated `server/src/routes/activity-monitor.ts`, `client/src/pages/master/ActivityMonitor.tsx`, and `server/tests/consistency.test.cjs`. Nine frontend tests, 25 isolated PostgreSQL tests, two production builds, and whitespace checks passed. A synthetic Chrome run checked both residents’ counts, unavailable junior reviewer fields, sorting, and contained table scrolling at 390px. No schema changes or production data writes. Production verification follows.

**Deployment and recovery:** Revision `13e468d` passed GitHub Actions `49106318631` and deployed to Cloudflare and Railway. The public Activity Monitor bundle matched the tested build. Production then returned 502 after an idle PostgreSQL connection terminated and emitted an unhandled pool error. Restarted only the Railway API service and confirmed readiness returned 200. Added a database pool error listener to keep the process running when an idle connection drops, with a generic log that omits connection internals. A PostgreSQL regression test terminates an idle synthetic connection and checks that the API stays ready. All 26 backend tests passed. No database restart or schema changes. Confirming the recovery release in production.

**Final verification:** Revision `739484f` passed GitHub Actions `49106571418` with 35 tests and deployed successfully to Railway (`92c3d526-1532-4f1d-a65a-6e8c9cca8b03`) and Cloudflare Pages (`d5515317-aeb6-4166-a211-9e139c07068f`). Railway returned HTTP 200 for health and readiness on repeat checks. The public entry bundle and Activity Monitor assets matched the tested build. Authenticated browser checks used synthetic records. The isolated app and test database were stopped.

## 2026-12-13 — Pending ratings PDF and assignment dismissal

**Report:** Read the live counts in a read-only transaction using the same assignment rules as Activity Monitor. The PDF lists all 25 active resident accounts with pending assignments, totaling 324 procedure entries, from highest to lowest. It includes the reminder to rate and verify assigned procedures. Compared all extracted names and counts to the snapshot and visually checked the rendered A4 page. No patient data appears in the PDF, and the report was not sent to residents.

**Assignment workflow:** Added Dismiss assignment to the Senior Resident and Supervisor pending-procedure tables. Only the currently assigned reviewer can remove an assignment, and only while the log is pending. The procedure stays in the submitter’s records. The assignment removal, reviewer notification cleanup, submitter notification, and queued push commit together. The submitter can open the exact procedure from the notification and use the existing current-year edit workflow to select a reviewer. Reassignment sends a new review notification. No schema changes.

**Files and checks:** Updated `server/src/routes/logs.ts`, `server/src/utils/notifications.ts`, `server/tests/consistency.test.cjs`, the shared procedure table and dismissal control, the review queues, notification components, layout badges and the resident All Procedures screen. Both production builds, nine frontend tests, 27 isolated PostgreSQL tests, and whitespace checks passed. Browser smoke checks confirmed cancellation, dismissal for both reviewer roles, the submitter notification, and opening the reassignment form. Production verification follows.

**Release verified:** Revision `52f972d` succeeded on Railway (`b27da965-71cf-4266-9b3e-db4fe6b337dc`) and Cloudflare Pages (`f56a2b2e-d3bf-49b6-b983-9ccc6e9efa8c`). GitHub Actions `49108032976` passed. Railway returned ready and the public entry, senior queue, supervisor queue, and All Procedures assets matched the tested build. The dismissal flow used test accounts for verification. Real-device push delivery was not exercised. The isolated app and PostgreSQL instance were stopped.

## 2026-12-13 — Clear test reviewers’ queues and brand the reminder PDF

**Production change:** Matched exactly one Test Resident account (Resident, Year 3) and one Test Senior account (Supervisor). Dismissed only pending review assignments, 39 for Test Resident and 17 for Test Senior. Preserved all procedure logs and completed history. The transaction created 56 in-app submitter notifications and 56 queued push jobs with links to the original procedures. A separate read-only query confirmed both test queues had zero pending assignments. Push delivery to individual devices was not verified. No application code or schema changes.

**Report:** Refreshed the production snapshot after dismissal. The branded PDF excludes both test accounts and lists 24 residents with 285 outstanding procedure entries at 15:17 EAT, ordered from highest to lowest. Used the current app logo and blue theme and kept the requested reminder. Rendered the A4 page and checked every extracted row against the new snapshot.

## 2026-12-13 — Resident and supervisor pending ratings PDFs

Updated the branded resident report and created a matching supervisor report from a single read-only production snapshot at 15:20 EAT. Sorted 24 residents with 285 pending procedure entries and 26 supervisors with 733 pending procedure entries, each from highest to lowest. Removed the source and test-account footer text. Each PDF has a sign-in link and role-specific steps for opening the review queue, checking the assigned procedure, submitting ratings and feedback, and dismissing mistaken assignments. Verified both one-page layouts and every extracted table row against the snapshot. No production data was modified and the PDFs were not distributed.

## 2026-12-13 — Senior resident report specialties and review guidance

Refreshed the senior resident PDF with a Specialty column sourced from resident profiles and verified all 24 rows, totaling 285 pending procedures. Added supportive guidance to leave the score blank and provide a short note when a procedure was not witnessed, and to direct the submitter to a qualified reviewer when verification is needed. The current screen requires a comment, and the API classifies blank scores as Not Witnessed. Those reviews are outside the verified progress count. The PDF reflects the current workflow. Reviewed the one-page render and checked the sign-in link and extracted rows. No production writes.

## 2026-12-13 — Correct report audience for specialties and review guidance

Restored the prior senior resident report and added the Specialty column and unwitnessed-procedure notice to the supervisor report. A read-only snapshot supplied and verified 26 supervisors, their specialties, and 733 pending procedure assignments. Supervisors can leave score and comment blank to record Not Witnessed. The report directs procedures that still require verification to an appropriate reviewer. Re-rendered both JPEGs from the corrected one-page PDFs and visually checked the supervisor layout. No production data was modified.

## 2026-12-13 — Shorter notices and themed ratings-report exports

Restyled the resident and supervisor PDFs and JPEGs with the app logo, blue palette, alternating rows, and bold navigation and action labels. Kept the specialty column and Not Witnessed guidance on the supervisor report. Used the existing dated snapshots and verified role-specific content, totals, and full-page JPEG dimensions. No production data changed.

## 2026-12-13 — English mobile video tutorial

Recorded the running ScalpelDiary app at mobile size with touch interaction in Chrome using an isolated PostgreSQL database and fictional training accounts. The 2:45 portrait MP4 covers Resident, Supervisor, Management Access, and Chief Resident workflows. Added English narration, selectable English captions, and role chapters. Confirmed the demo procedure submission, rating, dismissal, detachment verification, and presentation assignment in the isolated database. Visually checked footage from all chapters, verified the audio and caption tracks, and decoded the full exported video without errors. Stopped the local recording app and database afterward. No production records, patient data, or account credentials were shown or changed. The recording uses mobile browser emulation.

## 2026-12-13 — Standalone mobile tutorial videos

Exported the recorded Resident, Supervisor, Management Access and Chief Resident chapters as separate portrait MP4s with the original English narration and individually timed English captions. Verified playback decoding and track presence for all four files. No production data or application code changed.

## 2026-12-13 — Revised mobile tutorial setup and narration

Rebuilt all four standalone tutorials with iPhone Safari and Android Chrome installation guides, followed by real sign-ins using isolated demo accounts. Replaced the earlier system voice with locally generated Kokoro neural English narration and updated the captions. Replaced the dark portrait margins with a blue-tinted blurred copy of the app footage. Verified the installation and sign-in captions, audio and video decoding, and visual composition. The videos use mobile browser emulation. The installation steps are illustrated guides, while the sign-in and role screens are live recordings. Stopped the isolated app and database. No production data or app code changed.

## 2026-12-13 — Restrict procedure assignments to test accounts

Test Resident and Test Senior are protected using their stable account IDs, so a display-name change cannot remove the protection. Procedure creation, batch submission, and editing or reassignment reject Test Resident as a reviewer and permit Test Senior only when the authenticated submitter is Test Resident. The Add Procedure screen now shows the server's error in its pop-up, matching the existing edit screens. The approved message is “This account is for testing only. Please select the Senior Resident or Senior who supervised your procedure.” The policy is scoped to procedures.

Both builds, nine frontend tests, 28 isolated PostgreSQL tests, and whitespace checks passed. The PostgreSQL regression covers both destination accounts, uppercase IDs, the direct and batch routes, edit and reassignment, the rejected write, and the Test Resident exception. A mobile Chrome run verified both pop-ups and the allowed submission after clearing old synthetic notifications that obstructed the initial smoke attempt. No schema or production data changes. Production verification follows.

**Release verified:** Revision `c911ff2` passed GitHub Actions `49128398207`. Cloudflare Pages deployment `28c49cf2-059e-4750-a5e7-4e9e120093ce` served the tested entry and Add Procedure bundles. The first Railway image publication failed with a registry HTTP 500, and the next attempt published the image but stayed in Deploying without startup logs. A fresh rollout of the same tested commit succeeded as `e9b5059f-95f3-4e69-b6f8-f7b7c6a2e3fd`, superseding the older attempts. The production API passed health and readiness checks. Authenticated procedure checks used synthetic local data.

## 2026-12-13 — Clear remaining test-account procedure assignments

After the assignment restriction went live, verified that Test Resident had zero pending procedure assignments and Test Senior had two. Dismissed both in one production transaction while retaining the original procedure logs. Created two submitter notifications and queued two corresponding push jobs. A separate read-only check confirmed zero pending procedure assignments for both accounts. No application code or schema changes.

## 2026-12-14 — Restrict presentation assignments to test accounts

Extended the existing test-account rule to presentation submissions, edits, and scheduled moderator assignments. Test Senior can supervise or moderate Test Resident's presentations, including ones scheduled on their behalf. Other residents see the test-account warning. Test Resident cannot receive review assignments. Completion checks old scheduled assignments before creating a review request and refuses cancelled assignments. All 29 isolated PostgreSQL tests, nine frontend tests, and both builds passed.
