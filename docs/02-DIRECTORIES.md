# 02 - Directory Structure

## Purpose
Organize the framework by responsibility.

### common
Shared framework utilities that are still runtime-active but not strategic by
themselves, such as network discovery, targeting scores, batch math and batch
timing helpers.

### context
Read-only game context.

### core
Framework primitives shared by multiple subsystems, such as repositories,
execution requests and execution engines.

### decision
Tactical reasoning for the current runtime cycle:

- RunState
- Bottleneck
- ExecutionPolicy

This package should not own long-term investment planning.

### strategy
Strategic decision models and contracts.

This package defines future-facing abstractions for long-term decisions such
as infrastructure investment, augmentations, programs, Hacknet, factions or
BitNode completion.

It contains shared models, helpers, evaluator interfaces and generic strategic
comparison utilities.

Domain-specific evaluator implementations remain inside their domain package.

The package also contains generic strategic comparison policies.

Comparison policies operate only on shared strategic models. They must not
depend directly on infrastructure, augmentations, Hacknet or other domain
implementations.

Suggested internal responsibilities include:

- strategic decision cycle coordination;
- strategic comparison contracts;
- generic comparison policies;
- strategic comparison diagnostics.

The strategy package also contains generic objective-resolution contracts.

Objective resolution remains separate from opportunity evaluation and
comparison.

Suggested responsibilities include:

- strategic goal models;
- strategic objective candidate models;
- strategic objective resolution;
- generic objective-resolution policies;
- objective-resolution diagnostics.

Domain-specific objective advisors remain inside their domain packages.

Current implementation:

- `strategic-decision.ts` defines shared strategic models.
- `strategic-evaluator.ts` defines evaluator and cycle result contracts.
- `strategic-decision-engine.ts` coordinates advisory strategic cycles.
- `strategic-comparison.ts` defines comparison contracts and the
  lexicographic abstaining policy.
- `strategic-objective.ts` defines strategic goal, objective and resolution
  contracts.
- `strategic-objective-resolver.ts` implements advisory objective resolution.

### managers
Orchestrate engines. Never execute scripts directly.

### engines
Concrete implementations (batch, XP, share, prepare).

### scheduler
Transforms budgets into thread allocations.

### repositories
Repositories read game state only.

There is no global `framework/repositories` directory at the moment.
Repository base abstractions live in `framework/core`, and concrete
repositories live inside their domain directory.

Example:
- `framework/core/repository.ts`
- `framework/augmentations/augmentation-repository.ts`

### augmentations
Augmentation models, planners, analyzers and repositories.

### progress
Snapshots, metrics, ETA prediction.

### state
Run lifecycle state and state machine.

### infrastructure/

Responsible for infrastructure management.

This package contains components related to:

- infrastructure analysis
- home upgrades
- purchased servers
- infrastructure planning
- manual infrastructure execution

The infrastructure package separates analysis, planning and execution.
Execution components are manual-only unless explicitly integrated later.

The package may also expose an infrastructure opportunity evaluator.

This evaluator adapts infrastructure recommendations and purchased server
plans to the shared strategic opportunity model.

### types
Shared framework type aliases for game concepts.

### tools
Framework-specific manual tools.

### tests
One isolated entry point per subsystem.

## Non-framework directories

### src/tools
Manual or diagnostic scripts that are not part of the current runtime loop.

### src/legacy
Preserved legacy or experimental scripts. These are not deleted, but they are
not assumed to be launched by the current autopilot.

### src/lib
Legacy support modules that still exist while older scripts are being retired.
