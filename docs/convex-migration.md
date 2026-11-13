# Convex backend and SQLite cutover

The application runtime uses Convex exclusively. Next.js on Vercel retains the existing API routes and Clerk UI. There is no runtime SQLite connection and no standalone worker. SQLite support remains in offline snapshot/export tools and legacy migration regression tests.

## Account and environments

On 9 November 2026 the owner completed the official interactive login, explicitly confirmed the new team **seif-kh0304**, and authorized accepting Convex's terms. A new `manychat-clone` project was provisioned in that team. The previous CLI credentials were preserved privately under ignored `data/convex-account-checkpoint/` before forced login. Never copy those old credentials or deploy keys into this project.

- Development: `dapper-gecko-449`, Ireland, `https://dapper-gecko-449.eu-west-1.convex.cloud`.
- Production: `brainy-goldfish-703`, `https://brainy-goldfish-703.convex.cloud`. Convex provisioned production in its default US region independently of the selected development region. Vercel functions use `iad1` to align with production.
- Private target files: `data/convex-new-account.env` and `data/convex-production-target.env`. They contain only the new target's configuration. Neither is committed.
- `.env.local` remains the original application configuration. `.env.convex.local` selects local development's Convex target. `scripts/run.mjs` loads these without replacing inherited environment variables.

The official CLI writes `.env.local` even when an alternate `--env-file` is selected. Use the source-view wrapper for local administration:

```bash
node scripts/convex-cli.mjs dev --once --env-file data/convex-new-account.env
node scripts/convex-cli.mjs deploy --env-file data/convex-production-target.env
```

It runs the official CLI in a temporary directory with linked source files and copies generated target settings only to the dedicated target file. It does not modify the application's `.env.local`. The normal official `convex dev` remains available for a fresh installation without existing settings.

## Backend audit and ownership

| Previous runtime | Convex replacement |
| --- | --- |
| SQLite automation/channel JSON | Indexed `automations`, `channels`; transactional publication and operational controls |
| Draft/published snapshots | Immutable `revisions`; stable public UUIDs, revision IDs, node IDs and queued text |
| Clerk workspace registry | `app_users`, `workspace_memberships`, `workspaces`; Clerk JWT subject verified in each backend operation |
| Legacy password/session state | Server-only actions, salted scrypt hashes, indexed expiring `sessions` and `limits`; explicitly claimed workspaces reject old sessions |
| OAuth state and candidates | Indexed expiring `pending`; atomic consumption; AES-256-GCM encrypted Page candidates and tokens |
| Events, jobs and polling worker | Atomic account-scoped ingestion, stable event IDs, durable scheduled actions, job attempts and watchdogs |
| Contacts/tags/runs/folders/settings | Dedicated indexed tables, preserving IDs and account/person scope |
| Delivery history/audit/readiness | Scoped queries over retained jobs, attempts, reviews, runs and audit records |
| Backups and schema versions | Consistent offline source snapshot, hashed import manifest, idempotent atomic batches; Convex schema validation/index deployment |

Public Convex queries never return token ciphertext, password hashes, sessions or OAuth Page credentials. No public API accepts a trusted user ID or workspace ID. The backend derives the active workspace from a verified Clerk identity and checks membership. The optional legacy gateway secret is server-only and cannot enter Clerk-owned workspaces. Internal integration reads/mutations recheck authorization after external calls. External provider actions use the Node runtime; database mutations never perform provider I/O.

As of 13 November 2026, the shell reads only settings and channels. Contacts and delivery/audit history use bounded cursor pages in the UI. Jobs use workspace/status/flow/date bounds; Home activity reads the latest 100 directly through its index. Search scans up to 250 contacts or 500 history records per page; continue with Next for remaining history. Compatibility numbered-page reads, exact dashboard/readiness/flow totals and contact CSV export retain explicit 10,000-record guards. A report failure cannot block shell entry. No history is deleted and no incomplete count is presented as exact. Exact totals beyond these bounds require a deliberate counter/backfill design. Queue processing remains separately bounded and does not read entire tenants to find work.

