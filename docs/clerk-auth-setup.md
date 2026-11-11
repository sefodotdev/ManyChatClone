> Backend update (9 November 2026): Clerk is retained with the same user IDs. Convex verifies JWTs from the existing Clerk issuer. A JWT template named `convex` with audience `convex` was created through the official Clerk backend SDK. Set `CLERK_JWT_ISSUER_DOMAIN` on Convex and use that template in the server's `getToken` call. Workspace membership/session state now lives in Convex. See [deployment](vercel-deployment.md) and [migration](convex-migration.md). Earlier SQLite/worker details below describe historical setup.

# Clerk authentication — 8 November 2026

The project uses Clerk personal identities, email verification codes, Google sign-in and Facebook sign-in. The independent login UI follows the supplied split gray/white reference, with InterVariable and blue actions. Apple, Telegram and password sign-in are not offered.

## Profile photos and Google sign-in — 11 November 2026

Google authentication is enabled in the existing development instance using
Clerk's shared development credentials. The custom sign-in/sign-up form offers
**Continue with Google** through the same validated callback and session-task
handling as Facebook. Email-code and Facebook authentication remain enabled.

An email verification code proves ownership of an email address; it does not
grant access to the mailbox provider's profile photo or name. Existing email-only
users can open **My Profile → Edit profile** (the pencil) and connect Google in
Clerk's profile settings. This links the provider to the current identity. They
can also upload a photo there. No photo is inferred from an email address, and
Facebook Page/Instagram channel pictures are separate from the personal profile.

The shared profile renderer prefers Clerk's actual uploaded/OAuth image, then
images from verified linked accounts, then Clerk's generated avatar. Failed
image URLs fall through that list. Display names use the personal profile name,
then a verified linked account's name, username or email. Clerk profile changes
update the account header and both avatars through the existing user resource.

Real Google/Facebook authorization still requires the user's provider consent.
The integration check verifies OAuth initiation, not completion with a real
provider account. The previously observed shared Facebook **App not active**
blocker below is not resolved by these image changes. A future Clerk production
instance needs custom Google and Facebook OAuth credentials.

## Created and configured through the CLI

The CLI created and claimed the **manychat-clone development application** in the signed-in Clerk account:

