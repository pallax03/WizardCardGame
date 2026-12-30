# AGENTS Guide
**WizardCardGame** is a distributed multiplayer implementation of the *Wizard* trick-taking card game.

> **BIBLE**: Refer to the [Technical Report](https://pallax03.github.io/WizardCardGame/04-process-dvcs/#43-conventional-commits--scope-taxonomy) for Bounded Contexts, Hexagonal boundaries, and Conventional Commits scopes.

## 1. Repository Structure
- `wizardEngine/`: Scala 3 Hexagonal core engine (`domain/`, `application/`, `presentation/`, `adapters/`), `tuProlog` AI (`src/main/resources/prolog/`), Redis adapters, and Vert.x HTTP/WebSocket verticles, plus `integration/`, `e2e/` (Testcontainers), and `benchmarks/` subprojects.
  Managed via `sbt`.
- `app/`: Next.js / React TypeScript web app, managed via npm workspaces.
- `packages/protocol/`: `@wizard/protocol` shared Zod protocol schemas.
- `packages/bot-dialogue/`: `@wizard/bot-dialogue` (`core/`) and `@wizard/bot-dialogue-worker` (`worker/`).
- `supabase/`: PostgreSQL schema (`bot_dialogue`), SQL migrations, and seeds.
- `.github/`: GitHub Actions CI/CD workflows, composite actions, and structured Issue/PR templates.

## 2. Architecture & DDD Rules
- **Domain Isolation**: `domain/model/` and `domain/lobby/` must contain only pure domain logic (Entities, Value Objects, Aggregates, Domain Events). No I/O, HTTP, or DB libraries allowed.
- **Minimalism (YAGNI)**: Do not add unrequested dependencies, abstractions, or boilerplate.

## 3. Git & PR Workflow
- Work on short-lived branches `<type>/<issue-id>-<slug>` linked to a single Issue.
- Make atomic commits (`<type>(<scope>): <summary>`). Never use `git add .` to bundle unrelated changes.
- If you discover an unrelated defect, SUGGEST TO:
   - **Blocker**: Pause the feature branch, fix and test the bug in a dedicated `fix/<id>-<slug>` PR merged to `master`, then rebase.
   - **Non-blocker**: Open a separate Issue via `bug_report.yml` and leave the unrelated code untouched.

## 4. Verification Commands (Mandatory Before Every Commit)
- **Root**:
  - Unified multi-platform check: `npm run check` (`check:engine` + `check:node`)
  - Node/TS workspaces check: `npm run check:node`
  - Node/TS production build: `npm run build:node`
  - Auto-format across all stacks: `npm run format`
  - CI workflow lint: `npm run lint:ci`
- **JVM Backend (`wizardEngine/`)**:
  - Format, lint & fast unit tests: `cd wizardEngine && sbt check`
  - Format, lint, unit tests & coverage: `cd wizardEngine && sbt checkCoverage`
  - Containerized integration tests: `cd wizardEngine && sbt "integration / test"`
  - Containerized system E2E tests: `cd wizardEngine && sbt "e2e / test"`
  - Unit + integration + E2E tests: `cd wizardEngine && sbt testAll`
  - Benchmarks: `cd wizardEngine && sbt benchmark`
  - Auto-format & autofix: `cd wizardEngine && sbt format`
  - Stage runtime binary & dependencies: `cd wizardEngine && sbt stage`
- **Node/TS Workspaces (`app/`, `packages/*`)**:
  - Check & build: `npm run check:node && npm run build:node`
  - Dialogue worker PostgreSQL integration tests: `npm -w @wizard/bot-dialogue-worker run test:integration`
