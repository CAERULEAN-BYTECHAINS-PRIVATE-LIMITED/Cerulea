# Contributing to Cerulea Studio

Thanks for working on Cerulea Studio. This guide covers how changes get from your machine to studio.cerulea.io. For what the project is and how to set it up, start with the [README](README.md).

## How changes ship

- **One branch.** `production` is the only branch. There is no `main` or `develop`.
- **Every push deploys.** Vercel builds `production` and puts it live on studio.cerulea.io within a few minutes. Treat every push as a release.
- **Keep it linear.** Pull before you push. If a push is rejected, fetch and rebase. Never force-push.
- **Short-lived branches only.** If you truly need a branch for a risky change, merge it into `production` and delete it the same day. Don't leave branches behind.
- **Leave the archive alone.** The `archive/rebuild-*` tags hold an earlier Next.js 15 rebuild with no database layer. Never merge them into `production`.

## Environment

- Windows 11 and VS Code are the primary setup. Node 18 or newer.
- The repo uses **npm** workspaces with Turborepo. Install with `npm ci` from the repo root, not pnpm or yarn.
- Settings go in `apps/frontend/.env.local`, copied from `apps/frontend/.env.example`. The README lists every setting.

## Before you push

Run these from the repo root:

```bash
node node_modules/typescript/bin/tsc --noEmit -p apps/frontend/tsconfig.json
npm run build:frontend
```

The type-check must report no errors and the build must succeed. Use the root TypeScript binary as shown, because `npx tsc` can resolve the wrong copy inside the workspace.

There is no automated test suite or linter set up yet. So after the type-check and build, open the screens you changed in the browser and try them, including on a phone-sized window.

## Commit messages

Use the conventional style already in the history:

```
type(area): what changed, in plain words
```

- **Types:** `feat`, `fix`, `security`, `docs`, `chore`, `build`.
- **The body:** explain why, not just what, when the change isn't obvious.
- **No tool attribution.** Don't add co-author, "generated with" or similar lines naming a tool or service. Commits are authored by the person who pushes them.

## Database changes

The schema is in `apps/frontend/src/db/schema.ts` (Drizzle ORM on Neon Postgres).

- Change the schema file, then run `npm run db:generate -w frontend` and commit the generated migration.
- Make changes additive where you can: add columns or tables rather than renaming or dropping them. Production data lives in this database.
- Never point a local experiment at production data you aren't prepared to lose.

## Secrets and data

- Never commit `.env` files, API keys, passwords, database URLs or customer data.
- Don't print secrets, password-setup links or reset tokens in logs or scripts.
- Local backups and exports go in `apps/frontend/.data/`, which git ignores.
- Account scripts never set a password for someone else. People set their own through the emailed setup link.

## Security expectations

- Every API route that reads or changes a project, workspace, snapshot or any other user data must check that the signed-in user owns it.
- New limits on sign-up, sign-in or abuse go in `apps/frontend/src/lib/abuseGuard.ts` and count from the audit log. The in-memory limiter doesn't hold across server instances.
- Password rules live only in `apps/frontend/src/lib/passwordPolicy.ts`. Every screen and endpoint uses that file.
- Record security-relevant actions with `logAudit`, including the client's network address.

## Coding conventions

### TypeScript and React

- Avoid `any` unless unavoidable.
- No placeholders. Code must be complete and fully thought out.
- Prefer shared components and utilities over duplicating patterns across pages and steps.
- Keep page components focused on composition. Move heavy logic into modules.

### MUI

- Use theme tokens instead of hard-coded colours where possible.
- Centralise shared UI patterns, especially the Studio Back and Next controls.
- Long text must never push controls off screen. Truncate and show the full value on hover.

### Project surfaces

Respect the boundaries between these surfaces:

- The public site
- Sign-in and sign-up
- The dashboard
- Documentation pages
- Studio on `studio.cerulea.io`
- The admin panel on the `control.` host
- The public explorer at `/explorer`

## AI-assisted development

AI tools may:

- Read the repo.
- Propose diffs.
- Implement complete features.

AI tools may not:

- Insert placeholders such as TODOs, "implement later" or fake data unless explicitly asked.
- Change the architecture without recording the decision in `DECISIONS.md`.
- Delete files without proving it is safe. The type-check and build must still pass.
- Add attribution to commits, code, comments or documents. Nothing in this repo should name an AI tool or vendor.
