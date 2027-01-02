# Changelog V1
- worker.js: primary D1, cache KV, atomic D1 batch/version guard, route PATCH payload validation, no fallback to cache on D1 read failure, explicit session identity check, scope validation & ID dedup/upsert, protected deletion, append logs, account & switch-role APIs, recipient-scoped verification, personal dismiss, reset guard.
- src/context/AppContext.tsx: local diffs (upsert changed records only), no automatic stale version retry, no cross-tab data payload, no cached private hydration or automatic seed, clear private collections on role transition, scoped request headers, notification filtering, per-account dismiss, error-safe reset/Google login handling.
- src/utils/notificationPolicy.js: shared recipient/read/dismiss policy. PAC notices only PAC/super; branch notices require explicit unit; legacy unscoped all/verification defaults PAC unless explicitly marked safe broadcast. Existing notification records stay in storage.
- DashboardLayout.tsx: choose explicit recipient, default Admin PAC. WebsiteSettingsView.tsx: disabled destructive reset with explanatory message.
- server.ts, functions/api/_auth.ts, functions/api/state.ts, functions/api/_verify.ts, functions/api/notifications/dismiss.ts: compatibility changes for notification policy, upsert and scope. Integration tests on these alternative backends remain pending. Legacy PHP/MySQL untouched.
- src/utils/rbac.ts and leadershipSync.ts: prevent name fallback when explicit scope ID mismatches, restrict main chair lookup, use matching name and organization for photo fallback, handle malformed URL identifiers.
- package.json, package-lock.json, bun.lock: esbuild compatibility and repeatable tests.
- tests: local Worker integration mocks and frontend utility regression (see README).
