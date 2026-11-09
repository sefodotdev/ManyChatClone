# Workspace instructions

- Always reply in English, regardless of the language in prompts, code, or terminal output.
- Use Context7 for current library, framework, SDK, API, CLI, and cloud-service documentation when the task asks about those technologies. Start with `resolve-library-id` unless an exact `/org/project` ID is supplied, then use `query-docs` for each distinct concept. Prefer official, reputable sources and version-specific IDs when a version is specified.
- Context7 is not needed for library-independent business logic, general programming concepts, ordinary code review, or scripts written from scratch.
- Next.js is the UI/API boundary on Vercel. Convex owns all runtime records, authorization, business transactions, and scheduled delivery. `npm run dev` and `npm start` run Next.js only; do not reintroduce a polling worker or runtime SQLite. SQLite is used only by offline backup/migration tools and their tests. Scope every operation and OAuth pending record to authenticated membership; only internal delivery/maintenance/migration functions read across workspaces.
- The user required a NEW Convex account. The official login was completed and the user explicitly verified team `seif-kh0304`. Project `manychat-clone` belongs to that team. Do not reuse other teams/deploy keys. Use `node scripts/convex-cli.mjs ... --env-file <dedicated-target>` so CLI-generated configuration cannot alter `.env.local`. Keep production and preview deployments separate. Live delivery requires both `DELIVERY_MODE=live` and `APP_ENVIRONMENT=production` on Convex; leave it disabled unless explicitly enabling verified live operations.
- Never place Meta tokens or secrets in client code. Keep local previews separate from real delivery counts. Do not automatically retry uncertain message deliveries.
- Validate relevant changes with `npm test`, `npm run typecheck`, and `npm run build`. After a build, `npm run smoke` tests the protected production API with temporary credentials and storage.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
