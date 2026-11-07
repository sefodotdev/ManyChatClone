# Workspace instructions

- Always reply in English, regardless of the language in prompts, code, or terminal output.
- Use Context7 for current library, framework, SDK, API, CLI, and cloud-service documentation when the task asks about those technologies. Start with `resolve-library-id` unless an exact `/org/project` ID is supplied, then use `query-docs` for each distinct concept. Prefer official, reputable sources and version-specific IDs when a version is specified.
- Context7 is not needed for library-independent business logic, general programming concepts, ordinary code review, or scripts written from scratch.
- This is a persistent Node application with isolated tester workspaces. `npm run dev` and `npm start` run both Next.js and the delivery worker. Keep app and worker environment/database paths aligned. Scope every API query and OAuth pending record to the authenticated workspace; the delivery worker alone reads across workspaces.
- Never place Meta tokens or secrets in client code. Keep local previews separate from real delivery counts. Do not automatically retry uncertain message deliveries.
- Validate relevant changes with `npm test`, `npm run typecheck`, and `npm run build`. After a build, `npm run smoke` tests the protected production API with temporary credentials and storage.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
