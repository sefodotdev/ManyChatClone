# Browser caching audit — 11 November 2026

The app previously fetched automations, channels, activity, statistics, readiness,
and a contact page every 15 seconds. Changing the automation/statistics objects
then retriggered a seventh request for the library and its loading state. The
workspace switcher, folders, tags, installations, media, details and histories
also fetched again on every mount or open.

The app now uses SWR with an in-memory cache owned by each authenticated
account/workspace shell. Server-rendered essential shell data (settings and
channels) and the account catalog seed that cache. Optional dashboard reports
load only in mounted screens, independently from shell hydration. The workspace layout persists across workspace navigation; the account
layout persists between account management and creation. URL-only filters use
Next.js's integrated History API, avoiding another server shell render.

| Data                                                             | Fresh for            | Background updates                                                |
| ---------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------- |
| Workspace selector, folders, tags, settings, installed templates | 5 minutes            | Reopen/focus/reconnect when stale; invalidate after related edits |
| Account catalog                                                  | 30 seconds           | Reopen/focus/reconnect when stale; fresh after OAuth returns      |
| Connected channel and readiness                                  | 1 minute             | Readiness every minute on Home and Account/Access settings        |
| Automations and library results                                  | 30 seconds           | Every minute on Home/library; preserve rows while updating        |
| Contact lists/details, delivery/log lists                        | 30 seconds           | Every minute while mounted and visible                            |
| Home statistics, activity and contact count                      | 30 seconds           | Every minute on Home only                                         |
| Editor metrics/revisions, delivery details                       | 30 seconds           | Open/focus when stale; invalidate after related edits             |
| Channel post/media pages, including pagination cursors           | 5 minutes            | Open/focus when stale; invalidate after channel changes           |
| Static fonts                                                     | 1 day in browser/CDN | Stale-while-revalidate for 7 days; assets are public              |

All resources deduplicate concurrent requests and equivalent query-parameter
orders. Library layout/template-dialog URL parameters do not create new data
keys. Cached rows render immediately on reopening; stale rows remain visible
while the request runs. Refresh explicitly bypasses freshness. Background timers
stop for hidden/offline tabs and unmounted resources. The editor has no periodic
draft replacement, and cached first-save history is discarded after leaving it.

Successful writes invalidate the matching lists, details and dependent summaries.
Mounted queries refresh without clearing their display; inactive queries become
stale for their next open. Failed writes preserve cached data and are never
retried automatically. An older GET response cannot repopulate the cache after a
newer successful write. Home contact counts use an existing count-only backend
read instead of downloading a contact page.

The browser cache is never written to localStorage, sessionStorage or a shared
server cache. A new verified identity/workspace gets a separate provider, and
workspace switches/sign-out continue to use full document navigation. Workspace
API requests include the originating workspace ID; the authenticated guard
rejects an active-workspace mismatch rather than caching another tab's workspace
response. Existing backend membership and authorization checks remain required.

Authentication, sessions, OAuth handoffs, tokens, exports, webhooks, writes, live
message sends and runtime delivery gates remain uncached. Server pages and
private APIs retain no-store headers; generated versioned JS/CSS retain Next.js's
immutable asset caching. No service worker or persistent private-data cache is
introduced. Hard reload deliberately obtains current authenticated server data.

Validation includes hook/component tests for the actual workspace menu, cache
hydration, deduplication, expiry, silent updates, active/inactive invalidation,
failed writes, mutation/read races, scope changes and hidden-tab behavior. API
smoke covers count-only reads, cache headers and workspace mismatch rejection.
The browser smoke also checks a full former 15-second polling cycle, List/Grid
cache reuse, and navigating away/back without refetching fresh lists.
