# Bramble

Personalised, clinically-reviewed illustrated stories that help a child through
a hard transition — a new sibling, a first day of school, a pet dying. One
durable profile per child; every story reuses it, and the same character
persists across every Book and Film.

A Guardian describes what their Child is facing. Bramble composes an Arc for
that Child, shows the Blueprint, and on confirmation generates the pages,
illustrations and — for a Film — Narration. The result is a Book in the Library
(web reader + PDF) or a Film, both kept forever.

Strategy, scope and vocabulary live in the docs, not here:

| Read this                                  | For                                                            |
| ------------------------------------------ | -------------------------------------------------------------- |
| [`GLOSSARY.md`](GLOSSARY.md)               | The language of the domain. Use these words; avoid the others. |
| [`docs/BUSINESS.md`](docs/BUSINESS.md)     | Why the behavioural/transition wedge, pricing, positioning.    |
| [`docs/PRD.md`](docs/PRD.md)               | Feature-level spec, sliced into tickets.                       |
| [`docs/PERSONALISATION.md`](docs/PERSONALISATION.md) | How a Story earns its personalisation.               |
| [`docs/adr/`](docs/adr/)                   | Decisions that constrain the code. Read before changing a model. |
| [`SETUP.md`](SETUP.md)                     | Accounts and keys needed before `pnpm dev` works for real.     |

## Stack

TypeScript end to end. Next.js (App Router) · tRPC · Drizzle on Neon Postgres ·
Better-Auth + Polar · Upstash Redis · Cloudflare R2 · Gemini, fal.ai and
ElevenLabs behind a model-role registry · Inngest for generation jobs · ffmpeg
for Films · Resend for email · Tailwind + shadcn/ui · Turborepo + pnpm · Vitest.

## Repository layout

```
bramble/
├── apps/
│   └── web/            Next.js app — the composition point; the only module that reads ENV
├── packages/
│   ├── api/            tRPC routers, the Context type, the test harness
│   ├── story/          Pure domain: Brief, Arc, Blueprint, Conversation, Reading Level, safety
│   ├── db/             Drizzle schema and migrations
│   ├── auth/           Better-Auth + Polar configuration
│   ├── ui/             Shared shadcn/ui primitives and global styles ("the hand")
│   ├── email/          Resend behind an interface, plus templates and a fake
│   ├── ai/             Text, image and speech behind a model-role registry
│   ├── cache/          Upstash Redis: KV, rate limit, job progress
│   ├── storage/        Cloudflare R2 behind an object storage interface
│   ├── jobs/           Inngest, typed events, step granularity
│   ├── film/           Frame baker, Camera Move rule, ffmpeg stitcher + fake
│   └── config/         Shared tsconfig / tooling
└── docs/               Business, PRD, personalisation, ADRs, agent and QA notes
```

### The platform layer

`ai`, `cache`, `storage`, `jobs`, `email` and `film` are deliberately thin.
Every vendor behind them is expected to change at least once, and each package
exists so that when one does, the change stops at its boundary.

Each exports an **interface** alongside a factory, takes an **explicit typed
config object**, and never reads `process.env`. Each ships an in-memory
**fake** implementing the same interface, which is what makes the rest of the
codebase testable without a single vendor account. If one of them grows product
knowledge, the boundary has been violated.

Services reach application code through the tRPC `Context`, constructed at
`apps/web/src/services.ts`. **A procedure that imports a service module
directly is a defect**; see [`packages/api/README.md`](packages/api/README.md).

### The product surface

Routes under `apps/web/src/app`:

- `/home` — the Home: the Composer and two doors, make a Book or make a Film
- `/children`, `/children/new`, `/children/[id]` — Profiles
- `/home`, `/home/[conversationId]` — the Conversation: Composer → Blueprint, where Book or Film is chosen (ADR 0013, amended)
- `/stories/[id]` — a Book's screen: Preview → Finalise
- `/films/[id]` — a Film's screen (ADR 0013: a Film is made blind)
- `/library`, `/library/[childId]`, `/library/[childId]/[bookId]` — the Library and the reader
- `/account`, `/settings`, `/login`, `/register`

## Getting started

```bash
pnpm install          # also runs varlock codegen for apps/web and packages/db
pnpm env:generate     # re-run after editing any .env.schema
pnpm check-types
```

For a real run you need the accounts in [`SETUP.md`](SETUP.md). Then:

```bash
pnpm db:migrate       # apply migrations (see Database below)
pnpm db:seed          # one Scenario in the catalogue
pnpm dev              # web on :3000, Inngest dev server on :8288
```

`pnpm dev:web` alone does **not** start the Inngest dev server — run
`pnpm dev:jobs` in a second terminal or a Story stays in `generating` forever.

### Environment

Each app owns its environment schema in `.env.schema`; Varlock generates
`src/env.ts` from it. Commit schemas, keep secrets in ignored env files or on
the deployment platform. Only `apps/web/src/services.ts` reads the generated
`ENV`; packages receive config or constructed clients from it.

### Database

Schema changes go through migrations, never `db:push`:

```bash
pnpm db:generate      # write a migration from the schema diff
pnpm db:migrate       # apply it
pnpm db:studio        # browse
```

After changing auth plugins or options, `pnpm auth:generate` regenerates
`packages/db/src/schema/auth.ts`; review it, then generate and migrate.

## Testing

Tests run against a **real Postgres**, not a mock, through the same Neon HTTP
driver production uses. A small HTTP proxy in the compose file makes that work
locally. Every other vendor is faked.

```bash
pnpm test:db:up       # Postgres + Neon HTTP proxy in Docker; schema applied per run
pnpm test             # or pnpm test:watch
pnpm test:db:down
```

There is exactly **one test seam**: the tRPC caller. Tests build a context
through the harness in `@bramble/api/testing` — never by hand — and assert on
what a user would observe.
[`packages/api/src/testing/reference.test.ts`](packages/api/src/testing/reference.test.ts)
is the worked example. Copy it.

## Scripts

| Script                          | Does                                                  |
| ------------------------------- | ----------------------------------------------------- |
| `pnpm dev` / `dev:web` / `dev:jobs` | All apps / web only / Inngest dev server only     |
| `pnpm build`                    | Build everything                                      |
| `pnpm check-types`              | TypeScript across the workspace                       |
| `pnpm test` / `test:watch`      | Vitest (needs `test:db:up`)                           |
| `pnpm test:db:up` / `test:db:down` | Start / stop the test database                     |
| `pnpm db:generate` / `db:migrate` / `db:studio` | Drizzle migrations and studio         |
| `pnpm db:seed`                  | Seed the Scenario catalogue                           |
| `pnpm env:generate`             | Regenerate Varlock env types                          |
| `pnpm auth:generate`            | Regenerate the Better-Auth schema                     |

## Conventions

- Use the Glossary's words in code, copy and commits. Each entry lists what to avoid.
- A Story is mutable; a Book is immutable (ADR 0002). A Revision is a new Story.
- No child photographs, ever (ADR 0005).
- The free tier is a complete short Story, never a truncated one (ADR 0004).
- Household preferences only ever add constraints (ADR 0011).
- Package-level rationale lives in each package's `README.md`.
