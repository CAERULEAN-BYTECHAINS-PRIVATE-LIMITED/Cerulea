# Cerulea Studio

Cerulea Studio is a visual builder for blockchain applications and private chains. You pick a starting template, lay out modules on a canvas, design the data model, set the network economics, connect integrations and deploy, without writing the plumbing yourself.

**Live:** [studio.cerulea.io](https://studio.cerulea.io)

## What it does

- **Three divisions.** dApps, Enterprise and Government, each at its own path (`/dapps`, `/enterprise`, `/govt`) with its own templates, modules and plans.
- **A guided build.** Foundation, Blueprint, Data schema (entities, access and roles, logic, API), Economics, Integrations, and Deploy and UI. Every step saves to the project.
- **A large catalog.** 271 modules and 119 templates to start from.
- **CeruleAI.** A built-in assistant that knows the open project.
- **Block explorer.** A public explorer at [studio.cerulea.io/explorer](https://studio.cerulea.io/explorer).
- **Accounts and billing.** Sign-in, per-division subscriptions through Stripe, a dashboard, and an admin control panel on the `control.` host.

## Repository layout

| Path | What it is |
|---|---|
| `apps/frontend` | The Next.js app that runs studio.cerulea.io: Studio, dashboard, sign-in, API routes and the explorer page |
| `apps/explorer` | Standalone block-explorer app |
| `apps/api` | Explorer API service |
| `packages/types`, `packages/ui`, `packages/utils` | Shared code |
| `docs` | Project documentation |

## Tech stack

Next.js 14 (App Router), React 18 and MUI 7, with React Flow for the canvas. Data lives in Neon Postgres through Drizzle ORM. Sign-in uses NextAuth with email and password. Billing runs on Stripe and email on Resend. The monorepo uses npm workspaces and Turborepo.

## Run it locally

Requires Node 18 or newer.

```bash
npm install
cp apps/frontend/.env.example apps/frontend/.env.local   # then fill in the values
npm run dev:frontend
```

Open [studio.localhost:3000](http://studio.localhost:3000) for Studio and [control.localhost:3000](http://control.localhost:3000) for the admin panel.

Other commands:

| Command | Does |
|---|---|
| `npm run build:frontend` | Production build of the app |
| `npm run dev:explorer` | Run the standalone explorer |
| `npm run db:push -w frontend` | Apply the Drizzle schema to the database |
| `npm run stripe:setup-billing -w frontend` | Create the Stripe products and prices |

## Configuration

Settings live in `apps/frontend/.env.local` locally and in the Vercel project for production. Never commit them.

| Setting | Needed | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | Neon Postgres connection string |
| `NEXTAUTH_SECRET`, `NEXTAUTH_URL` | Yes | Session signing and the app's base address |
| `AUTH_COOKIE_DOMAIN` | No | Share the sign-in cookie across subdomains |
| `RESEND_API_KEY` | For email | Password-setup and reset emails |
| `AUTH_EMAIL_FROM` | No | Sender address; defaults to `noreply@cbytechains.com`, the verified sending domain |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | For billing | Checkout and subscription updates |
| `STRIPE_PRICE_*` | For billing | Price IDs for each plan and add-on |
| `ANTHROPIC_API_KEY` | For CeruleAI | Primary AI provider |
| `CERULEAI_MODEL` | No | Pin a specific model; otherwise the newest fast model is used |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_LOAD_PERCENT` | No | Secondary AI provider and how much traffic it takes |
| `CRON_SECRET` | Yes in production | Protects the provisioning job |
| `ADMIN_EMAIL` | No | Extra admin email addresses, comma separated |

## Accounts

Run these from `apps/frontend`. None of them ever shows or logs a password or a setup link.

```bash
# Owner-level account; emails a single-use password-setup link (valid 72 hours)
node scripts/create-admin-account.cjs person@example.org "Full Name"

# Normal account instead of owner-level
node scripts/create-admin-account.cjs person@example.org "Full Name" --standard

# Send a fresh password-setup link to an existing account
node scripts/send-password-setup.cjs person@example.org

# Set a password yourself at a hidden prompt
node scripts/set-password.cjs person@example.org
```

## Security

- **Sign-up.** Throwaway and reserved email domains are refused. Bots are filtered with a hidden field and a form-timing check. Each network can create 3 accounts a day.
- **Sign-in.** Repeated wrong passwords lock that email and network out for 15 minutes.
- **Passwords.** 8 to 72 characters with an uppercase letter, a lowercase letter, a number and a symbol. A live checklist shows each rule and the accepted symbols.
- **Isolation.** Every project, workspace and snapshot can be read or changed only by its owner.
- **Audit log.** Every sign-up, sign-in, failure and account change is recorded with its network address.

## Deployment

`production` is the only branch. Vercel deploys it to studio.cerulea.io on every push. A Vercel cron runs the provisioning job every minute.

An earlier rebuild on Next.js 15 is kept as the tags `archive/rebuild-2026-09-main` and `archive/rebuild-2026-10-product`. It is not the live app and must not be merged into `production`.

## License

Proprietary. Copyright Caerulean Bytechains Private Limited. All rights reserved.
