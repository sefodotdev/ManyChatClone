# Workspace reconnect notices

A dismissible connection banner appears above the current workspace's header,
including its automation toolbar. It targets that workspace's Facebook Page or
Instagram account only. The Accounts screen has no global reconnect banner and
there is no remaining-workspace count. Once this workspace reconnects successfully,
its notice disappears even if other workspaces still need to reconnect.

The server derives the notice from the current connection requirements, missing
permission evidence, missing Page subscription fields, or a confirmed revoked/
denied authorization error. Old records without a connection revision require
one reconnect for this update. A transient network/identity-check failure on an
otherwise current connection does not create an authorization notice.

Reconnect starts the existing authenticated Meta OAuth flow for the selected
channel and retains its original workspace. The OAuth return installs the exact
selected channel and records completion before redirecting into that workspace;
there is no second account-selection step for reconnects. Switching away and
back reads the persisted completion. Refreshing OAuth discovery assets
does not acknowledge any other workspace; only installation of the selected
channel records completion. OAuth discovery records the granted scopes,
respecting granular Page/account targets. Completing
installation records this authorization evidence only after Meta confirms the
Page webhook subscription. A cached pre-update asset, denied permission, cancelled
OAuth flow or unsuccessful subscription cannot acknowledge the update. No tokens
or secrets are included in banner data. An identity-only check cannot clear a
lost messaging grant.

If the fresh grant omits the selected Page/Instagram account, the callback reports
that access is missing instead of reconnecting a cached asset. A grant missing
required permissions also reports an error before installation. Other accounts
returned by the same approval keep their existing workspace completion status.
The reconnect screen always starts fresh Meta authorization for the selected
workspace, including when an old discovered asset remains in its account list.

The X dismisses only the current workspace connection for this visit. It does not
update the account or mark the requirements complete. Reloading can show the
notice again until reconnect succeeds. Dismissal is component state within the
existing identity/workspace cache boundary; it is not shared across users or
stored in a global browser preference. New requirements or a new revoked-access
event have a different notice key and can appear again.

Successful reconnect removes the notice when account/workspace data refreshes.
The OAuth return path loads fresh data; open pages also refresh connection state
on focus, network reconnection and the existing 60-second UI refresh interval.
Requirements are projected on the server, so a future revision can notify an
already-open client during its normal refresh.

## Future connection changes

Update `requiredMetaPermissions` / `requiredPageSubscriptions` in
`lib/meta-connection.ts` as appropriate and increment `META_CONNECTION_REVISION`
when existing connections must reconnect. Frontend-only releases do not require
a revision bump. Keep Instagram object webhook fields in Meta's app dashboard;
Instagram's linked-Page installation uses `feed`, not Instagram object fields.

Confirmed delivery authorization errors mark the relevant connection, fenced by
the connection timestamp so an older in-flight failure cannot flag a newer
reconnect. Existing dispatch fences, failed/uncertain outcomes and retry rules
are preserved. Reconnecting does not replay jobs or publish automations. This
notice does not grant Meta App Review or Advanced Access.

Tests cover confirmed versus failed reconnect completion, missing messaging
permissions, workspace isolation, current versus old connection requirements,
identity-only checks, stale delivery-error fencing, header placement, dismissal,
320/390px editor layout and disappearance after successful refresh.

## Reconnect diagnosis — 14 November 2026

The two installed workspace channels still had their 10 November completion
timestamps. Fresh OAuth discovery on 14 November returned other assets, but
omitted both installed accounts and the `business_management` scope. Refreshing
those unrelated discovery records cannot update either workspace. Meta documents
that business-linked Pages require business access and a role in the linked
business to appear in the Page list:
<https://developers.facebook.com/docs/graph-api/changelog/version17.0>.
The existing saved Facebook Login for Business configuration and asset access
therefore remain relevant; the app cannot grant missing Meta access itself.

The former callback also required a second installation step after authorization.
Reconnect now finishes that step for the exact state-bound workspace, using only
the fresh grant. Regression checks exercise the actual OAuth action for Facebook
and Instagram, then switch to the other pending workspace and back. They verify
persistent completion, original workspace identity, preserved disabled state,
no message jobs, and explicit failure for missing assets, missing permissions,
and an unconfirmed subscription. No successful live reconnect is claimed by
these fixture-based checks.
