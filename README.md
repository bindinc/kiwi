[![Release](https://img.shields.io/github/v/release/bindinc/kiwi?sort=semver)](https://github.com/bindinc/kiwi/releases)
[![Version](https://img.shields.io/github/v/tag/bindinc/kiwi?sort=semver)](https://github.com/bindinc/kiwi/tags)
[![Last commit](https://img.shields.io/github/last-commit/bindinc/kiwi?display_timestamp=committer)](https://github.com/bindinc/kiwi/commits)
[![Release date](https://img.shields.io/github/release-date/bindinc/kiwi?display_date=published_at)](https://github.com/bindinc/kiwi/releases)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)

# Customer Service Portal - Magazine Subscriptions

A modern, lightweight web interface for customer service agents to manage magazine subscriptions.

## Features

### Demo secret panel

- press ']' 4 times when running the demo in the browser to open the secret configuration panel to mimic call queues etc.

### Customer Search
- Search by first and last name
- Search by postal code and house number
- **Enter key** for quick search
- Direct access to customer data

### Create New Subscription
- Complete customer registration during a call
- **Automatic prefill** of customer data for existing customers
- Magazine choices: Avrobode, Mikrogids, Ncrvgids
- **Flexible subscription duration and payment options:**
  - Annual payments: 1, 2 (5% discount), or 3 years (10% discount)
  - Monthly payments: 1, 2, or 3 years
  - Transparent price display
- Add extra subscriptions for existing customers
- Immediate start date configuration

### Manage Data
- Edit customer details
- **Full subscription editing:**
  - Change magazine type
  - Adjust duration and payment frequency
  - Manage status (active/paused/cancelled)
  - Modify start date
- Process address changes
- Changes are logged automatically

### Contact History
- Vertical timeline with all contact moments
- Accordion view for detailed information
- Automatic logging of all actions

### Send Magazine
- Manually resend the latest issue
- Record the reason (not received, damaged, etc.)
- Automatic logging in contact history

### Winback Flow
- Structured cancellation flow with scripts
- Reason analysis for cancellation
- Personalized winback offers:
  - Price-related: discount offers
  - Content-related: upgrades and extra content
  - Delivery-related: premium service
  - General: flexible terms
- Result tracking (accepted/declined)

## Installation & Usage

- Runs as a Symfony 7.4 LTS application on FrankenPHP 1.13.2 with PHP 8.5.12.
- Twig templates live under `templates/`.
- Frontend source assets live under `assets/`.
- The migration contract is documented in `docs/reference/symfony-migration-contract-matrix.md`.
- `.env` is the committed default configuration for local development.
- `.env.local` is the local-only override file.

## Local OIDC dev (Docker Compose)

Use this flow when you only have access to this repo and need the HTTPS base URL
`https://bdc.rtvmedia.org.local/kiwi` for OIDC integration.

Docker Compose now supports two local OIDC modes:

- **External mode**: use your own `client_secrets.json` (for example your company OIDC tenant).
- **Fallback mode**: omit `client_secrets.json` and Compose starts a local Keycloak with seeded Kiwi roles and users.

1. Ensure your hosts file includes `127.0.0.1 bdc.rtvmedia.org.local`. 

   On Windows 11, open Notepad as Administrator (right-click → Run as administrator), then open `C:\Windows\System32\drivers\etc\hosts` and add the line `127.0.0.1 bdc.rtvmedia.org.local`.

   On Linux/macOS, open a terminal and run:
   ```bash
   sudo nano /etc/hosts
   ```
   Add the line `127.0.0.1 bdc.rtvmedia.org.local`, then save with `Ctrl+O`, `Enter`, and exit with `Ctrl+X`.

2. Pick your local OIDC mode:

   External mode (recommended when you have a real local tenant):
   ```bash
   cp client_secrets.example.json client_secrets.json
   ```
   Then update `client_secrets.json` with your real OIDC values.

   Fallback mode (recommended for unit tests/Codex runs):
   ```bash
   rm -f client_secrets.json
   ```
   Compose will load `infra/docker/oidc/client_secrets.fallback.json` automatically.

3. Start the local stack (it will generate local TLS certs on first run and start a local PostgreSQL 18.2 session store):

   ```bash
   make compose-up
   ```

   The `app` service is the primary Symfony dev container:
   - project root is mounted at `/app`
   - Composer dependencies live in a named Docker volume at `/app/vendor`
   - runtime cache/log data lives in a named Docker volume at `/app/var`
   - regular PHP and Twig edits do not require a rebuild

   Startup runs a preflight check with this behavior:
   - missing `client_secrets.json` -> fallback OIDC mode
   - empty `client_secrets.json` -> fail fast

## Webabo offer sync

Kiwi can now cache the available Webabo offers in PostgreSQL so the
frontend suggestions flow reads from the local API/database path instead of
hitting the external HUP/Webabo API during normal typing and selection.

Use the same `client_secrets.json` structure as `client_secrets.example.json`
for the `hup` section. The sync command reads the configured HUP token URL and
`webabo_base_url`, ensures the cache table exists, fetches `GET /offers` for
every configured entry under `hup.credentials`, merges the returned offer sets,
and upserts the cached offers into PostgreSQL. Each cached offer now keeps the
origin `credentialKey`, and queued subscription requests carry that key forward
so downstream PPA processing can authenticate with the matching credential set.

HUP behaves as a confidential OIDC client for this flow. Kiwi therefore sends
client authentication on the token request before it calls Webabo. The default
setup matches the existing HUP/Webabo integration by using
`client_auth_method=basic` with `client_basic_auth=PPA:`. If HUP ever switches
to another client registration, you can override that with `client_id`,
`client_secret`, `client_auth_method` (`basic`, `post`, or `none`),
`client_basic_auth`, and `scope` inside the `hup` section. Each named
credential may define its own `username`, `password`, and optional
`refresh_token`. The legacy top-level `username` / `password` fields remain
supported as a backward-compatible fallback for single-credential setups.

```bash
make console ARGS='app:webabo:sync-offers'
```

Run this sync once after deploying the multi-credential change so existing
cached offers are refreshed with their `credentialKey`.

The legacy alias `app:webabo:sync-werfsleutels` remains available for existing scripts.

For isolated Preview routing, set `KIWI_HUP_PREVIEW=1` only on the Preview
deployment. The mounted configuration needs two sections with the same layout
as `hup`:

- `hup_preview` supplies the AbelO PPA base URL and read authentication for
  customer lookups and the address fallback. The fallback searches existing
  customer addresses through `GET /public/personsearch` with `exactmatch=true`.
- `hup_preview_offers` supplies the AbelT WebAbo base URL and read authentication
  for offers, sales code combinations and start dates. The latter two use AbelT
  until their planned move to the AbelO PPA Subscription API in January 2027.
  Keep credential keys and mandant mappings consistent between the sections.

Administrators can change each track’s routing in **Settings → Admin**.
Personal calls use PPA for customer data and mutations. Global calls use
WebAbo for the catalog. AbelO selects `hup_preview` and AbelT selects
`hup_preview_offers`. Their PPA defaults are
`https://ppa-rest-api-dev.bindinc.nl/subscription` (AbelO) and
`https://ppa-rest-api-tst.bindinc.nl/subscription` (AbelT).
AbelO has no WebAbo. Selecting it for global calls clears the track’s offer
cache and makes catalog operations unavailable. Switching back to AbelT
refreshes the catalog before committing the change. A failed refresh rolls
back the switch. The header displays only the effective personal REST environment.
For a deployment default, Kiwi reads the Abel realm from the configured token
URL. Set `hup.environment` to AbelO, AbelT, AbelK or AbelP when using a
custom realm name. Deferred changes include the
selected personal profile in their outbox contract.

Run `app:webabo:sync-offers --preview` on the Preview deployment. Preview reads
and synchronizes `webabo_offers_preview_cache` and records the upstream host
in each cached offer's raw payload. Keep the unqualified sync command on the
active deployment for the existing `webabo_offers_cache` table.

After a successful sync, `/api/v1/webabo/offers` prefers the
PostgreSQL cache. If the cache table does not exist yet, or has not been filled
yet, Kiwi now returns an empty result until the Webabo sync succeeds.
   - `client_secrets.json` is a directory -> fail fast

4. Trust the generated cert in your OS/browser (located at `infra/docker/nginx/certs`).
5. Open:
   - https://bdc.rtvmedia.org.local/kiwi
   - https://bdc.rtvmedia.org.local/kiwi-preview
   - https://bdc.rtvmedia.org.local/kiwi-oidc/realms/kiwi-local/.well-known/openid-configuration

Fallback mode ships with deterministic test users (all with password `kiwi-local-dev-password`):

| Username | Role |
| --- | --- |
| `kiwi-admin` | `bink8s.app.kiwi.admin` |
| `kiwi-dev` | `bink8s.app.kiwi.dev` |
| `kiwi-supervisor` | `bink8s.app.kiwi.supervisor` |
| `kiwi-user` | `bink8s.app.kiwi.user` |
| `kiwi-view` | `bink8s.app.kiwi.view` |
| `donny` | none (expected access denied) |

To sign in with a fallback user:

1. Ensure `client_secrets.json` is absent (`rm -f client_secrets.json`).
2. Run `make compose-up`.
3. Open `https://bdc.rtvmedia.org.local/kiwi`.
4. On the Keycloak login screen, use one of the usernames above and password `kiwi-local-dev-password`.

Fallback mode requests `openid email profile` scopes by default.
External Microsoft Entra mode requests `openid email profile User.Read Presence.ReadWrite` by default.
Other external OIDC providers keep `openid email profile User.Read` by default.
Set `TEAMS_PRESENCE_SYNC_ENABLED=false` to turn Teams sync off explicitly for Entra, or `TEAMS_PRESENCE_SYNC_ENABLED=true` to force it on for another external provider.
You can override with `OIDC_SCOPES`, `OIDC_FALLBACK_SCOPES`, or `OIDC_EXTERNAL_SCOPES`.

Teams presence sync is enabled by default for Microsoft Entra sessions with Graph presence scopes.
Recommended external scopes when forcing sync on explicitly:

```bash
OIDC_EXTERNAL_SCOPES="openid email profile User.Read Presence.ReadWrite"
TEAMS_PRESENCE_SYNC_ENABLED=true
```

During an active Avaya call, Kiwi publishes Teams call activity (`InACall`) via Graph session presence APIs.
Explicit status changes in Kiwi for `beschikbaar`, `bezet`, `afwezig`, and `niet storen` keep a Graph presence session alive and then apply the manual status as preferred presence, so other Microsoft 365 apps can pick up the same state more reliably.
Outside active calls, Kiwi still does not auto-switch status values on its own.

For local fallback Keycloak (`OIDC_MODE=fallback`), Teams sync stays intentionally disabled.
You can also disable presence sync globally with:

```bash
TEAMS_PRESENCE_SYNC_ENABLED=false
```

Run the fallback smoke check:

```bash
make compose-smoke-oidc
```

The smoke check runs Gateway on port `8443` by default to avoid collisions with an already running local stack.
Override with `KIWI_SMOKE_GATEWAY_PORT=<port>` if needed.

> Warning: the fallback Keycloak credentials are intentionally static for local development and tests only.
> Never use this configuration outside local development.

Stop the stack with:

```bash
make compose-down
```

## PostgreSQL session store

Kiwi now stores server-side Symfony sessions in PostgreSQL.

- `APP_SECRET` signs the session cookie and must stay stable across replicas.
- `SESSION_DB_HOST`, `SESSION_DB_PORT`, `SESSION_DB_NAME`, `SESSION_DB_USER`, `SESSION_DB_PASSWORD`, and `SESSION_DB_SSLMODE` configure the shared PostgreSQL session store.
- Local Docker Compose exposes this store through the `kiwi-postgres` service name.
- Local `docker compose up` bootstraps the session table automatically through `SESSION_BOOTSTRAP_ON_START=1`.
- Local `docker compose up` also warms the Webabo offer cache automatically through `WEBABO_OFFER_SYNC_ON_START=1` when external `client_secrets.json` credentials are available.
- `php bin/console app:sessions:bootstrap` prepares `public.kiwi_http_sessions` and transparently archives a legacy Flask table before creating the Symfony schema.
- `php bin/console app:sessions:cleanup` prunes expired rows through Symfony's configured session handler.

`make compose-smoke-oidc` now boots the local `kiwi-postgres` service, runs `app:sessions:bootstrap`, hits `/kiwi/login`, and verifies that `public.kiwi_http_sessions` receives session rows.

## Contextual feedback

Kiwi includes a first-party contextual feedback flow for development feedback.
When enabled, permitted users see a `Contextual feedback` button in the app
header. A single click captures a real page element, while holding the left
mouse button and dragging captures a custom rectangle of at least 10 × 10
pixels. Kiwi crops the PNG to that selection, lets the user add manual
annotations, stores the report and screenshot in PostgreSQL, and posts an
Adaptive Card to Microsoft Teams through a Teams Workflows webhook.

Kiwi captures two annotated PNG variants for each report. The default visible
variant uses coherent pseudo data for marked customer fields, while the
checkbox in the screenshot tool lets the reviewer switch to the original visible
data variant before submitting. Media, embedded frames, canvases, SVGs, and CSS
background images remain hidden because Kiwi cannot pseudonymize them reliably.

Screenshots are stored in PostgreSQL rather than pod-local files so image
serving remains compatible with multiple Kiwi replicas and `sessionAffinity:
None`. Teams receives a signed expiring image URL, not a base64 screenshot.

Runtime defaults are controlled by:

```dotenv
CONTEXTUAL_FEEDBACK_ENABLED=0
CONTEXTUAL_FEEDBACK_ALLOWED_ROLES="admin,dev,supervisor"
CONTEXTUAL_FEEDBACK_WEBHOOK_URL=
CONTEXTUAL_FEEDBACK_ORIGINAL_DATA_WEBHOOK_URL=
CONTEXTUAL_FEEDBACK_PUBLIC_BASE_URL="https://bdc.rtvmedia.org/kiwi"
CONTEXTUAL_FEEDBACK_IMAGE_TTL_DAYS=14
CONTEXTUAL_FEEDBACK_MAX_IMAGE_BYTES=3145728
```

Kiwi administrators and supervisors also see a settings cog immediately left of
the outbox icon. That modal manages the global feedback-button toggle, the
regular Microsoft Teams connector for pseudo-data screenshots, and the
separate original-data workflow connector. Webhook URLs are never sent back to
browser JavaScript; the modal only shows whether each webhook is configured and
whether the value comes from the database or the runtime environment.

To create the Teams Workflows webhook:

1. Open Microsoft Teams.
2. Go to the `KIWI` team and the `development feedback` channel.
3. Open `Workflows`.
4. Choose a channel incoming webhook template such as `Send webhook alerts to a channel`, or create a flow with the `When a Teams webhook request is received` trigger.
5. Configure the `Post adaptive card in a chat or channel` action to post the incoming Adaptive Card payload to the channel.
   Set `Post as` to `User` so the downstream channel-message workflow sees a regular user message. This is the Teams user signed in to the workflow connection, normally the workflow owner, not the individual Kiwi browser user.
6. Save the workflow and copy the generated webhook URL.
7. Store the regular webhook in the Kiwi runtime secret store as `CONTEXTUAL_FEEDBACK_WEBHOOK_URL`, or paste it into the admin/supervisor settings modal.
8. Add at least one co-owner to the workflow so delivery does not depend on one owner account.

Use a different Teams channel or workflow for original-data screenshots and
store that webhook as `CONTEXTUAL_FEEDBACK_ORIGINAL_DATA_WEBHOOK_URL`. Kiwi
stores both annotated variants but invokes exactly one workflow per report. The
checked pseudonymization toggle sends the pseudo-data screenshot to the regular
workflow; clearing the toggle sends the original screenshot only to the
restricted original-data workflow.

For local testing, Teams cannot fetch images from
`bdc.rtvmedia.org.local` unless a tunnel or reachable preview URL is used. Local
validation should still confirm that Kiwi stores the PNG and sends an Adaptive
Card payload with a signed screenshot URL.

Expired screenshot links and old feedback rows can be cleaned with:

```bash
make console ARGS='app:development-feedback:cleanup'
```

Feedback reports and both screenshot variants are retained for at most 14 days
from creation, including existing reports. Screenshot links return 404 at the
earlier of token expiry, screenshot age 14 days, or report age 14 days. Images
are served with `Cache-Control: private, no-store`.

The image retention setting accepts 1–14 days. Existing database and environment
values above 14 are capped when read. Use `--report-retention-days=<days>` to
shorten report retention (1–14 days; default 14). Cleanup deletes the entire
report and its images when any screenshot expires or the report reaches its
retention limit, including reports without screenshots.

Docker Compose runs `feedback-cleanup` immediately after the app is healthy and
then hourly. Kubernetes requires an hourly `kiwi-development-feedback-cleanup` CronJob in
the cluster management repository. Under normal operation, expired reports are
removed within one hour. Failed runs are logged and retried; monitor failed Jobs
and cleanup service restarts. No image requests are needed to trigger cleanup.

The Kubernetes CronJob is initially suspended. Deploy the updated Kiwi image to
both tracks and enable the schedule through the cluster management repository
only after validating that its `APP_IMAGE_BLUE` contains this change.
The first run also removes existing expired reports. Copies in Teams, Shortcut,
and backups are outside this retention policy.

## Cluster follow-up

The cluster-side follow-up for `sc-187732` now lives in [docs/explanation/cluster-follow-up.md](docs/explanation/cluster-follow-up.md).

That document captures the remaining GitOps work, including the requirement to validate and roll out with 3 replicas per active and preview track.

Useful dev commands:

```bash
make shell
make console ARGS='about'
make composer ARGS='install'
make phpunit
make js-test
make guardrail
```

## Repository Layout

- `src/` contains Symfony controllers, security, and services.
- `assets/` contains the frontend source assets managed by Symfony AssetMapper.
- `templates/` contains Twig templates for the web shell and auth pages.
- `public/` remains the webroot and receives compiled assets in production builds.
- `fixtures/` contains extracted contract fixtures used by the Symfony POC services.
- `tests/frontend/` contains the Node-based frontend tests.
- `scripts/` provides local dev helpers.
- The archived Flask runtime is preserved on the `archive/kiwi-flask-runtime` branch.

## Frontend Action Router Checks

Use the guardrail script before opening/refining refactor PRs:

```bash
script/check
```

Convention details are documented in `docs/reference/action-router-conventions.md`.

## Container Images

Versioned images are built by GitHub Actions on tag pushes (`v*`) and published to GHCR as
`ghcr.io/bindinc/kiwi:<tag>` (see `.github/workflows/build-image.yaml`).

Publish a new image:

```bash
git tag v1.0.2
git push origin v1.0.2
```

For local Kubernetes without a registry, build a local image and use `kiwi:dev` in your
local overlay in the cluster config repo:

```bash
make image-build
```

The local image build uses the Dockerfile `prod` target so it matches the release runtime shape.

The shared development and production stage uses
`dunglas/frankenphp:1.13.2-php8.5.12-trixie` and requires PHP 8.5.12 or newer.
Builds reject base images below that security baseline; CI also checks the PHP
version in the final production image.

The Debian runtime replaces the Alpine variant after the latter repeatedly
exited with code 137 on BINK8S. A standalone Debian runtime remained healthy
under the same CPU and memory limits. The PHP and FrankenPHP versions are
unchanged.

## Data Storage

- **Session store**: OIDC state, authenticated user context, `kiwi_poc_state`, and agent status live in the shared PostgreSQL-backed Symfony session.
- **Demo fixtures**: Initial customer and catalog data still come from the extracted fixtures in this repository.
- **Persistence model**: Session-backed workflow data now survives replica switches, but remains session-scoped rather than becoming shared domain data.

### Demo Customers
1. **Jan de Vries** - Amsterdam (1012AB, nr. 42)
   - Avrobode subscription

2. **Maria Jansen** - Rotterdam (3011BD, nr. 15)
   - Mikrogids and Ncrvgids subscription

3. **Pieter Bakker** - The Hague (2511VA, nr. 88)
   - Avrobode subscription

## Interface Highlights

### Modern Design
- Clean, professional appearance
- Responsive across different screen sizes
- Clear visual hierarchy

### Three-Column Layout
- **Left**: Search function and quick actions
- **Middle**: Customer details and forms
- **Right**: Contact history timeline

### User Friendly
- Intuitive navigation
- Clear call-to-action buttons
- Toast notifications for feedback
- Keyboard shortcuts (Esc, Ctrl+K)

## Keyboard Shortcuts

- `Esc` - Close the current form
- `Ctrl/Cmd + K` - Focus the search field

## Technical Details

### Tech Stack
- **HTML5**: Semantic structure
- **CSS3**: Modern styling with CSS variables
- **Vanilla JavaScript**: No frameworks, pure JS
- **Symfony 7.4 LTS on PHP 8.5**: Security-based OIDC integration and controller/runtime layer
- **FrankenPHP**: Single-container HTTP runtime on port `8000`

### Browser Compatibility
- Chrome/Edge (latest 2 versions)
- Firefox (latest 2 versions)
- Safari (latest 2 versions)

### Responsive Breakpoints
- Desktop: > 1200px (3 columns)
- Tablet: 768px - 1200px (adjusted layout)
- Mobile: < 768px (single stacked column)

## Branching & Collaboration

- Keep `main` green; work in short-lived branches and merge through PRs.
- One branch per developer/agent, e.g. `dev/bob-orders`, `agent/cloud-auth`.
- Prefer vertical slices: a small, end-to-end change you can demo in 2-3 steps.
- Use feature flags to land partial work safely when needed.
- Optional: use `git worktree` for parallel local checkouts without switching branches.
- Details and examples live in `docs/how-to/branching.md`.

## Usage Scenarios

### Scenario 1: New Customer Calls
1. Click "New Subscription"
2. Fill in customer details during the call
3. Select the desired magazine
4. Set the start date
5. Confirm → customer is created with first contact

### Scenario 2: Magazine Not Received
1. Search for the customer by name/address
2. Select the customer from the results
3. Click "Send Issue"
4. Select the relevant subscription
5. Choose a reason
6. Confirm → action is logged

### Scenario 3: Customer Wants to Cancel
1. Open the customer profile
2. Click the cancel option for the relevant subscription
3. Winback flow starts automatically:
   - Ask for the reason
   - Present a suitable offer
   - Record the result
4. If accepted: subscription continues, offer is applied
5. If declined: subscription is terminated

### Scenario 4: Address Change
1. Open the customer profile
2. Click "Edit"
3. Update the details
4. Save → change is logged in history

## Improvements Compared to the Current Interface

### Problems in the Old Interface
- Unclear layout
- Too much information at once
- Confusing navigation
- Outdated design
- No clear workflow

### Improvements in the New Interface
- Clean, task-focused interface
- Clear information hierarchy
- Intuitive navigation and actions
- Modern, professional design
- Structured workflows with scripts
- Visual feedback on all actions
- Efficient three-panel layout
- Keyboard shortcuts for power users

## Future Enhancements

- [ ] Backend API integration
- [ ] Authentication and authorization
- [ ] Payment status and invoicing
- [ ] Email templates
- [ ] Reports and statistics
- [ ] Export functionality
- [ ] Advanced filters
- [ ] Notification system
- [ ] Multi-language support

## License

Kiwi is licensed under the GNU General Public License v3.0. See [LICENSE](LICENSE) for the full license text.

## Support

For questions or suggestions, contact the development team.

---

**Last updated**: januari 2026
**Version**: 0.0.0 (PoC)
