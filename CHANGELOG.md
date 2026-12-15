# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

Release dates use GitHub publication dates when available, otherwise annotated tag dates or the tagged commit date for lightweight tags.

## [Unreleased]

### Changed

- Update the development and production runtime to FrankenPHP 1.14.1 with Go 1.27.5 to address Go standard library advisories. [sc-208444]
- Use “Bestaande klant” (“Existing customer”) for both the recipient and the applicant/payer in the subscription form to match Abel. [sc-209378]
- Update the feedback dialog when switching between Dutch and English, including drafts with screenshots. [sc-208995]
- Align the profile with the right edge of the suite header and place the clock before the profile divider. [sc-208927]
- Show a native gender dropdown in Customer Details and save the selected Abel address type separately from the letter salutation. [sc-208521]
- Keep the original floating feedback button available in Customer Details, save and verify all three marketing preferences with one action, reload customer details after a partial save, and view addresses and bank accounts as of a selected date without exposing that date in feedback screenshots. [sc-208521]
- Remove the IBAN and birth date hint from customer search forms. [sc-208438]
- Restore feedback in customer details and support marketing choices, dated address changes, grouped telephone numbers, and source-provided address and bank validity. [sc-208521]
- Enable customer POST and PATCH operations on Kiwi Preview with AbelT personal routing, using the existing brand credentials and a shared stale-read check. [sc-208521]
- Show the current agent availability in the profile and offer quick status choices, a custom duration, and a reset action. [sc-208562]

### Added

- Show Abel complaint codes alongside their reasons in customer and subscription history. [sc-208522]
- Show current Abel email, telephone and direct marketing preferences in customer details. [sc-208498]

### Security

- Require dedicated employee authorization for AbelO customer writes and retain brand-specific WebAbo authentication for AbelT in the guarded mutation client. [sc-208521]
- Update the Debian FrankenPHP runtime to 1.14.0 with PHP 8.5.13 and patched Go dependencies. [sc-208444]

### Fixed

- Center the welcome view and add a customer search illustration in the Kiwi theme. [sc-208532]
- Use Abel's supported page size when loading marketing preferences in customer details. [sc-208498]
- Find customers by first name or initials followed by their surname and show registered initials in search results. [sc-208438]
- Align customer and signup searches with Abel for names, house-number additions and Dutch phone numbers. Remove unsupported IBAN and birth date filters. [sc-208438]
- Find Abel customers by customer number alone, including when their internal person ID differs. [sc-208429]

## [v1.0.48] - 2026-12-02

### Added

- Show an explicit Unknown choice for email, phone and direct marketing preferences in subscription signup and customer editing, and restore saved preferences before loading the offer when reopening an outbox subscription. [sc-208365]

### Fixed

- Place Details below the billing summary in the current subscription period, aligned with the period heading. [sc-208112]
- Show Abel termination reason descriptions and highlight memo text in the selected customer’s history timelines. [sc-208112]
- Preserve customer search results and loaded subscription counts when switching customers, and restore the results with browser Back. [sc-208363]

## [v1.0.47] - 2026-12-02

### Changed

- Combine subscription revisions, validity periods, complaints, interruptions and their memos in dated timelines per subscription and across the customer’s publications, with bounded source requests and up to 50 events displayed per batch. [sc-208112]

## [v1.0.46] - 2026-12-01

### Fixed

- Resolve the offer cache mapping at runtime so the production image keeps the Preview and active catalogs separate. [sc-208334]

## [v1.0.45] - 2026-12-01

### Changed

- Organize settings by category and allow administrators to select Abel environments independently for catalog and personal API calls, with the personal REST environment displayed next to the version. [sc-208334]

## [v1.0.44] - 2026-12-01

### Changed

- Present linked subscription periods under one publication with their Abel billing and commitment descriptions, and align membership artwork with guide covers. [sc-208112]

## [v1.0.43] - 2026-11-30

### Changed

- Show customer contact details, publication covers, subscription terms and customer-specific history together in the selected customer overview. [sc-208112]

## [v1.0.42] - 2026-11-26

### Fixed

- Use AbelO PPA exact person search for the Preview address fallback and return address fields only. [sc-207820]
- Use AbelT WebAbo for Preview sales code combinations and subscription start dates until their PPA migration. [sc-207820]

## [v1.0.41] - 2026-11-24

### Added

- Separate Preview's offer endpoint, read credentials and offer cache from the active catalog. [sc-207820]

## [v1.0.40] - 2026-11-20

### Fixed

- Clear contact history when starting a new customer session and keep feedback settings in the current language when reopened. Install Docker dependencies using the application PHP runtime. [sc-200164] [sc-202840]
- Give the slow initial outbox loading indicator an explicit accessible name. [sc-207553]
- Keep the outbox steady during background refreshes, including when it is empty. [sc-207553]

### Changed

