# AGENTS Guide
**WizardCardGame** is a distributed multiplayer implementation of the *Wizard* trick-taking card game.

> **BIBLE**: Refer to the [SPE Technical Report](https://pallax03.github.io/WizardCardGame/04-process-dvcs/#43-conventional-commits--scope-taxonomy) for Bounded Contexts, Hexagonal boundaries, and Conventional Commits scopes.

## 1. Repository Structure
- `wizardEngine/`: Scala 3 Hexagonal core engine (`domain/`, `application/`, `presentation/`, `adapters/`), `tuProlog` AI (`src/main/resources/prolog/`), Redis adapters, and Vert.x HTTP/WebSocket verticles.
  Managed via `sbt`.
- `app/`: TypeScript/React web app, managed via `npm`.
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
- **Unified Multi-Platform Check (Root)**: `npm run check`
- **CI Workflow Lint (Root)**: `npm run lint:ci`
- **JVM Backend (`wizardEngine/`)**:
  - Format, lint & fast unit tests: `cd wizardEngine && sbt check`
  - Format, lint, unit tests & coverage: `cd wizardEngine && sbt checkCoverage`
  - Unit + integration tests: `cd wizardEngine && sbt testAll` (or `sbt "integration / test"`)
  - Auto-format & autofix: `cd wizardEngine && sbt format`
  - Stage runtime binary & dependencies: `cd wizardEngine && sbt stage`
- **Web Client (`application/`)**:
  - Lint & typecheck: `cd application && npm run check`
  - Production build: `cd application && npm run build`
