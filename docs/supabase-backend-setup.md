# Supabase Backend Setup

## Scope

Backend keeps:

- published community levels
- anonymous-authenticated analytics
- per-attempt success metrics
- completed-level progress for permanent accounts
- last-played level for permanent accounts

Local machine always keeps:

- editor drafts
- temporary draft-test levels
- user progress as primary offline copy
- UI preferences

## Dashboard setup

1. Create a Supabase project.
2. In **Authentication > Providers**, enable **Anonymous** and **Email**.
3. Configure email template to contain `{{ .Token }}` so login sends a six-digit OTP instead of only a magic link.
4. In **SQL Editor**, run [supabase/schema.sql](/c:/Users/aguerra/Documents/thesis/supabase/schema.sql).
5. Copy `Project URL` and publishable key.
6. Create `app/.env` from [app/.env.example](/c:/Users/aguerra/Documents/thesis/app/.env.example):

```bash
VITE_SUPABASE_URL=...
VITE_SUPABASE_PUBLISHABLE_KEY=...
```

Do not use a personal mailbox as the production SMTP identity. Production email OTP remains disabled until the project has a dedicated transactional email provider and sender domain.

## Local Auth verification with Mailpit

The local Supabase stack captures Auth emails in Mailpit instead of sending them to the Internet. The versioned `magic_link` template contains `{{ .Token }}` and therefore exercises the numeric OTP flow expected by the application.

With Docker running:

```bash
npx supabase start
npm run test:supabase-local
```

The integration test requests an OTP for a generated fictitious address, reads it from Mailpit, verifies two permanent-account sessions, and covers publication, public catalog reads, progress synchronization, anonymous analytics, RLS rejections, and revoked statistics. It removes its test rows and Auth users when complete.

`supabase status` prints the project-specific Mailpit URL. No personal email address or external SMTP credentials are required for this test.

## Dev and prod projects

Recommended:

- local development -> **dev Supabase project**
- GitHub Pages -> **prod Supabase project**

### Local dev

Put your **dev** values in `app/.env`.

### GitHub Pages production

Add these **repository secrets** in GitHub:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

The Pages workflow already injects them during build from:

- [.github/workflows/deploy-pages.yml](/c:/Users/aguerra/Documents/thesis/.github/workflows/deploy-pages.yml)

Do **not** use a service-role or secret key in the frontend or in GitHub Pages build secrets.

Before enabling remote email login for real users:

- configure a transactional email provider such as Resend, Postmark, SES, or Brevo;
- use a dedicated sender domain and configure SPF, DKIM, and DMARC;
- copy the versioned OTP template to the hosted Auth template;
- configure production and development redirect URLs;
- repeat OTP, publication, and cross-device synchronization against the hosted project.

## What goes remote

- `levels`
  - public published levels only
- `level_attempts`
  - attempt outcome, steps, elapsed time, operation summary
- `interaction_logs`
  - compact UI/runtime interaction events
- `user_progress`
  - completed level IDs owned by one permanent user
- `user_progress_state`
  - last-played level owned by one permanent user

## Current behavior

- community catalog reads: bundled local levels + local imported levels + remote published levels
- remote catalog reads do not require a login
- publishing requires a verified permanent email account
- play sessions send anonymous attempt analytics to Supabase
- signed-in users merge local and remote completion IDs; local write happens first
- if env vars are missing, app falls back to local-only mode
- app startup makes no Supabase request

## Roles and account types

- PostgreSQL `anon`: request without an Auth session; may only read published levels.
- Anonymous Auth user: temporary user created for best-effort analytics; uses PostgreSQL role `authenticated`, but JWT contains `is_anonymous: true`.
- Permanent Auth user: verified email identity; may publish owned levels and synchronize owned progress.

RLS checks both `auth.uid()` ownership and `is_anonymous = false` for publishing and progress. Anonymous Auth sessions cannot publish or synchronize progress.

## Offline contract

- Local data is source used when cloud is absent, slow, or failing.
- Completing a level writes local progress before starting cloud synchronization.
- Cloud and local completion IDs merge by union; one device cannot erase another device's completion.
- Cloud failures never fail gameplay or local persistence.
- Signing out removes cloud session only; local progress remains.

## Notes

- free tier database quota is limited, so event payloads are intentionally compact
- current schema assumes published level `id` values are globally unique
- remote levels are treated as `community` source in the app

## About `schema.sql`

- `schema.sql` is a **bootstrap file** for a fresh project
- it does **not** drop tables
- it only recreates policies safely with `drop policy if exists`
- keep it as reference for fresh environments

## About migrations

Supabase CLI manages migration history for deployed projects.

What is already in repo:

- bootstrap file: [supabase/schema.sql](/c:/Users/aguerra/Documents/thesis/supabase/schema.sql)
- initial migration snapshot: [supabase/migrations/20260609_initial_backend.sql](/c:/Users/aguerra/Documents/thesis/supabase/migrations/20260609_initial_backend.sql)
- offline/account migration: `supabase/migrations/20261020160611_offline_first_accounts.sql`
- level ID migration: `supabase/migrations/20261020192328_rename_level_ids.sql`
- database hardening migration: `supabase/migrations/20261020194139_harden_database_functions_and_rls.sql`

Recommended rule from now on:

1. do **not** edit past migration files after they are applied
2. keep `schema.sql` only as fresh-project bootstrap/reference
3. for every database change, add a **new** file under `supabase/migrations/`

## Local database verification

Docker is required by Supabase CLI for the local stack. With Docker running:

```bash
npx supabase start
npx supabase db reset
npx supabase test db
```

`db reset` applies the migration history to a clean database. The pgTAP suite under
`supabase/tests/database` verifies public catalog access, permanent-account ownership,
anonymous analytics, progress isolation and revoked statistics access.