[Open the Clerk development instance](https://dashboard.clerk.com/apps/app_3Lo4xs3xtGHdDmiMdAAFthBDsC9/instances/ins_3Lo4xm3mTRgN5CoD16iAZizili7).

Development keys are saved in the ignored, owner-readable `.env.local`; `.clerk/` is also ignored. Existing environment values were preserved. No secret key, credential or application claim token belongs in documentation, screenshots or source control.

The saved remote configuration was read back after applying a partial CLI patch:

- Email required at registration, verified with an email code; email-code sign-in enabled.
- Password authentication and password requirements disabled.
- Facebook enabled for authentication initially; Google was added on 11 November 2026. Other social connections remain disabled.
- Username, phone and Web3 registration/sign-in disabled; passkey sign-in disabled. No mandatory name, MFA or organization-selection task was introduced.
- Application paths `/sign-in`, `/sign-up`, and `/` configured.

The CLI used `init --accountless`, then `auth login` to claim the application, `config schema`/`config pull` to inspect supported settings, and `config patch` with a dry run before applying. The application is linked; no key copy/paste is needed for this installation. An unused earlier unclaimed instance was replaced after its claim token appeared in a diagnostic output; this installation uses the fresh claimed instance. No claim token is reproduced here.

## Identity and existing data

`AUTH_PROVIDER=clerk` is the default. Missing keys produce an unavailable sign-in page and protected APIs; they never grant owner access or silently enable legacy login. The publishable key is public by design. `CLERK_SECRET_KEY` stays server-side. Only verified Clerk session tokens establish identity; a submitted user ID, matching name or email cannot grant workspace access.

After authentication, `/onboarding` offers:

1. **Create a workspace**: a new, isolated workspace, without any inherited channels, contacts or automations.
2. **Link existing workspace**: enter the old workspace name and password once. The original workspace name is `owner`; its previous password remains `OWNER_PASSWORD` in local configuration. Other existing workspaces use their stored salted password hash. Linking preserves their IDs, automation content and encrypted channel credentials.
3. **Choose a workspace**: switch among workspaces already linked to the signed-in identity.

Schema migration 3 adds identity/membership tables without replacing old records. A workspace currently has one personal owner; team invitations and roles remain future work. Membership is checked whenever selecting the active workspace. Claiming is transactional and rate limited; it revokes existing password sessions. Linked workspaces reject legacy password sign-in and legacy session reads. Logging out revokes the current Clerk session server-side and clears local workspace draft copies.

The email flow supports both existing and new accounts. It verifies the code before transferring an unknown email into registration, avoiding a public account-existence check. The UI includes invalid/expired-code feedback, resend cooldown, changing email, refresh recovery and pending states. Inputs wait for hydration. Logout clears development-suffixed session cookies as well as standard names, and SDK cleanup and the fallback share one navigation callback to prevent lost input after a double redirect. OAuth callbacks return to validated product routes. Any unexpected required session task fails closed with an explanation; arbitrary future MFA/profile tasks are not advertised as implemented. Account deletion, ownership recovery, invitations and audit-retention policies remain separate work; deleting an identity does not delete workspace data automatically.

`AUTH_PROVIDER=legacy` explicitly retains the old workspace/password mode for isolated regression checks and compatibility. `ALLOW_SIGNUP` controls only that mode. Clerk registration is controlled by the Clerk instance, not `ALLOW_SIGNUP`.

## Facebook and production boundaries

Facebook sign-in to the app identifies a person. **Facebook Login for Business inside Settings → Channels remains a separate authorization** for Page/Instagram messaging. Signing in does not grant messaging permissions or authorize any delivery.

The current Clerk development instance uses Clerk's shared Facebook development credentials. Production needs a Clerk production instance, a stable domain, production keys, custom Facebook OAuth credentials and its Clerk callback URL configured in the corresponding Meta app. This work did not change the existing Meta app, buy a plan, submit business assertions or authorize any real Facebook account. Existing Meta review/verification and temporary-origin limitations remain in [Meta development setup](meta-development-setup.md).

### Observed Facebook provider blocker — 8 November 2026

The owner attempted an actual Facebook sign-in and received Facebook's **App not active** screen. A read-only CLI configuration check confirmed Facebook authentication is enabled but no custom Facebook client ID/secret is configured. A fresh anonymous browser context inspected and aborted the OAuth navigation before contacting Facebook: the generated request targets shared Facebook App ID `153095393363418`, with callback origin `https://clerk.shared.lcl.dev`. It does **not** target the project's messaging Meta App ID `1864210051661859`.

This identifies the shared development connection as the path involved in this failure. The screenshot establishes Facebook rejected that path; it does not reveal whether the shared app is disabled globally or subject to another provider restriction. We cannot reactivate an app owned by Clerk. The earlier integration smoke validates URL generation and navigation only; it does not establish Facebook accepts the application or completes authentication.

The remediation is to configure Clerk with custom credentials from an eligible, active Meta app configured for the standard Facebook Login flow, and register the exact redirect URI supplied by Clerk in that app. Compatibility of the existing Page-messaging Facebook Login for Business configuration with that standard flow has not been verified. No credentials were replaced and no Meta app settings, permissions, app roles, review declarations or running services were changed during diagnosis. Email OTP remains enabled independently. Real Facebook sign-in is **provider-blocked**, not verified working.

Sources: [Clerk email OTP](https://clerk.com/docs/guides/development/custom-flows/authentication/email-sms-otp), [sign-in-or-up transfer](https://clerk.com/docs/guides/development/custom-flows/authentication/sign-in-or-up), [Facebook development/production connections](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/facebook), [CLI](https://clerk.com/docs/cli).

## Verification

Run the ordinary regression suite after building:

```bash
npm test
npm run typecheck
npm run build
npm run smoke
npm run test:ui
```

The ordinary smoke tests explicitly use legacy mode with temporary app/worker storage and credentials. The Clerk-specific integration check is opt-in:

```bash
npm run test:auth
# Optional screenshots, stored outside the repository:
AUTH_ARTIFACT_DIR=/tmp/comment-auth-review npm run test:auth
```

It refuses production Clerk keys. It starts only Next.js with a temporary database, disables Meta configuration, uses unique reserved `+clerk_test@example.com` emails and Clerk's development verification code, and deletes only those exact newly created test identities. No real emails or messages are sent. The browser allows the selected Clerk development frontend, local app and an intercepted Facebook authorization redirect; it never completes a real Facebook login.

The check covers first-time registration and returning-user OTP sign-in, rejected codes, resend cooldown, OTP-screen refresh, deep-link return, denied unlinked access, workspace creation/linking/switching, preserved owner credentials/data, origin rejection, session revocation and Facebook authorization initiation. Development-code testing does not prove real inbox delivery, production Facebook callback behavior or a real recipient message.

A compatibility wrapper converts Clerk's exact same-request rewrite into local Next continuation while preserving its authenticated request headers and cookies. This prevents recursive proxy requests when the persistent server's bind hostname differs from the public Host (including tunnels). It leaves real redirects and other rewrites intact. The Clerk integration smoke deliberately binds to `127.0.0.1` and accesses `localhost` to exercise that case.

Recorded validation: **50 tests passed**, typecheck, production build, legacy production API smoke, node-builder desktop/mobile browser smoke and development Clerk integration smoke passed. Local configuration preservation and database integrity checks also passed. The new login layout was inspected at 1440×1000 and 390×844.
