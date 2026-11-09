# Next.js + Convex on Vercel

Next.js runs on Vercel, Convex runs the backend/database/background jobs, and Clerk remains the identity provider. Vercel needs no persistent filesystem, SQLite volume, worker process or polling cron. Node is pinned to 24.x. `vercel.json` selects Next.js and the production Convex region's nearest Vercel region, `iad1`.

## Environment separation

| Environment | Backend | Sending |
| --- | --- | --- |
| Isolated tests/smoke | Disposable official local Convex backend | Disabled; no live credentials |
| Local development/Vercel preview | `dapper-gecko-449` or a dedicated branch preview deployment | Disabled |
| Vercel production | `brainy-goldfish-703` | Disabled until real delivery is deliberately enabled |

The existing Clerk app is retained, including its user IDs. Its `convex` JWT template uses audience `convex`. Configure `CLERK_JWT_ISSUER_DOMAIN` on each Convex deployment to that Clerk instance's HTTPS frontend issuer. Never accept a user/workspace ID from a browser as authorization. Production Clerk keys, domain configuration and enabled email/Facebook methods remain Clerk instance responsibilities; the current installation uses its existing development Clerk instance rather than silently creating new identities.

Vercel production variables:

- `CONVEX_URL` = production Convex cloud URL. `NEXT_PUBLIC_CONVEX_URL` can mirror it; there is no browser database access in this integration.
- `AUTH_PROVIDER=clerk`, existing `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, and server-only `CLERK_SECRET_KEY`.
- `APP_URL` = stable production HTTPS origin. Keep Clerk callback origins and Meta's developer app settings aligned.
- Existing server-side Meta connection settings: `META_APP_ID`, `META_APP_SECRET`, `META_API_VERSION`, optional `META_LOGIN_CONFIG_ID`, `META_WEBHOOK_VERIFY_TOKEN`. The existing setup diagnostics also validate `TOKEN_ENCRYPTION_KEY`; this key must match Convex and remains server-only.

Convex production variables:

- `AUTH_PROVIDER=clerk`, `CLERK_JWT_ISSUER_DOMAIN`.
- The original `TOKEN_ENCRYPTION_KEY`, `META_APP_ID`, `META_APP_SECRET`, `META_API_VERSION`, `META_WEBHOOK_VERIFY_TOKEN`, `APP_URL`.
- `OWNER_PASSWORD` only for explicit legacy-workspace claiming; existing salted password hashes are migrated unchanged.
- `APP_ENVIRONMENT=production`, `DELIVERY_MODE=disabled`, `MIGRATION_MODE=disabled` after import.

Legacy compatibility deployments additionally need matching server-only `SESSION_SECRET` and `BACKEND_GATEWAY_SECRET`, plus explicit `AUTH_PROVIDER=legacy`. Keep the default Clerk mode. Preview variables use the separate dev backend and test Clerk configuration; omit live Meta credentials. Do not copy production database contents or enable sending in previews.

## Deploy

Before cloud setup, the owner must log in to their new Convex account through the official flow and confirm its target team. This checkpoint was completed for `seif-kh0304`. New machines must repeat authentication as the intended account; never borrow an existing deployment key from another project.

1. Deploy compatible Convex schema/functions to the verified target with `scripts/convex-cli.mjs` and a dedicated target file. Keep imports/side effects gated.
2. Run `npm test`, `npm run typecheck`, `npm run build`, then `npm run smoke`. Smoke launches a fresh local backend and the built Next.js server with temporary credentials; it does not touch the cloud data or old SQLite file.
3. Set Vercel environment variables through its dashboard/official CLI using stdin for secrets. Inspect the explicit linked project/team before deployment. Never pull environment variables over `.env.local`; use a separate filename.
4. Deploy Next.js with `vercel deploy --prod` after the production backend is compatible. `npm run build` does not deploy Convex implicitly or require a deployment key. This deliberate two-step process lets backend migration finish before application cutover. CI can perform the same steps with a **new-project-scoped** Convex key in its secret store, then build/deploy Vercel. No deploy key is embedded in source.
5. Preview deploys use Vercel's preview variables and a separate backend. For per-branch Convex previews, use the official preview deploy key workflow in CI and override the emitted deployment URL only for that preview; retain the disabled-delivery environment gate.
6. Verify deployed sign-in, unauthorized API responses, signed webhook challenge, workspace membership, and protected read/write flows. Inspect build/runtime logs and deployment state. Real Meta sends require separate provider evidence; a successful build or identity-read check is not proof of messaging permission or recipient receipt.

## Provider cutover

Set these exact Meta URLs for the stable production origin:

```text
https://YOUR-PRODUCTION-ORIGIN/api/meta/callback
https://YOUR-PRODUCTION-ORIGIN/api/meta/webhook
```

Update Facebook Login for Business's valid OAuth redirect, app domain/website and Instagram/Page webhook subscriptions in the existing Meta app. Keep the existing comments/feed fields and verify token. The deployed Next.js endpoint preserves raw-body HMAC verification and forwards the signed payload to Convex, which verifies it again before committing ingress. OAuth codes and tokens are exchanged only in Convex Node actions. Existing stored account tokens remain encrypted under their original key.

Leave delivery disabled while validating callbacks, account permissions, imported counts and operator review. Do not turn imported jobs back into pending, do not replay old webhooks, and do not send messages as part of deployment verification. Configure a custom domain if the generated Vercel origin will later change; switching domains requires coordinated APP_URL, Clerk and Meta settings updates.

## Current deployment

- App: **https://manychat-clone-lilac.vercel.app**.
- Vercel project: `manychat-clone` in `seif-khaleds-projects-3ddbd0bd`; production state `READY`, framework Next.js, Node 24.x.
- Convex team/project: the explicitly verified **new** team `seif-kh0304` / `manychat-clone`.
- Production backend: `https://brainy-goldfish-703.convex.cloud`; preview backend: `https://dapper-gecko-449.eu-west-1.convex.cloud`.
- Production APP_URL is set to the stable Vercel origin in both services. Live delivery and migration import are disabled.
- Existing Clerk development keys/identity issuer are preserved. Moving to a separate Clerk production instance requires an explicit identity/domain migration; it was not silently substituted.
- Both Meta webhook callbacks were updated and read back. The Vercel OAuth callback was added in the signed-in developer dashboard, retaining the previous URI for rollback. The production app domain was added and website updated; settings API access was enabled only for that update and restored to off.

Meta’s Redirect URI Validator confirmed the production callback as valid after reload. App-domain and website read-back matched Vercel, and the Advanced settings API-access switch was verified off after saving/reloading. Existing Meta access-level restrictions remain unchanged.
