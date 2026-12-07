# Bramble

This project was created with [Better-T-Stack](https://github.com/AmanVarshney01/create-better-t-stack), a modern TypeScript stack that combines Next.js, Self, TRPC, and more.

## Features

- **TypeScript** - For type safety and improved developer experience
- **Next.js** - Full-stack React framework
- **TailwindCSS** - Utility-first CSS for rapid UI development
- **Shared UI package** - shadcn/ui primitives live in `packages/ui`
- **tRPC** - End-to-end type-safe APIs
- **Drizzle** - TypeScript-first ORM
- **PostgreSQL** - Database engine
- **Authentication** - Better-Auth
- **Turborepo** - Optimized monorepo build system

## Getting Started

First, install the dependencies:

```bash
pnpm install
```

## Database Setup

This project uses PostgreSQL with Drizzle ORM.

1. Make sure you have a PostgreSQL database set up.
2. Update your `apps/web/.env` file with your PostgreSQL connection details.

3. Apply the schema to your database:

```bash
pnpm run db:push
```

Then, run the development server:

```bash
pnpm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser to see the fullstack application.

## UI Customization

React web apps in this stack share shadcn/ui primitives through `packages/ui`.

- Change design tokens and global styles in `packages/ui/src/styles/globals.css`
- Update shared primitives in `packages/ui/src/components/*`
- Adjust shadcn aliases or style config in `packages/ui/components.json` and `apps/web/components.json`

### Add more shared components

Run this from the project root to add more primitives to the shared UI package:

```bash
npx shadcn@latest add accordion dialog popover sheet table -c packages/ui
```

Import shared components like this:

```tsx
import { Button } from "@bramble/ui/components/button";
```

### Add app-specific blocks

If you want to add app-specific blocks instead of shared primitives, run the shadcn CLI from `apps/web`.

## Environment Configuration

Each app owns its environment schema in `.env.schema`. Varlock generates `src/env.ts` during installation; run `pnpm run env:generate` after changing a schema. Commit schemas, and keep secrets in ignored env files or your deployment platform.

Import the generated `ENV` accessor in application code. Shared database and auth packages receive configuration or initialized clients from the application. See [Varlock's monorepo guide](https://varlock.dev/guides/monorepos/).

Bun's automatic env loading is disabled in `bunfig.toml`; the framework integration or server bootstrap loads Varlock. Node deployments must include Varlock and its dependencies alongside the app schema.

Run standalone Node/Bun tools that use Varlock from the owning app directory so they load that app's schema and env files. `env:generate` only generates TypeScript files; it does not initialize environment values in a subsequent command.

## Project Structure

```
bramble/
├── apps/
│   └── web/         # Fullstack application (Next.js) — the composition point
├── packages/
│   ├── ui/          # Shared shadcn/ui components and styles
│   ├── api/         # tRPC router, the Context type, the test harness
│   ├── auth/        # Authentication configuration & logic
│   ├── db/          # Database schema & queries
│   ├── cache/       # Upstash Redis: KV, rate limit, job progress
│   ├── storage/     # Cloudflare R2 behind an object storage interface
│   ├── ai/          # Text and image behind a model-role registry
│   ├── jobs/        # Inngest, typed events, step granularity
│   └── film/        # Frame baker, Camera Move rule, ffmpeg stitcher + fake
```

### The platform layer

`cache`, `storage`, `ai`, `jobs` and `film` are deliberately thin. Every vendor behind
them is expected to change at least once, and each package exists so that when
one does, the change stops at its boundary.

Each exports an **interface** alongside a factory, takes an **explicit typed
config object**, and never reads `process.env`. Each ships an in-memory
**fake** implementing the same interface, which is what makes the rest of the
codebase testable without a single vendor account.

If one of them grows product knowledge, the boundary has been violated and the
swap cost has quietly returned.

Services reach application code through the tRPC `Context`, constructed at
`apps/web/src/services.ts` — the one module that reads the generated `ENV`.
**A procedure that imports a service module directly is a defect**; see
[`packages/api/README.md`](packages/api/README.md).

## Available Scripts

- `pnpm run dev`: Start all applications in development mode
- `pnpm run build`: Build all applications
- `pnpm run dev:web`: Start only the web application
- `pnpm run check-types`: Check TypeScript types across all apps
- `pnpm run db:push`: Push schema changes to database
- `pnpm run db:generate`: Generate database client/types
- `pnpm run db:migrate`: Run database migrations
- `pnpm run db:studio`: Open database studio UI
- `pnpm run test`: Run the test suite (needs the test database, below)
- `pnpm run test:watch`: Run it in watch mode
- `pnpm run test:db:up` / `test:db:down`: Start and stop the test database

## Testing

Tests run against a **real Postgres**, not a mock, so scoping, constraints and
cascade deletes are testable for real — and through the **same Neon HTTP
driver production uses**, so a query that works in a test works in a deploy.
Reaching a plain Postgres with that driver takes a small HTTP proxy, which the
compose file provides.

```bash
pnpm run test:db:up   # Postgres + the Neon HTTP proxy, on local ports
pnpm run test         # schema is applied automatically, per run
```

Every other vendor is faked. There is exactly **one test seam**: the tRPC
caller. Tests build a context through the harness in
`@bramble/api/testing` — never by hand — and assert on what a user would
observe.

[`packages/api/src/testing/reference.test.ts`](packages/api/src/testing/reference.test.ts)
is the worked example. Copy it.

## Better Auth Schema Generation

After changing auth plugins or schema options, run `pnpm run auth:generate` from the project root. The script runs the Better Auth CLI through `varlock run` from the owning app directory, loading the auth instance from `src/services.ts`. Review the schema changes, then use your ORM's migration workflow to apply them.
