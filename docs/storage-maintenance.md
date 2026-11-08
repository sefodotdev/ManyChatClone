# SQLite maintenance

The app and delivery worker must share one `DATABASE_PATH` and the same stable token encryption key. Existing `.env.local` and local records must not be overwritten during implementation or verification.

## Backup

Run `npm run backup`. The standalone script loads the configured path without importing the application/migration module. It creates a consistent SQLite snapshot using `VACUUM INTO`, verifies `PRAGMA integrity_check`, sets mode `0600`, and refuses to overwrite an existing destination. The default directory is ignored `data/backups/` with mode `0700` when newly created. An optional explicit target can be passed with `npm run backup -- /absolute/path/to/new-backup.sqlite`.

The snapshot includes encrypted channel credentials, password hashes, message data and sessions. It is sensitive even though channel tokens are encrypted. Preserve the encryption key separately; changing it makes existing tokens unreadable. Backup copying does not rotate keys, delete records, restart services or call Meta.

## Migrations

The legacy workspace-column migration remains compatible. Subsequent schema changes are recorded in `schema_migrations` and run under a single `BEGIN IMMEDIATE` transaction. App/worker simultaneous startup is supported by SQLite's write lock and busy timeout. Version 1 introduces revisions, contacts/tags/runs, folders/settings/audit, and snapshots existing non-draft automations without changing original fields. Version 2 adds worker heartbeat storage. Migrations are forward-only; rollback uses a verified backup and the matching application release.

## Restore procedure (operator action; not executed during implementation)

1. Identify the exact app and worker processes using this database. Arrange a maintenance window and stop both through their owning process manager. Do not stop unrelated applications or tunnels. Keep a fresh backup of the current state before any restore, if readable.
2. Verify the selected backup with a read-only SQLite connection and `PRAGMA integrity_check`. Retain its creation time and associated encryption key/release. Copy it to a **new, unused database filename** with owner-only permissions. Do not overwrite the active database or mix an old database with another file's WAL/SHM sidecars.
3. Before starting the restored worker, quarantine all `pending` and `processing` jobs as `review`. Their provider outcomes may have occurred after the snapshot. Preserve existing `sent`, `failed`, `cancelled` and `review` records. Pause restored automations. Clear restored `sessions` and `pending` OAuth selections so logged-out sessions and consumed authorization state cannot be revived. Do these changes against the restored copy only, inside one transaction.
4. Set the app and worker to the same new restored path while preserving the correct encryption key and the intended public origin. Start the app with delivery still paused. Check isolation, counts, credential decryption/readiness, callback configuration and application migration status. No test message should be sent automatically.
5. Reconcile provider outcomes and webhook deduplication with records newer than the snapshot before individually resuming any rules. Restoring an older event ledger can make a previously handled webhook look new; restoring a pending send does not establish that it never happened. If no reconciliation evidence exists, keep affected rules paused and wait out affected comment eligibility rather than automatically replaying uncertain work.
6. Confirm app/worker heartbeat and queue state, then resume only the reconciled eligible work. Keep the pre-restore snapshot for controlled rollback until the restored installation has been verified.

No scheduled backups, retention policy, off-host recovery service, verified restore drill, deauthorization callback or personal-data erasure is claimed by this script. Those remain explicit operational roadmap items. Restoring older backups can resurrect erased data unless an erasure journal is applied; that lifecycle must be designed before public service.
