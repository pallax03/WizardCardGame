---
version: "0.1.2"
level: pair
processes:
  ideation: none
  requirements-analysis: hint
  architecture-design: hint
  implementation: pair
  testing: pair
  ci-cd-configuration: assist
  documentation-writing: assist
components:
  wizardEngine/src/main/scala/*: pair
  wizardEngine/src/test/*: pair
  wizardEngine/benchmarks/*: copilot
  wizardEngine/integration/*: copilot
  wizardEngine/e2e/*: copilot
  packages/*: pair
  supabase/*: pair
  app/*: copilot
  .github/workflows/*: assist
---

## Notes

- **Research & DDD Brainstorming (`hint`)**: The author proposes ideas while AI explores libraries, best practices, and DDD trade-offs (Bounded Contexts, Aggregates, Ubiquitous Language); every architectural choice is reviewed by the author for code smells and anti-patterns before making the final decision.
- **Code & Tests (`pair` / `copilot`)**: AI generates initial code drafts and test boilerplate. All generated output is manually refactored, debugged, and cleaned up to enforce strict DDD and Hexagonal boundaries.
- **Tooling & Docs (`assist`)**: Used for GitHub Actions syntax, build scripts (`sbt`/`npm`), and documentation grammar checks.
