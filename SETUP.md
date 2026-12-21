# Manual setup

Accounts and keys needed before `pnpm dev` works for real (not faked in tests).
Order matters — later steps depend on earlier ones.

## 0. Prereqs

- Node 22+, pnpm 10.33+, Docker (for local test Postgres)
- `pnpm install` at repo root

## 1. Database — Neon Postgres

1. [neon.tech](https://neon.tech) → new project
2. Copy the pooled connection string
3. `apps/web/.env` → `DATABASE_URL=`
4. `pnpm db:push`
5. `pnpm db:seed` — puts one Scenario ("a new baby is coming") in the
   catalogue, with both its Skeletons live.

    Without it the catalogue is empty, `/stories/new` silently falls back to
    fixtures, and picking one 404s in `story.start`. The seeded beat text is a
    placeholder carrying no clinical sign-off — `reviewed_by` records that.
    Re-running is safe: it never touches a Skeleton version that is already
    live, because a Story pins the version it was generated from.

## 2. Auth — Better-Auth + Polar

1. `apps/web/.env`:
    - `BETTER_AUTH_SECRET` — 32+ char random string: `openssl rand -base64 32`
    - `BETTER_AUTH_URL` — `http://localhost:3000` locally
2. [polar.sh](https://polar.sh) → org → create sandbox or live account
    - `POLAR_ACCESS_TOKEN` — org settings → access tokens
    - `POLAR_SUCCESS_URL` — e.g. `http://localhost:3000/success`
    - `POLAR_WEBHOOK_SECRET` — Polar → Settings → Webhooks: add an endpoint at
      `$BETTER_AUTH_URL/api/payments/webhook` for `order.paid` and
      `order.refunded`, and copy its secret
    - `POLAR_PRODUCT_PACK_100`, `POLAR_PRODUCT_PACK_300`,
      `POLAR_PRODUCT_PLAN_150`, `POLAR_PRODUCT_PLAN_320` — the product ids of
      the two Credit packs and two monthly plans (placeholders until launch)
3. Create the four products in Polar (100 Credits $15, 300 Credits $39, and
   monthly plans of $15 and $29) and put their ids in the four
   `POLAR_PRODUCT_*` variables. The Credits each grants live in
   `packages/api/src/credits/prices.ts`, not at Polar.

## 3. Cache — Upstash Redis

1. [console.upstash.com](https://console.upstash.com) → create Redis database (regional, not global — lower latency to Vercel region)
2. Database → REST API tab:
    - `UPSTASH_REDIS_REST_URL`
    - `UPSTASH_REDIS_REST_TOKEN`
3. Free tier: 500k commands/month. Re-check before relying on it — [pricing page](https://upstash.com/pricing/redis).

## 4. Storage — Cloudflare R2

1. Cloudflare dashboard → R2 → create **two** buckets: one public, one private
2. R2 → Manage API tokens → create token (Object Read & Write, scoped to both buckets)
    - `R2_ACCOUNT_ID`
    - `R2_ACCESS_KEY_ID`
    - `R2_SECRET_ACCESS_KEY`
3. `R2_PUBLIC_BUCKET` / `R2_PRIVATE_BUCKET` — the bucket names you created
4. Public bucket → Settings → connect a custom domain or enable the `r2.dev` dev URL
    - `R2_PUBLIC_BASE_URL` — that hostname, `https://`, no trailing slash
5. Zero egress fees — this is why R2 over S3.

## 5. AI — Google Gemini + fal.ai + ElevenLabs

1. [aistudio.google.com](https://aistudio.google.com) → get API key
    - `GOOGLE_GENERATIVE_AI_API_KEY`
2. [fal.ai](https://fal.ai) → dashboard → keys
    - `FAL_KEY`
3. [elevenlabs.io](https://elevenlabs.io) → profile → API keys (narrates Films; needs a plan with text-to-speech credits)
    - `ELEVENLABS_API_KEY`
4. Optional overrides (`AI_MODEL_TEXT_QUALITY` etc.) — leave blank unless swapping a model role; see `packages/ai/README.md`.

## 6. Jobs — Inngest

1. [app.inngest.com](https://app.inngest.com) → create app
    - `INNGEST_EVENT_KEY` — Manage → Event Keys
    - `INNGEST_SIGNING_KEY` — Manage → Signing Key
2. `JOB_CONCURRENCY_LIMIT` in `packages/ai/src/limits.ts` — default `4` (not an env var). Check your plan's concurrent-step allowance (Hobby ~5, Pro ~100 as of Nov 2026 — verify on their pricing page) and the fal rate limit; set below both. `AI_CONCURRENCY` in the same file caps text and image calls per run.
3. Local dev: `pnpm dev` starts the Inngest dev server alongside the web app
   (it is `@bramble/jobs`'s own `dev` task), pointed at
   `http://localhost:3000/api/inngest`. Its UI is on `http://localhost:8288`.
   Without it, a Story stays in `generating` forever.

    Running only the web app (`pnpm dev:web`) does **not** start it — run
    `pnpm dev:jobs` in a second terminal.

4. Signature verification is skipped locally only (`NODE_ENV=development`). Never in prod — missing signing key fails boot.

## 7. Observability (optional — blank disables each)

- **Sentry**: [sentry.io](https://sentry.io) → new Next.js project → DSN → `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` (same value)
- **PostHog**: [posthog.com](https://posthog.com) → project → `BRAMBLE_PUBLIC_POSTHOG_PROJECT_TOKEN`. `BRAMBLE_PUBLIC_POSTHOG_HOST` defaults to US cloud. On Vercel the PostHog integration (prefix `BRAMBLE_`) sets both.

## 8. Test database (for `pnpm test`)

No cloud accounts — runs local Postgres + Neon HTTP proxy in Docker:

```bash
pnpm test:db:up    # starts containers, applies schema
pnpm test          # fakes every vendor except Postgres
pnpm test:db:down  # stop + remove
```

`.env.test` already points at the compose file's ports — nothing to edit.

## Verify

```bash
pnpm env:generate   # regen types after any schema edit
pnpm check-types    # must pass
pnpm test           # needs step 8
pnpm dev:web        # needs steps 1–6 filled; 7 optional
```

Then hit `http://localhost:3000/api/health` — should report `database`, `cache`, `storage` all `true`.

## Reference

Full var list + inline docs: `apps/web/.env.schema`. Package-level rationale: `packages/{cache,storage,ai,jobs}/README.md`.
