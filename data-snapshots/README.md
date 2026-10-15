# Local database snapshots

These private repository archives preserve the local project data as of 2026-10-15. They do not contain a snapshot of the Railway production volume or browser localStorage.

- `pandamesh-2026-10-15.tar.gz`: PGlite export of the main local database. Restoring it and comparing the row counts of all 30 public tables succeeded. The adjacent JSON records table counts and the archive SHA-256.
- `pandamesh-recovery-20260816-1809-raw.tar.gz`: original recovery directory, archived without changes. Every archived file was compared with its source. Opening a copy with the current PGlite version aborts, so this archive is preserved for recovery investigation, not marked as a working restore.

Install project dependencies with `npm ci`, then restore the main snapshot into a **new** directory:

```sh
node scripts/database-snapshot.mjs restore data-snapshots/pandamesh-2026-10-15.tar.gz apps/api/data/restored-pandamesh
```

Set `DATABASE_PATH` to the absolute path of that restored directory when starting the API. The helper refuses to overwrite an existing destination. Export additional snapshots with:

```sh
node scripts/database-snapshot.mjs export apps/api/data/pandamesh data-snapshots/new-snapshot.tar.gz
```

The exporter works on a temporary copy, checks that the source stayed unchanged during copying, and verifies that the exported archive can be restored with matching table counts. Pause API writes if the exporter reports concurrent changes.

API keys and other local credentials are excluded from Git. Configure them separately using `.env.example`. Dependencies, build output and caches can be regenerated from the committed source and lockfile.
