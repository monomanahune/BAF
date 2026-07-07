# Instructions for Codex

## Read first

1. 00-VISION.md
2. 01-ARCHITECTURE.md
3. ROADMAP.md (future)
4. DECISIONS.md (future)

## Architecture rules

- Never bypass the architecture.
- Managers orchestrate.
- Engines execute.
- Repositories read state.
- Scheduler allocates threads.
- Autopilot coordinates everything.

## Coding rules

- Prefer composition over special cases.
- Every new feature must have:
  - model (if needed)
  - repository (if data access is needed)
  - manager
  - engine(s)
  - tests

- Avoid hard-coded BitNode logic.
- Optimisations must remain generic.

## Pull Requests

Every architectural change must explain:
- Why?
- What changed?
- Impact on existing modules.
