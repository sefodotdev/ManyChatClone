# Storage maintenance

Convex is the runtime database. Use Convex exports/backups and the [migration/recovery guide](convex-migration.md) for current operations. No app process or standalone worker reads the SQLite file.

`npm run backup` remains available only for the preserved SQLite source. It opens that source read-only, creates a consistent `VACUUM INTO` copy, runs `PRAGMA integrity_check`, applies owner-only permissions and refuses to overwrite any target. The snapshot contains sensitive records and encrypted tokens; preserve the matching encryption key separately.

`npm run migrate:sqlite` creates a consistent source snapshot and hashed batch manifest. Import is explicit, requires the verified new-account target, refuses conflicting IDs, and quarantines old pending/in-flight delivery jobs. See the full guide before importing, restoring or rolling back.

Never restart an old SQLite worker alongside Convex delivery. Before any recovery, disable live delivery, retain the current runtime export and reconcile accepted/uncertain sends since the selected snapshot. Restored historical events and queues can cause duplicate delivery if replayed. Restore into a separate target, preserve IDs and encryption keys, and keep affected work under review until verified. No automated erasure/retention service or off-host restore drill is claimed.