## Delivery safety

`delivery.ingest` verifies account ownership before looking at rules, deduplicates the signed event, evaluates the published revision, and creates contacts/runs plus independent reply/DM jobs in one mutation. Text and variation selection are fixed there.

The pump claims at most four actions globally, with one in flight per channel and a one-second lane interval. Claim, attempt creation, action scheduling and watchdog scheduling commit together. Every send checks current pause/delete/trigger/channel state immediately before dispatch. A pause can still race with an external request already dispatched; no database can retract that request.

Scheduled actions have no broad automatic retry wrapper. Only an explicit structured transient provider rejection below HTTP 500 can retry, at most five attempts, with exponential backoff. Transport errors, unreadable responses, HTTP 5xx, missing confirmation IDs, interrupted execution and stale completions require review. A failed persistence step after acceptance never enters the send retry branch. Watchdogs quarantine actions that fail to confirm within two minutes. Operator resolution records evidence and never resends.

Actual sending requires `DELIVERY_MODE=live` and either `APP_ENVIRONMENT=production` or the explicitly authorized development opt-in (`APP_ENVIRONMENT=development` and `ALLOW_DEVELOPMENT_DELIVERY=true`). The current app uses the development backend; see [current deployment policy](vercel-deployment.md). Imported queued/in-flight jobs never resume automatically, even if the delivery gate later opens. Other development and preview environments remain blocked. Tests use temporary storage, temporary credentials and mocked sends; the production API smoke uses the official pinned local Convex backend and makes no real Meta sends.

## Reversible data migration

1. Stop only this application's old SQLite app/worker through its process manager and stop accepting writes at the old origin. Never run old and new delivery engines simultaneously. Inspect the old queue before cutover. Do not use process-name-wide kill commands.
2. Preserve the original `TOKEN_ENCRYPTION_KEY`, `.env.local`, original database including recovery files, and matching old code revision. The encryption key must stay identical on the target. Do not commit snapshots, manifests, password hashes, credentials or private configuration.
3. Export using Node 24 and the existing configuration:

   ```bash
   npm run migrate:sqlite -- --output data/a-new-migration-directory
   ```

   The exporter opens the source read-only, creates a consistent `VACUUM INTO` snapshot, and exports from that snapshot, never from a live WAL copy. It refuses to overwrite an output directory. Source schema version must be 5. Older sources must be migrated with the previous release against a **copy** first. Batches and manifests have owner-only permissions. Stable IDs/references and encrypted token bytes are retained. The manifest records source and batch digests plus the encryption-key fingerprint.

4. Verify the authenticated team and the exact new target. Deploy schema/functions with sending disabled. Set `MIGRATION_MODE=import` only on the intended target, keep `DELIVERY_MODE=disabled`, then import:

   ```bash
   npm run migrate:sqlite -- --import --output data/a-new-migration-directory \
     --confirmed-team seif-kh0304 --env-file data/convex-production-target.env
   ```

   The importer checks snapshot/batch digests and encryption-key continuity. Each batch commits atomically and resumes only with its original digest. Existing conflicting IDs cause failure rather than overwrite. It neither decrypts tokens for delivery nor calls Meta. All old `pending`/`processing` jobs and processing attempts become `review`; existing sent/failed/cancelled/review jobs remain unchanged. Old OAuth pending records expire immediately. Event deduplication records are retained indefinitely, preventing webhook replay.

5. Compare manifest counts with the admin-only verification query and reconcile stable references/credential ciphertext. Do not count the scheduler heartbeat/lane tables as migrated application records:

   ```bash
   node scripts/convex-cli.mjs run migration:verify --env-file data/convex-production-target.env
   ```

   `migration:record` is an internal admin-only reconciliation query; never expose its output in logs because it can include credentials. Disable `MIGRATION_MODE` immediately after verification. Keep the snapshot through the rollback window.
