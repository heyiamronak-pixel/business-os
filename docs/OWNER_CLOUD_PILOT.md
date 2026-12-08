# Staging owner cloud pilot

This is a limited, test-data-only owner pilot, not a production multi-tenant ledger.
Deploy previews use a browser-publishable key and verified Supabase email/password sessions.
The public key is intentionally public; no database password or service-role key is committed.
Unlinked prototype local storage is never uploaded automatically. New local caches are
namespaced by verified account ID. Session tokens are stored only in sessionStorage.
Manual save/load supports the signed-in owner's single backup, with revision checks against
concurrent updates. Restoring first keeps a local pre-restore copy. Optional session-only owner auto-backup uses debounced writes and stops on conflicts or errors. It never silently adopts a conflicting remote revision. Restore is explicit and retains a previous local copy; JSON export is available. This is not live multi-user synchronization.
The attendance prototype is disabled in cloud mode because it uses device-global storage.

Release gates remaining: browser sign-up/confirmation and password recovery tests, reliable
production email delivery, cross-device acceptance, full per-business membership and
transaction-level APIs, audited import/restore, employee permissions, attendance security,
server-side subscription entitlements/payment processing, legal/privacy and production tests.
No actual customer data should be used until those gates are complete.

PWA manifest and icon assets added; service worker deliberately does not cache business data.
Verify installation on Android/iOS; offline editing is not supported.

Deploy previews only: Explore demo workspace creates fictional sample records in an ephemeral in-memory repository. It does not authenticate, access owner backups, or persist to account storage. Attendance remains disabled. No production demo flag is enabled. Reload or exit discards demo changes.
