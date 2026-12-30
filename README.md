<div align="center">
  <img src="./app/public/wizard_logo.svg" alt="Wizard Card Game logo" width="96" />
  <h1>Wizard Card Game</h1>
  <p>A distributed multiplayer implementation of the <strong>Wizard</strong> trick-taking card game, built with Scala 3, Vert.x, tuProlog, Next.js, and Node.js.</p>

  <p>
    <a href="https://github.com/pallax03/WizardCardGame/actions/workflows/ci.yml"><img src="https://github.com/pallax03/WizardCardGame/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/pallax03/WizardCardGame/releases"><img src="https://img.shields.io/github/v/release/pallax03/WizardCardGame" alt="Release" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/github/license/pallax03/WizardCardGame" alt="License: GPL-3.0" /></a>
  </p>

  <p>
    <a href="https://wizardcardgame.vercel.app/">Live App</a> |
    <a href="https://pallax03.github.io/WizardCardGame/">Technical Report</a> |
    <a href="./CHANGELOG.md">Changelog</a>
  </p>
</div>

## Project Structure

- [`wizardEngine/`](./wizardEngine) (`engine` | `bot_worker`) - Scala 3 (`3.9.0`) Hexagonal engine (Vert.x HTTP/WS, `tuProlog` AI, Tapir OpenAPI/AsyncAPI)
  - `integration/`
  - `e2e/`
  - `benchmarks/`
- [`app/`](./app) - Next.js / React web app.
- [`packages/`](./packages) 
  - `@wizard/protocol` (shared Zod contracts)
  - `@wizard/bot-dialogue` (core shared with `app` and `bot-dialogue-worker`)
  - `@wizard/bot-dialogue-worker` (worker translating Pub/Sub Events from `wizardEngine`)
- [`supabase/`](./supabase) - PostgreSQL `bot_dialogue` schema, migrations, and seeds.
- [`compose.yml`](./compose.yml) & [`Caddyfile`](./Caddyfile) - Redis state/Pub-Sub broker and Caddy reverse proxy.

See the [Technical Report](https://pallax03.github.io/WizardCardGame/) for full architecture, DDD, QA, and CI/CD details.

## Quickstart

**Prerequisites:** Node.js 24 ([`.node-version`](./.node-version)), JDK 17 + sbt, Docker, and Supabase CLI.

```bash
npm install
npm run dev
```

Starts local Supabase, Redis, `wizard-engine`, `wizard-bot-worker`, `bot-dialogue-worker`, and the Next.js app.

**Local endpoints:** [Game (`:3000`)](http://localhost:3000) | [Studio (`/studio`)](http://localhost:3000/studio) | [OpenAPI (`:5001/docs`)](http://localhost:5001/docs) | [AsyncAPI (`:5001/docs/asyncapi`)](http://localhost:5001/docs/asyncapi)

<details>
<summary>Docker Compose, manual startup & configuration</summary>

**Lifecycle helpers**

```bash
npm run dev:stop   # Stop Docker Compose services and Supabase
npm run dev:clean  # Remove containers, volumes, and local Supabase backup
npm run db:reset   # Reset local Supabase database and re-run migrations/seeds
npm run db:sync    # Dump remote bot_dialogue data to prod.local.sql and reset
```

**Docker Compose** (`wizard-bot-worker` and `bot-dialogue-worker` default to `replicas: 1`)

```bash
docker compose --profile frontend up --build  # Full stack with web frontend
docker compose up --build                     # Backend cluster only
```

**Manual per-service startup**

```bash
docker compose up redis                       # 1. Redis
cd wizardEngine && sbt run                    # 2. Main engine (HTTP :5001, WS :5002)
cd wizardEngine && ROLE=bot_worker sbt run    # 3. Bot worker (separate terminal)
npm -w @wizard/bot-dialogue-worker run dev    # 4. Dialogue worker
npm -w @wizard/app run dev                    # 5. Web app
```

**Configuration:** copy [`.env.example`](./.env.example) to `.env` to override default ports (`3000`, `5001`, `5002`, `6379`), database URLs, or set `DIALOGUE_ADMIN_TOKEN` to protect `/studio` in production.

</details>

## Testing & Checks

```bash
npm run check
```

Runs JVM and Node/TS lint, typecheck, unit tests, and coverage checks.

<details>
<summary>All test suites & workspace commands</summary>

```bash
npm run check:node                                    # Prettier, lint, typecheck, Vitest coverage
npm run build:node                                    # Production builds for Node/TS workspaces
npm run format                                        # Auto-format all stacks
npm run lint:ci                                       # Lint GitHub Actions workflows (actionlint)

cd wizardEngine && sbt check                          # Format, Scalafix, compile, fast unit tests
cd wizardEngine && sbt checkCoverage                  # Same as check + Scoverage minimum gate
cd wizardEngine && sbt "integration / test"           # Containerized JVM integration tests (Docker)
cd wizardEngine && sbt "e2e / test"                   # Containerized JVM E2E tests (Docker)
cd wizardEngine && sbt testAll                        # Unit + integration + E2E (Docker)

npm -w @wizard/bot-dialogue-worker run test:integration  # Containerized Postgres tests (Docker)
```

</details>

## License & Legal Notice

> Licensed under the **GNU General Public License v3.0** ([LICENSE](./LICENSE)) and provided **"AS IS"**, without warranty of any kind.

**All source code and visual assets are original work** created solely for academic/educational and personal CV/portfolio purposes, **with zero commercial intent and zero affiliation** with or endorsement by *Wizard Cards International, Inc.*, *U.S. Games Systems, Inc.*, or *AMIGO Spiel + Freizeit GmbH*. 

> ***Wizard* is a registered trademark of its respective owners.**

If you are a rights holder with any concern, please reach out to `alexmaz03@hotmail.it` directly before issuing a formal Cease & Desist or DMCA notice so any requested rebranding or removal can be handled promptly.

<div align="center">
  <a href="./LICENSE">LICENSE</a> |
  <a href="./AGENTS.md">AGENTS.md</a> |
  <a href="./AI-DECLARATION.md">AI-DECLARATION.md</a> |
  <a href="./CHANGELOG.md">CHANGELOG.md</a>
</div>