- Upgrade Symfony YAML from 7.4 to 8.1. [PR #153](https://github.com/bindinc/kiwi/pull/153)

### Removed

- Remove the slogan from the Kiwi welcome screen. [sc-207465]
- Remove the completed Light & Shadow audit working documents from the source tree. [sc-206629]

## [v1.0.39] - 2026-11-18

### Changed

- Align remaining history/offer/debug focus, native address actions, mobile subscription/article dialogs and feedback focus with Light & Shadow; complete independently reviewed Chromium/Firefox acceptance across the original 78-cell matrix and scoped English, roles, touch, short-screen, privacy and genuine 200% zoom/reset checks while preserving business rules, identities, consent and drafts (`theme_audit` slice 10). [sc-206629]

## [v1.0.38] - 2026-11-17

### Fixed

- Show the confirmed `Geachte heer, mevrouw` source variant as `Anders` in readonly customer gender displays while preserving writable salutations and raw source values (`theme_audit`). [sc-206629]

## [v1.0.37] - 2026-11-17

### Changed

- Package the independently accepted operational and interface refinements for the Kiwi Preview release; retain the separate final integrated acceptance work in draft PR144. [sc-206629]

- Unify interface icons with the header's quiet line style, provide translated icon-only control names and keep short-screen annotations reachable and restore page styling after captures while preserving identity, privacy and business behavior (`theme_audit` icon refinement). [sc-206629]

- Align operational states, reachable menus, modal controls, focus and search feedback; show all customer source records with direct actions while preserving permissions, identities, drafts, privacy and original values (`theme_audit` slice 09). [sc-206629]

## [v1.0.36] - 2026-11-12

- Use Abel’s next delivery date per guide and selected edition during subscription signup, revalidate before staging an order, and keep ATV/ATL/ATM/STKN memberships independent of delivery dates. [sc-203456]

### Changed

- Align shared dialogs, feedback and access surfaces with Light & Shadow, using consistent ordinary backdrops, preserved screenshot-review shielding, reachable controls and contextual error notices while retaining privacy, drafts and request behavior (`theme_audit` slice 08). [sc-206629]

- Align subscription service forms and winback, restitution and transfer flows with Light & Shadow, with native choices, clear request progress and consistent actions while preserving business rules, private capture and drafts (`theme_audit` slice 07). [sc-206629]

- Align article ordering with the Light & Shadow workspace hierarchy, clear request progress, accessible feedback and safe screenshot context while preserving catalog, cart, pricing, coupon, payment, delivery and draft behavior (`theme_audit` slice 06). [sc-206629]

- Align subscription creation with the Light & Shadow workflow hierarchy and clear request progress, while preserving product, recipient, payer, payment, consent and draft behavior (`theme_audit` slice 05). [sc-206629]

- Align customer search, result rows, record sections and shared editor/address presentation with the Light & Shadow showcase, including clear secondary actions, continuous table separators and stable filter insets; serialize pseudonymized screenshot form values while preserving identities, permissions and drafts (`theme_audit` slice 04). [sc-206629]

- Align the application shell, workspace rails, session context and profile navigation with the Light & Shadow showcase while preserving customer identity, permissions and operational behavior (`theme_audit` slice 03). [sc-206629]

- Align shared native controls, persistent labels and primary, outlined secondary, compact, icon and danger actions with the showcase while restoring keyboard-operable payment choices and preventing navigation keys from activating native button actions (`theme_audit` slice 02). [sc-206629]
- Align shared theme foundations with the Light & Shadow showcase using explicit spacing, typography, tinted surfaces, flat panels, restrained overlay elevation and fully visible keyboard focus in short form overlays (`theme_audit` slice 01). [sc-206629]
- Record the complete styleguide evaluation and code-adjacent `theme_audit` plans, integrate accepted slices 01–04, and retain the current guide-delivery-date behavior when combining them with main. [sc-206629]
- Apply the Light & Shadow palette as Kiwi's default light theme using semantic colors, accessible control borders and keyboard focus, while preserving operational states and feedback privacy; include a flat, responsive delivery date picker with keyboard navigation, the design showcase, contrast checks and browser smoke coverage. [sc-206629]

### Fixed

- Recognize syntax-verified Go configuration references in the Codex secret guard while retaining fail-closed checks for literal data and uncertain source context. [sc-206963]
- Reuse the active customer as subscription recipient without another lookup, while keeping independent recipient and payer selection through submission using full source identity and rejecting stale or incompatible customer selections. [sc-203540]
- Leave marketing preferences unselected for new customers until explicitly chosen, retain existing customers' preferences, and prevent choices carrying over between recipients or form resets. [sc-203457]
- Derive and display the required subscription mandant from the offer catalog, reject missing or inconsistent mappings, and keep recipient and payer identities separate across mandants and source customers while grouping offers for the same customer and mandant. [sc-203528]
- Prevent stale recipient address errors and premature rejection before address selection, while retaining mandatory full-address confirmation and recovery within the same session. [sc-203455]
- Preserve provider initials in existing recipient and payer fields during subscription signup, including detail hydration and person switching, while keeping role enrichment separate from the active customer cache. [sc-203539]
- Use the earliest subscription end date consistently for status and displayed dates in customer details and search summaries, and preserve publication titles in feedback screenshots while keeping customer identities anonymized. [sc-203454]

## [v1.0.35] - 2026-10-22

### Fixed

- Use the Debian Trixie runtime for FrankenPHP 1.13.2 and PHP 8.5.12 after the Alpine variant repeatedly exited with code 137 on BINK8S, retaining the security baseline and required extensions. [sc-205460]

## [v1.0.34] - 2026-10-22

### Fixed

- Distinguish proven JavaScript runtime credential references from literal secrets in the Codex guard, retaining strict checks for unknown source contexts. [sc-199729]
- Keep the home welcome message centered after starting a new customer session, including repeated resets. [sc-203422]

### Changed

- Upgrade the shared development and production runtime to FrankenPHP 1.13.2 and PHP 8.5.12, enforce the PHP security baseline, include the required `intl` extension for country validation, and run CI on PHP 8.5.12. [sc-205460]
- Reconcile releases v1.0.22 through v1.0.33 with their Git tags and organize the changelog with change categories, release dates and comparison links.

## [v1.0.33] - 2026-09-25

### Added

- Show editable details for existing recipients and payers in new subscriptions, preserving independently validated details in the subscription outbox and retaining the latest session revision when earlier orders exist. [sc-203201]

## [v1.0.32] - 2026-09-22

### Fixed

- Run the customer session outbox migration before starting the web server on every container start, including version upgrades; stop startup if migration fails so customer detail requests cannot reach an incomplete schema. [sc-203213]

## [v1.0.31] - 2026-09-22

### Added

- Group customer changes into a shared, revision-protected session outbox with a 60-second correction window, pause/resume, supervisor cancellation and an immutable worker contract. [sc-202851]

### Fixed

- Prevent touch gestures and pinch-zoomed trackpad scrolling on the top header from panning the page, while preserving gestures in the page content.

## [v1.0.30] - 2026-09-22

### Added

- Show all assigned Kiwi application roles beneath the profile name in the profile menu, excluding tenant roles. [sc-202842]

### Changed

- Display TROS for the HMC mandant in customer search filters and the customer session summary, while preserving HMC in API requests. [sc-203138]
- Unify customer and subscription lightboxes and reuse one responsive address component and autocomplete across all eight address-entry flows; preserve separate provider/internal additions, validate transfer recipients and retain guarded closing and keyboard navigation. [sc-202883] [sc-200162]

### Fixed

- Preserve lightbox drafts when dismissed by the close button, backdrop or Escape; keep session reset available without a selected customer and discard drafts on reset or successful submission. Document Docker Compose as the local validation workflow, with local Kubernetes checks only on explicit user request. [sc-202840]

## [v1.0.29] - 2026-09-18

### Added

- Add protected, section-based customer and bank editing, strict field and bank validation, source resource checks, masked account views and durable shared mutation intent tracking; keep source writes disabled pending verified atomic upstream concurrency and bank-link guarantees [sc-202883].

### Changed

- Allow selecting confirmed house number additions for the exact postcode and house number including its letter from buffered address results, without extra lookup calls; keep internal additions editable and include the required CSRF header on address requests. [sc-200162]

### Security

- Enforce validated Entra roles and session expiry for every API route, protect mutations with CSRF, and reject business writes from view/dev roles without requiring mandant roles [sc-202883].
- Reject local OIDC issuers in production and validate the authorized party of ID tokens. [sc-202883]

### Fixed

- Preserve HTTPS OIDC callback URLs when local requests pass through IPv6 proxies. [sc-202883]

## [v1.0.28] - 2026-09-17

### Changed

- Make house number additions read-only in every address form and populate them from address selection; keep internal additions editable and retain server-side address validation. [sc-200162]

## [v1.0.27] - 2026-09-17

### Changed

- Float address choices below street and city and hide them after selection; retain server-validated candidates, block unconfirmed addresses and preserve separate house letters/additions with canonical Dutch address formatting. Check existing-person addresses on session entry, require confirmation before mutations, and allow primary-address correction for subscription-API persons. [sc-200162]

## [v1.0.26] - 2026-09-17

### Added

- Show selectable address results from any two postcode, house number, street or city fields, including alternatives for conflicting postcodes; fill additions only from selection, never use them as search filters. [sc-200162]

## [v1.0.25] - 2026-09-17

### Fixed

- Omit empty house number additions from PostNL address searches so addresses without an addition can be completed. [sc-200162]
- Accept Webabo street and city completion without an echoed house number, while rejecting mismatched postcodes and ambiguous results. [sc-200162]

## [v1.0.24] - 2026-09-17

### Changed

- Rename the new-subscription payment option to Factuur in Dutch and Invoice in English, preserving payment code AC and existing IBAN behavior.

### Fixed

- Fix Dutch address completion across customer forms with PostNL, form-scoped UUID reuse and Webabo fallback; preserve manual entry during outages and provide safe interactive SOPS key entry. [sc-200162]

### Security

- Limit feedback reports and both screenshot variants to 14 days, enforce expiry for existing links without browser caching, and automatically delete expired reports hourly in Docker Compose.

## [v1.0.23] - 2026-09-08

### Changed

- Display the release tag embedded in the deployed image instead of maintaining version numbers in translations; local builds show `dev`.

## [v1.0.22] - 2026-09-08

### Fixed

- Automatically open a new customer work session when switching after read-only browsing, while preserving drafts and completed or uncertain customer actions and retaining the previous customer if loading or reset auditing fails.
- Keep new-customer address fields inside the subscription form with a responsive two-column layout and visible labels for the separate house number and internal additions.

## [v1.0.21] - 2026-09-01

### Added

- Add a separate `(interne) Toevoeging 1` field for new subscription persons and map it to the PPA address `extension` without changing the house number addition.
- Add explicit client-owned customer work sessions with persistent customer identity, guarded async responses, deliberate post-queue continuation/reset choices, and durable backend audit records for customer searches, profile views, and session resets.
- Separate landline and mobile phone inputs for new subscription persons and preserve their PPA `contacts.phones` and `contacts.mobiles` mapping in the queued request contract.
- Add project-local Codex lifecycle hooks that block sensitive prompts, risky secret-file operations, and repository publication when redacted secret scanning finds a problem, and run GitHub Actions jobs on GitHub-hosted Ubuntu runners.

### Changed

- Document how agents search for, select, view, and manage existing customers, including current Subscription API read-only and contact-history limitations.
- Stop showing the redundant sensitive-media-masked notice in the contextual feedback privacy control while retaining media masking.
- Replace the contextual feedback privacy bubbles with a clear control bar that separates the selected screenshot variant from its Teams destination.

### Fixed

- Keep Doctrine-backed database unit tests executable on DBAL 4.4 by using a public connectivity query and PHP 8.4 native lazy objects instead of the now-protected `Connection::connect()` API.
- Add payment instruction as a new-subscription payment method, preserve the selected Webabo payment code in the subscription queue, run CI and release builds on GitHub-hosted runners, and use Symfony 8-compatible routing configuration.
- Keep customer-search subscription statuses consistent with the customer detail overview by loading current Subscription API order summaries for visible results and never presenting unavailable data as no active subscription.
- Preserve contextual-feedback screenshot geometry and public media by rendering original and pseudonymized variants from detached clones, while masking explicitly private media and failing closed when pseudonymization cannot be verified.

## [v1.0.20] - 2026-07-30

### Added

- Add Dutch and English form-first contextual feedback with optional screenshots, hide the feedback dialog during element or 10 × 10 pixel minimum area capture, and send text-only reports to Teams without screenshot details.

## [v1.0.19] - 2026-07-30

### Changed

- Keep the contextual feedback action always available as a compact viewport-edge capsule that expands on hover and keyboard focus.

## [v1.0.18] - 2026-07-29

### Fixed

- Route each contextual feedback report only to the Teams workflow selected by the pseudonymization toggle, while continuing to retain both annotated screenshot variants.
- Document that the Teams webhook workflow must post its Adaptive Card as the signed-in connector user when downstream channel-message automation must process it.

## [v1.0.17] - 2026-07-28

### Added

- Add the KIWI customer search field order requested by KCC, including customer number, IBAN, birth date, phone, and a multi-select mandant filter, and reuse the same search field set for recipient/requester lookup in new subscription creation.
- Add a contextual feedback screenshot pseudonymization toggle, store both pseudo-data and original-data annotated screenshots, and route original-data screenshots through a separate Teams workflow webhook.
- Add GPL v3 licensing with a repository LICENSE file and README license documentation.

### Changed

- Stop requesting the redundant Microsoft Graph `Presence.Read` OIDC scope because `Presence.ReadWrite` already provides the required presence access.
- Refine contextual feedback with KIWI-aligned controls, movable/editable text callouts, reliable screenshot pan/zoom behavior, detailed hidden-media hints, and the Bug/Chore/Feature Request/Regression category set.
- Crop contextual feedback screenshots to the selected element, sanitize feedback modal metadata/backgrounds, keep customer pseudo data coherent, and add a local feedback privacy smoke command.
- Replace blanket contextual feedback screenshot text hiding with DOM-marked pseudonymization so sensitive customer data becomes realistic pseudo data while screenshots stay readable.
- Reorganize `docs/` into lower-kebab-case Diataxis-style folders with a central documentation index.

### Fixed

- fixed docker-compose

## [v1.0.16] - 2026-06-17

### Added

- Add first-party contextual feedback with an element picker, required marked PNG screenshots, PostgreSQL-backed report/screenshot storage, signed public screenshot URLs, Teams Workflows Adaptive Card delivery, and admin/supervisor-only settings for the global feedback toggle and Microsoft Teams connector.

### Changed

- Sanitize contextual feedback screenshots before capture by hiding visible page text, form values, media, embedded frames, canvases, SVGs, and CSS background images so Teams screenshots cannot include sensitive customer or account data.
- Rename the local Docker Compose PostgreSQL service from `postgres` to `kiwi-postgres` so Kiwi matches the app-specific database naming used in GitOps.

## [v1.0.15] - 2026-04-01

### Added

- Add a reusable Subscription API personsearch client on top of `ppa_base_url` that reuses the existing HUP/WebAbo bearer-token flow, including retry-on-`401` behavior, so the later KIWI customer-search migration can switch to the upstream backend in phases.
- Add a multi-credential Subscription API personsearch service that fans out searches only over HUP credentials with `client_search: "yes"` and merges those credential-scoped result sets for KIWI customer search.
- Add a personsearch result normalizer that maps subscription API search hits onto the KIWI person model, including credential context, badge-ready mandant resolution, and empty KIWI collections for fields that will be hydrated in later phases.
- Add an aggregated `/api/v1/persons` search path that merges normalized Subscription API personsearch results across eligible credentials while keeping the existing frontend request shape intact.
- Add a subscription-api detail hydration path for `GET /api/v1/persons/{id}` that loads `/public/persons/{personid}` with explicit credential context and maps the upstream person payload back onto the KIWI customer model.
- Add subscription-api order hydration for selected customers so `GET /api/v1/persons/{id}` enriches the detail response with `/public/orders?customerPersonId=...` results instead of loading subscriptions during search.
- Add deterministic functional coverage for the subscription-api-backed `/api/v1/persons` and `/api/v1/persons/{id}` routes, including scoped search queries, detail hydration, and API-problem mappings for upstream failures.
- Add security-hardening regression coverage that asserts every `/api/v1/*` route rejects unauthenticated calls, keeps `/api/v1/status` behind authorization, and checks that Swagger advertises the full API namespace as protected.

### Changed

- Split the OIDC client into focused configuration, token, identity, profile-photo, logout, and request-context helpers, centralize API JSON parsing and auth/session context handling for controllers, move Teams presence sync onto a smaller Graph orchestration layer with dedicated HTTP helpers, default Teams presence sync on for Microsoft Entra logins while keeping fallback Keycloak off, keep a Graph presence session alive before applying explicit Kiwi ready/busy/away/dnd statuses as preferred presence so other Microsoft 365 apps can follow along more reliably, and surface clearer local diagnostics when Teams sync is disabled or Microsoft Graph rejects a presence update.
- Make the delivery-date picker, werfsleutel cache refresh, subscription duplicate guard, and call-agent runtime read their time/random behavior through small test hooks so calendar boundaries, TTL/cooldown logic, ACW timing, and out-of-order duplicate responses can be covered deterministically in the frontend suite.
- Parse mandant and person-lookup metadata from named HUP credentials, expose that context on Webabo offer responses, and carry the same credential context through subscription queue payloads so upcoming API-backed person retrieval can switch over without another contract change.
- Render AVROTROS and KRO-NCRV logo badges for werfsleutels and subscription person lookups based on HUP credential `client` metadata, while keeping `client_search` available for the later full API-backed person lookup flow.
- Let subscription person badges prefer `divisionId` when available and otherwise fall back to `mandant`, while preserving the existing HMC -> AVROTROS and KRONCRV -> KRO-NCRV branding rules.
- Switch `GET /api/v1/persons` to the new subscription-api aggregator when searchable HUP credentials are configured, while keeping a local cached-result fallback for customer selection until the dedicated detail hydration route lands in the next phase.
- Keep subscription-api customers readonly in unsupported detail actions by hiding legacy edit/editorial buttons and blocking customer edits, article orders, and delivery-remark mutations while those data domains still lack upstream API coverage.
- Carry a selected subscription-api person's hydrated snapshot through the subscription workflow so queued requests stay stateless, preserve credential context, and can reuse the selected customer's primary IBAN when it is already available via `ppa_base_url`.
- Show the selected customer's `personId` in the `Klant Zoeken` result table, append the same reference to the detail header, and surface that abon.nr consistently in `Nieuw Abonnement Aanmaken` search results and selected-person blocks.
- Let the `Nieuwe persoon` duplicate-check rely only on backend `/api/v1/persons` matches so it follows the same subscription-api-backed source as regular KIWI person search instead of mixing in local session/PoC customers.
- Gate `Nieuw Abonnement Aanmaken` person search and duplicate-checks behind the selected werfsleutel scope, disable the recipient/requester inputs until a werfsleutel is chosen, and forward both configured `divisionId` and `mandant` context from HUP credentials into offer-driven person lookup requests.

### Fixed

- Keep local Compose gateway slash redirects relative so browser sessions stay on the configured HTTPS port.
- Keep `Klant Zoeken` working when the upstream `personsearch` endpoint returns `HTTP 500` for `divisionid`-filtered requests by searching each enabled credential without that broken filter and still returning partial results when one credential fails.
- Preserve badge and workflow mandant context from the configured HUP credential even when upstream search results expose numeric `divisionId` codes instead of the expected brand keys.
- Show the same AVROTROS and KRO-NCRV mandant badges in the regular `Klant Zoeken` result list that subscription role search results already render.
- Keep subscription-api customer selection stateless by letting the detailcall carry `credentialKey` and merge hydrated detail fields with the cached search result instead of depending on pod-local lookup state.
- Keep subscription-api customer detail usable when order enrichment fails by returning the hydrated person data with an empty `subscriptions` list instead of failing the whole selection flow.
- Keep `Klant Zoeken` interface feedback aligned with the actual request by including phone and e-mail filters in the visible search summary instead of making those searches look like an unfiltered `"alle klanten"` query.
- Keep subscription-api `Klant Zoeken` result sets strict when upstream `personsearch` responds fuzzily, by reapplying postcode, house number, name, phone, and e-mail filters locally before KIWI shows the aggregated customer list.
- Read search-result e-mail addresses from both live `eMail` payloads and documented `geteMail` payloads so subscription-api e-mail filtering and result rendering stay compatible across response variants.
- Keep `subscription-api` customers' contact history truly empty/read-only by skipping local history writes for that source system, rendering the empty-state timeline, and falling back to visible toasts instead of silently logging messages as contact moments.
- Document the known subscription API OpenAPI mismatch where `personId` is modeled as a string in the schema even though the live/domain contract uses a numeric customer id.
- Use the configured per-credential `divisionid` again for subscription-api personsearch, while limiting the credential fan-out to the currently selected werfsleutel mandants/divisions instead of searching every enabled tenant.
- Keep the legacy API workflow contract test on the PoC customer dataset even when a local `client_secrets.json` is present, so functional tests stay stable across CI and external-mode developer machines.
- Move the public health response to `/status` so container checks stay available without leaving any `/api/v1/*` endpoint publicly callable.

## [v1.0.14] - 2026-03-26

### Changed

- Let the HUP/Webabo integration read named credential sets from `hup.credentials`, keep legacy single-credential config as a fallback, sync werfsleutel offers by looping over every configured credential, and persist each offer's `credentialKey` so queued subscription requests can reuse the matching credential downstream.
- Drive subscription channel combinations from Webabo `GET /offers/salescodecombinations` per cached offer credential/product and let agents add multiple subscriptions or memberships in one signup flow.
- Refine the werfsleutel selection cards so completed items no longer show a redundant `Compleet` badge and title, remove the extra success toast on offer selection, and align price, sales code, and channel badges more consistently across multiple selections.

### Fixed

- Prefer HUP password credentials over cached refresh tokens when acquiring access tokens, so named credential sets recover more reliably after token expiry.

## [v1.0.13] - 2026-03-25

### Fixed

- Make `/app-logout` explicitly reject `GET` requests with `405 Method Not Allowed` and `Allow: POST`, while keeping the CSRF-protected `POST` logout flow intact.

## [v1.0.12] - 2026-03-25

### Added

- Add the `sc-187755` queue-first subscription ordering flow with PostgreSQL-backed `subscription_orders` and `outbox_events`, idempotency on `submissionId`, order status lookup endpoints, and a frontend queue infobox.
- Add a dedicated subscription queue display formatter plus PHPUnit and frontend coverage so queued order summaries render consistently across the workflow UI.

### Changed

- Normalize subscription signup payloads into explicit recipient, requester, offer, subscription, and contact-entry snapshots before queueing, so downstream processing and status views can rely on a stable queued contract.
- Refine the queue infobox layout and queued-order summary rendering so agent, requester, recipient, and offer details stay readable during the subscription workflow.

## [v1.0.11] - 2026-03-20

### Added

- Add a Webabo-backed offer cache flow with a dedicated HUP token provider, Doctrine cache entity/repository, and the `app:webabo:sync-offers` console command so Kiwi can import available offers into PostgreSQL instead of querying the external API during each user interaction.

### Changed

- Route `/api/v1/webabo/offers` is now the single backend offer endpoint for both subscription signup and winback contexts, backed by the same Webabo PostgreSQL offer cache and warmed automatically during local Compose startup when external credentials are available.
- Keep the werfsleutel suggestions picker querying the internal catalog API for typed searches beyond the locally seeded list, and fall back to all configured channels when upstream offer metadata does not yet expose channel restrictions.
- Align the HUP token flow with the live Webabo integration by using confidential-client authentication on the token request, including the legacy `PPA:` Basic credential fallback and corrected `PARADISE` realm example URLs.

### Fixed

- Repair the JSON formatting in `client_secrets.example.json` so local tooling can safely parse the HUP/Webabo example structure.

## [v1.0.10] - 2026-03-19

### Fixed

- Accept Microsoft Entra issuer metadata that uses the documented `{tenantid}` placeholder so valid tenant-specific ID tokens are no longer rejected during callback validation.
- Keep OIDC ID token validation compatible with providers that publish JWKS keys without an `alg`, while only allowing safe signing algorithms from provider metadata, Microsoft Entra `RS256`, or a narrow asymmetric fallback allowlist.

## [v1.0.9] - 2026-03-19

### Removed

- Remove the obsolete werfsleutel barcode reference docs from `assets/` and `docs/` now that barcode generation and management no longer live in the active Symfony runtime.

### Fixed

- Validate OIDC ID tokens against provider JWKS before trusting nonce, issuer, audience, expiry, or roles, and harden login redirect targets to safe relative paths only.
- Default Teams presence sync off unless explicitly enabled, keep presence scopes out of the default authorization request, drop refresh-token storage from the persisted session token, and reject expired session tokens in the auth and API readers.
- Harden logout to require a POST request with CSRF validation and serve Swagger UI from local vendored `public/vendor/swagger-ui-dist` assets instead of an unpinned remote CDN.

## [v1.0.8] - 2026-03-17

### Added

- Add a Symfony migration contract matrix and PHPUnit coverage for public/protected route behavior, OIDC helper logic, forwarded-prefix handling, and core API workflows.
- Add PostgreSQL-backed Symfony sessions for `sc-187732` by wiring Doctrine DBAL/ORM, a PDO session handler, bootstrap/cleanup console commands, local Compose PostgreSQL, and callback regression coverage while documenting the remaining cluster follow-up for a future 3-replica rollout.
- Add a pull-request workflow that validates the production build, PHPUnit, Node tests, and `script/check` for the Symfony-first runtime.

### Changed

- Replace the Flask runtime with a Symfony 7.4 LTS application on FrankenPHP while keeping the existing GHCR image contract, port `8000`, `/kiwi` and `/kiwi-preview` reverse-proxy prefixes, `/auth/callback` callback path, and the local fallback OIDC flow intact.
- Upgrade the KIWI runtime baseline to PHP 8.4 and Symfony 7.4 LTS across Composer constraints, Docker runtime, CI validation, and developer documentation.
- Port the existing page/API contract to Symfony controllers and services, including session-backed POC state, catalog and workflow endpoints, Teams presence sync, prefix-aware asset/login/logout URL generation, and provider logout fallback to `/logged-out`.
- Keep local Docker Compose and image publishing contracts stable while switching the app container to a Composer-built FrankenPHP image and preserving `make compose-smoke-oidc` as the required OIDC regression check.
- Commit `.env` as the default Symfony dev configuration, keep `.env.local` as the local-only override, retain `.env.test` for PHPUnit, and normalize Docker Compose around a dev-first Symfony container at `/app` with explicit `dev` and `prod` Docker targets.
- Make the OIDC runtime resolver accept both the documented secret file mount and the existing Flux-mounted file path so local Compose and cluster deployments keep working through the same entrypoint flow.
- Adopt Symfony AssetMapper with `assets/` as the only frontend source directory, compile production assets during the Docker prod build, move Node tests to `tests/frontend/`, and stop tracking `public/assets/` plus `app/static/assets/` as hand-managed source trees.
- Record the `app/static/assets/js` slice-classification audit and no-move decision for non-slice JS modules in `plan/app-js-to-slices-checklist.md`.

### Removed

- Remove the legacy customer-subscription action bridge module by deleting `getLegacyFunction`, `callLegacy`, and `registerCustomerSubscriptionActions`, so `app/static/assets/js/app/index.js` now relies on slice-owned handlers.
- Remove `app/static/assets/js/app/legacy-loader.js` by inlining `ensureRuntimeScriptsLoaded` into the app entrypoint that owns bootstrap orchestration.
- Archive the last Flask-only runtime on `archive/kiwi-flask-runtime`, remove the legacy Flask source tree plus Python tests from the active repo, and replace the fallback OIDC smoke check's Python dependency with Node.

### Fixed

- Keep the Symfony OIDC browser flow compatible with fallback Keycloak by sending space-delimited scopes in the authorization redirect and registering a dedicated `OidcUser` provider so authenticated sessions survive the post-callback page load.
- Load the main and static-page ES module entrypoints through Symfony importmaps and expose hashed legacy runtime script URLs from Twig so nested frontend assets keep resolving behind `/kiwi` and `/kiwi-preview`.

## [v1.0.7] - 2026-02-12

### Added

- Add `/api/v1/status` endpoint with API status and rate limit snapshot.
- Add a local Docker Compose preflight check that validates `client_secrets.json` before the app starts.
- Add a local fallback Keycloak realm for Docker Compose with seeded Kiwi roles and test users.
- Add fallback OIDC test user `donny` with no Kiwi roles for access-denied testing.
- Add OIDC runtime mode resolution and container entrypoint scripts for external vs fallback secrets.
- Add a `make compose-smoke-oidc` smoke test for fallback OIDC token/role validation.
- Add agent workday stats to the status menu, including active session time and handled call count.
- Add `/api/v1/agent-status` API with optional Microsoft Teams presence sync for Entra sessions.
- Add authenticated `/api/v1` POC API blueprints for bootstrap, customer domain flows, subscriptions, article workflows, catalog data, call queue/session controls, debug reset, and current-user context.
- Add server-side session-backed POC state and catalog services plus API integration tests that verify auth guarding and core workflow behavior.
- Add dynamically generated Swagger/OpenAPI endpoints at `/api/v1/swagger.json` and `/api/v1/swagger` to reflect all registered Kiwi v1 API routes.

### Changed

- Replaced the remaining monolithic frontend flow with module-first architecture: `app/static/assets/js/app/index.js` now owns bootstrap/runtime orchestration and legacy state is centralized in `app/static/assets/js/app/legacy-app-state.js`.
- Completed the slice migration across core domains: app shell, localization, bootstrap/state, customer search/detail/contact history, subscription role/workflow flows, winback, article search/order, delivery remarks/date picker, werfsleutel, and call/queue/agent/disposition/debug.
- Removed migration-era compatibility layers after slice ownership stabilized: deleted `legacy-loader.js`, deleted `legacy-actions-customer-subscription.js`, removed proxy/facade wrappers, and replaced `window` fallback lookups with explicit dependency wiring.
- Standardized UI interaction handling on delegated `data-action` routing and added maintainability guardrails via `script/check` plus `docs/reference/action-router-conventions.md`.
- Reorganized frontend JS asset layout into clearer module folders (`app/`, `i18n/`, and temporary `legacy/` during transition), then removed obsolete legacy files and updated template script references.
- Expanded i18n coverage from templates to dynamic runtime UI: added full English parity, profile locale switching, translated remaining runtime strings, and switched formatting to active-locale date/time/currency behavior.
- Modernized local development and OIDC behavior with fail-fast preflight checks, automatic fallback mode when `client_secrets.json` is missing, local `/kiwi-oidc/` routing, mode-aware scopes, and health-check gated startup ordering.
- Updated agent status UX/backend behavior: avatar-style status menu, persistent backend status updates, Teams sync guardrails, expanded status set, and call-transition-based auto status changes.
- Shifted frontend data flows away from mock/localStorage behavior to authenticated `/api/v1` endpoints, while reducing duplicated frontend domain state in favor of bootstrap/API sources of truth.
- Tightened API platform consistency by validating numeric inputs with structured `400` responses, standardizing server-generated IDs/timestamps, and clarifying route boundaries for persons/subscriptions/workflow actions.
- Consolidated offer/workflow behavior: unified offer retrieval under `/api/v1/webabo/offers`, improved werfsleutel search/picker UX, and redesigned subscription signup around explicit `recipient`/`requester` roles with duplicate-detection safeguards.

### Fixed

- Correct the README local setup command to copy `client_secrets.example.json` to `client_secrets.json`.
- Make menu logout terminate local session and attempt OIDC provider logout before landing on a logged-out page.
- Prefix frontend API requests with the active script root (`/kiwi` or `/kiwi-preview`) so API calls resolve correctly behind the local gateway path.
- Clear selected werfsleutel/channel state when a barcode scan resolves to no match or an inactive offer, preventing stale submissions.
- Restore API fallback for Enter-based non-barcode werfsleutel lookups when the local cache misses, and clear stale selection when operators type a new query.
- Make `POST /api/v1/workflows/subscription-signup` atomic by validating both roles before creating new persons, preventing partial state writes on error responses.
- Remove hidden requester create-form controls when `sameAsRecipient` is enabled so browser required-field validation no longer blocks valid submit paths.

## [v1.0.6] - 2026-02-02

### Changed

- Build the OIDC redirect URI from the request host and prefix to avoid per-environment overrides.

## [v1.0.5] - 2026-02-02

### Added

- Add Docker Compose local HTTPS gateway flow for OIDC development.
- Add Docker Compose wiring for local OIDC client_secrets.json usage.
- Add GitHub Actions workflow to build and push GHCR images on version tag pushes.
- Add Makefile target to build a local `kiwi:dev` image from the app Dockerfile.
- Add OIDC login flow with role-based access control and a dedicated access denied page.
- Add unit tests for OIDC auth helpers.

### Changed

- Document local-only overlay usage and route production deployments to the cluster config repo.
- Generate local Docker Compose TLS certs automatically via a dedicated service.
- Document GHCR image publishing and local `kiwi:dev` builds in the README.
- Move Python dependency definitions to `pyproject.toml` for uv installs.
- Bump Alpine base images to 3.19 to unlock newer build tooling.
- Bump the app runtime to Python 3.12.
- Convert auth helpers into a dedicated `app/auth` package.

### Removed

- Remove the production Kustomize overlay under `infra/k8s/overlays/prod`.
- Remove Kubernetes/Helm manifests, scripts, and GitOps docs to focus on Docker Compose.

### Fixed

- Install Alpine build dependencies needed for cryptography/cffi during image builds.
- Mount OIDC client secrets under `/run/secrets` to avoid bind-mount conflicts in Docker Desktop.

## [v1.0.4] - 2026-01-29

### Changed

- Changed version number again in html for testing auto tagging

## [v1.0.3] - 2026-01-28

### Changed

- Changed version number in html for testing auto tagging

## [v1.0.2] - 2026-01-28

### Added

- Added version number to html

## [v1.0.1] - 2026-01-28

### Changed

- changed background color

## [v1.0.0] - 2026-01-28

### Added

- Added UV support
- Added Flux v2 GitOps cluster definitions under `clusters/`
- Added blue/green deployment resources with active and preview services
- Documented local and production deployment steps in the GitOps guide
- Documented organization-owned repo bootstrap settings for Flux
- Expanded blue/green deployment explanations in docs and README
- Added blue/green glossary to the GitOps guide
- Moved cluster GitOps configuration to the bink8s-cluster-management repo

### Changed

- centralized deploy config in `infra/k8s/base/deploy.env` for scripts and kustomize
- fail fast when both local and prod targets are provided to Make
- pin add-on Helm chart versions via `infra/k8s/base/deploy.env`
- Update deploy-addons script to install Gateway API, NGINX Gateway Fabric, and cert-manager CRDs
- Pin the NGINX Gateway Fabric chart version and require the --confirm-prod flag for production installs
- Remove ingress-nginx chart artifacts and references in deploy config
- Configure cert-manager values for CRDs, add Gateway API ACME issuers, and install the issuer chart during addons
- Update deploy-app to wait for all kiwi deployments after applying kustomize overlays

[Unreleased]: https://github.com/bindinc/kiwi/compare/v1.0.48...HEAD
[v1.0.48]: https://github.com/bindinc/kiwi/compare/v1.0.47...v1.0.48
[v1.0.47]: https://github.com/bindinc/kiwi/compare/v1.0.46...v1.0.47
[v1.0.46]: https://github.com/bindinc/kiwi/compare/v1.0.45...v1.0.46
[v1.0.45]: https://github.com/bindinc/kiwi/compare/v1.0.44...v1.0.45
[v1.0.44]: https://github.com/bindinc/kiwi/compare/v1.0.43...v1.0.44
[v1.0.43]: https://github.com/bindinc/kiwi/compare/v1.0.42...v1.0.43
[v1.0.42]: https://github.com/bindinc/kiwi/compare/v1.0.41...v1.0.42
[v1.0.41]: https://github.com/bindinc/kiwi/compare/v1.0.40...v1.0.41
[v1.0.40]: https://github.com/bindinc/kiwi/compare/v1.0.39...v1.0.40
[v1.0.39]: https://github.com/bindinc/kiwi/compare/v1.0.38...v1.0.39
[v1.0.38]: https://github.com/bindinc/kiwi/compare/v1.0.37...v1.0.38
[v1.0.37]: https://github.com/bindinc/kiwi/compare/v1.0.36...v1.0.37
[v1.0.36]: https://github.com/bindinc/kiwi/compare/v1.0.35...v1.0.36
[v1.0.35]: https://github.com/bindinc/kiwi/compare/v1.0.34...v1.0.35
[v1.0.34]: https://github.com/bindinc/kiwi/compare/v1.0.33...v1.0.34
[v1.0.33]: https://github.com/bindinc/kiwi/compare/v1.0.32...v1.0.33
[v1.0.32]: https://github.com/bindinc/kiwi/compare/v1.0.31...v1.0.32
[v1.0.31]: https://github.com/bindinc/kiwi/compare/v1.0.30...v1.0.31
[v1.0.30]: https://github.com/bindinc/kiwi/compare/v1.0.29...v1.0.30
[v1.0.29]: https://github.com/bindinc/kiwi/compare/v1.0.28...v1.0.29
[v1.0.28]: https://github.com/bindinc/kiwi/compare/v1.0.27...v1.0.28
[v1.0.27]: https://github.com/bindinc/kiwi/compare/v1.0.26...v1.0.27
[v1.0.26]: https://github.com/bindinc/kiwi/compare/v1.0.25...v1.0.26
[v1.0.25]: https://github.com/bindinc/kiwi/compare/v1.0.24...v1.0.25
[v1.0.24]: https://github.com/bindinc/kiwi/compare/v1.0.23...v1.0.24
[v1.0.23]: https://github.com/bindinc/kiwi/compare/v1.0.22...v1.0.23
[v1.0.22]: https://github.com/bindinc/kiwi/compare/v1.0.21...v1.0.22
[v1.0.21]: https://github.com/bindinc/kiwi/compare/v1.0.20...v1.0.21
[v1.0.20]: https://github.com/bindinc/kiwi/compare/v1.0.19...v1.0.20
[v1.0.19]: https://github.com/bindinc/kiwi/compare/v1.0.18...v1.0.19
[v1.0.18]: https://github.com/bindinc/kiwi/compare/v1.0.17...v1.0.18
[v1.0.17]: https://github.com/bindinc/kiwi/compare/v1.0.16...v1.0.17
[v1.0.16]: https://github.com/bindinc/kiwi/compare/v1.0.15...v1.0.16
[v1.0.15]: https://github.com/bindinc/kiwi/compare/v1.0.14...v1.0.15
[v1.0.14]: https://github.com/bindinc/kiwi/compare/v1.0.13...v1.0.14
[v1.0.13]: https://github.com/bindinc/kiwi/compare/v1.0.12...v1.0.13
[v1.0.12]: https://github.com/bindinc/kiwi/compare/v1.0.11...v1.0.12
[v1.0.11]: https://github.com/bindinc/kiwi/compare/v1.0.10...v1.0.11
[v1.0.10]: https://github.com/bindinc/kiwi/compare/v1.0.9...v1.0.10
[v1.0.9]: https://github.com/bindinc/kiwi/compare/v1.0.8...v1.0.9
[v1.0.8]: https://github.com/bindinc/kiwi/compare/v1.0.7...v1.0.8
[v1.0.7]: https://github.com/bindinc/kiwi/compare/v1.0.6...v1.0.7
[v1.0.6]: https://github.com/bindinc/kiwi/compare/v1.0.5...v1.0.6
[v1.0.5]: https://github.com/bindinc/kiwi/compare/v1.0.4...v1.0.5
[v1.0.4]: https://github.com/bindinc/kiwi/compare/v1.0.3...v1.0.4
[v1.0.3]: https://github.com/bindinc/kiwi/compare/v1.0.2...v1.0.3
[v1.0.2]: https://github.com/bindinc/kiwi/compare/v1.0.1...v1.0.2
[v1.0.1]: https://github.com/bindinc/kiwi/compare/v1.0.0...v1.0.1
[v1.0.0]: https://github.com/bindinc/kiwi/releases/tag/v1.0.0