6. Point Vercel production at the production Convex URL. Keep preview on a separate, empty development/preview database. Update Meta's OAuth redirect/app domain and webhook callback to the stable Vercel/custom origin. Verify the challenge, signed ingress and auth without initiating live messages. Real authorization/delivery is a separate controlled check.

### Rollback

First disable Convex live delivery and stop inbound writes at the new origin. Export the current Convex database and retain an audit of all post-cutover sends/reviews before switching anything. A historical SQLite snapshot does not contain these outcomes. Reconcile them to avoid replay; do not blindly restart the old worker. Restore the old code and a **new copy** of the verified SQLite snapshot with its original encryption key, quarantine every old pending/processing job, expire restored OAuth material/sessions, and keep automations paused while reconciling. Never overwrite the original source database or start both delivery engines.

Convex-to-SQLite automatic reverse replication is intentionally absent: an offline old snapshot is safe rollback material only after reconciliation. Frontend-only Vercel rollback should continue using the migrated Convex database if the selected code supports its API.

## Operations and recovery

The `delivery-worker` runtime record is the completed pump heartbeat. A 30-second Convex cron recovers stalled scheduling; watchdogs retain uncertainty rather than resending. Expired OAuth/session/rate-limit records are pruned in bounded batches every fifteen minutes. Event deduplication IDs, revisions, attempts and review evidence are not pruned automatically. Use Convex export/backups and restore procedures for current runtime data; `npm run backup` is now **SQLite-source-only**.

Inspect pending/review/failed outcomes and attempt/provider IDs in Delivery activity. Do not use dashboard "rerun action" for sends. Do not import a native Convex backup with sending enabled. Quarantine restored in-flight/pending jobs and reconcile provider acceptance before resuming.

Official references: [Convex Clerk integration](https://docs.convex.dev/auth/clerk), [scheduled functions](https://docs.convex.dev/scheduling/scheduled-functions), [Vercel hosting](https://docs.convex.dev/production/hosting/vercel), [Convex backups](https://docs.convex.dev/database/import-export).

## Executed cutover and verification

On 9 November 2026, an owner-only consistent source snapshot and manifest were created at ignored `data/convex-cutover-snapshot/`. Integrity checking returned `ok`. The source queue contained eight `sent` jobs and no pending/processing jobs. The import completed into the new production deployment; **34 durable records** were reconciled field-for-field, including stable IDs, Clerk memberships, immutable revisions, delivery history and token ciphertext. Imported totals included five workspaces, two identity records, three memberships, two automations, one channel, two revisions, one contact, one run, eight sent jobs, four deduplication events and five audit records. Ephemeral OAuth/session/limit records are excluded from the durable reconciliation because they expire. The manifest and private `verification.json` retain evidence without committing sensitive data.

`MIGRATION_MODE` was set back to `disabled`; `DELIVERY_MODE` remains `disabled`. The original database and configuration remain available. Production is at **https://manychat-clone-lilac.vercel.app**; Vercel reported the deployment `READY` with Node 24. Both Meta webhook objects were updated to that origin, preserving their fields, and read back successfully. The verification challenge and a signed empty-event request both returned HTTP 200; unauthorized application APIs returned 401. No recipient messages were sent for migration or validation.

Verification passed: **52 tests** (24 Node tests, 28 Convex tests), typecheck, production build, isolated production API smoke, channel-origin smoke, UI regression smoke, and the opt-in development Clerk OTP/workspace/revocation smoke. The Clerk test created and removed only its reserved random test identity; its database was disposable local Convex. Provider HTTP 5xx/unreadable/missing-ID responses, transport failures, concurrent send invocation, watchdog interruption, tenant isolation and import quarantine have explicit tests. Vercel's recent production error-log query returned no error records. Real recipient delivery remains unverified and disabled. Meta's current `public_profile` Standard Access warning remains an external limitation for unrestricted Facebook Login for Business.
