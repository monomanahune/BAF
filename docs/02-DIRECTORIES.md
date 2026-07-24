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

### progress
Runtime progress measurement and ETA helpers.

Current implementation:

- `progress-snapshot.ts` captures current money, hacking XP/level and
  relevant reputation observations;
- `progress-analyzer.ts` derives empirical progress rates between snapshots;
- `progress-predictor.ts` turns empirical rates into ETA predictions;
- `progress-report.ts` renders progress diagnostics;
- `hacking-target.ts` resolves the hacking-level target for WorldDaemon
  progression from explicit input, observed server requirements or BitNode
  multipliers.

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

Objective candidate source contracts remain generic, but concrete advisors
remain domain-specific.

The first concrete advisor targets BitNode progression and should live in a
progression-oriented domain package rather than in `framework/strategy`.

The strategy package also contains the shared strategic execution readiness
contracts and generic readiness evaluator.

Readiness evaluation remains separate from opportunity comparison and domain
execution.

Suggested responsibilities include:

- readiness snapshot and condition models;
- generic readiness evaluation;
- readiness diagnostics;
- conservative abstention when facts are stale, missing or unsatisfied.

Domain-specific components may later produce readiness observations, but the
generic evaluator must not depend directly on infrastructure, augmentations,
Hacknet or other domain implementations.

The strategy package also contains the shared strategic execution approval and
handoff contracts.

The Strategic Execution Gateway remains separate from readiness evaluation and
domain execution.

Suggested responsibilities include:

- explicit approval models;
- approval-to-decision traceability validation;
- immutable execution handoff creation;
- approval and handoff diagnostics;
- conservative rejection of missing, stale or mismatched approval.

The generic gateway must not contain domain execution payloads or depend on
infrastructure, augmentations, Hacknet or other domain executors.

Domain-specific execution adapters remain inside their domain packages.

Current implementation:

- `strategic-decision.ts` defines shared strategic models.
- `strategic-evaluator.ts` defines evaluator and cycle result contracts.
- `strategic-decision-engine.ts` coordinates advisory strategic cycles.
- `strategic-comparison.ts` defines comparison contracts and the
  lexicographic abstaining policy.
- `strategic-objective.ts` defines strategic goal, objective and resolution
  contracts.
- `strategic-objective-resolver.ts` implements advisory objective resolution.
- `strategic-objective-cycle.ts` coordinates one advisory objective cycle and preserves diagnostics.
- `strategic-advisory-cycle.ts` coordinates the end-to-end advisory objective, decision and readiness flow without adding decision rules.
- `strategic-execution-readiness.ts` defines readiness contracts and the
  conservative advisory readiness evaluator.
- `strategic-execution-gateway.ts` defines explicit approval, handoff contracts
  and the non-executing strategic gateway.
- `strategic-execution-result.ts` defines the shared post-execution result envelope.
- a progression-domain advisor produces BitNode progression objective
  candidates from an explicit progression snapshot.

### runtime-integration

Responsible for connecting validated framework subsystems to the live
Autopilot loop without moving their business rules into the Autopilot.

The first implementation targets advisory strategic integration only.

Expected responsibilities include:

- `strategic-runtime-model.ts`;
- `strategic-runtime-scheduler.ts`;
- `strategic-runtime-input-assembler.ts`;
- `strategic-runtime-coordinator.ts`;
- `strategic-runtime-diagnostics.ts`;
- `framework/tools/strategic-runtime-advisory.ts`;
- isolated `framework/tests/test-strategic-runtime-*.ts`.

The package may depend on shared strategy contracts and read-only observation
providers required to assemble inputs. It must not duplicate strategic rules
or depend on domain executors.

No approval, gateway, execution adapter or tactical policy mutation belongs in
the first increment.

### strategic runtime diagnostics

The runtime-integration package also owns bounded strategic diagnostic history.

Expected responsibilities include:

- `strategic-runtime-history-model.ts`;
- `strategic-runtime-history-store.ts`;
- `strategic-runtime-history-analyzer.ts`;
- `strategic-runtime-diagnostic-renderer.ts`;
- `framework/tools/strategic-runtime-history.ts`;
- isolated `framework/tests/test-strategic-runtime-history-*.ts`.

The first implementation should reuse an existing lightweight persistence
boundary if one exists. Otherwise, process-local bounded memory and an optional
explicit file-backed adapter are sufficient.

No generic telemetry framework, event bus, log aggregation platform or
database belongs in this increment.

### strategic runtime readiness

Expected responsibilities include:

- `strategic-runtime-readiness-model.ts`;
- `strategic-runtime-readiness-input-assembler.ts`;
- `strategic-runtime-readiness-coordinator.ts`;
- `strategic-runtime-readiness-diagnostics.ts`;
- `framework/tools/strategic-runtime-readiness.ts`;
- isolated `framework/tests/test-strategic-runtime-readiness-*.ts`.

The package reuses the existing StrategicExecutionReadinessEvaluator and may
use read-only context and observation providers. No approval source, gateway
invocation, executor routing or strategic mutation belongs in this increment.

### controlled strategic runtime execution

The runtime-integration package owns runtime approval coordination and the
generic handoff invocation boundary.

Expected responsibilities include:

- `strategic-runtime-approval-model.ts`
  - policy, decision, status and diagnostic models;
- `strategic-runtime-approval-policy.ts`
  - explicit conservative Infrastructure-only approval rules;
- `strategic-runtime-execution-model.ts`
  - runtime execution attempt and result records;
- `strategic-runtime-execution-coordinator.ts`
  - readiness, approval, gateway and domain-adapter orchestration;
- `strategic-runtime-execution-diagnostics.ts`
  - stable rendering and history integration;
- `framework/tools/strategic-runtime-execute-infrastructure.ts`
  - explicit dry-run-by-default diagnostic and manual tool;
- `framework/tests/test-strategic-runtime-approval-*.ts`;
- `framework/tests/test-strategic-runtime-execution-*.ts`.

The runtime-integration package may depend on generic strategy contracts and on
one explicitly supplied Infrastructure execution port.

The concrete InfrastructureStrategicExecutionAdapter remains inside
`framework/infrastructure`.

No generic domain executor registry, plugin system, queue or retry engine
belongs in v1.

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

Responsible for factual augmentation observation and, in later increments,
purchase planning and strategic opportunity evaluation.

The first implemented increment is observation only.

Suggested responsibilities include:

- augmentation repository contracts and Bitburner-backed reads;
- immutable augmentation offer and ownership observations;
- augmentation snapshot assembly;
- capability, warning and error diagnostics;
- deterministic normalization and ordering;
- an isolated diagnostic tool and tests.

Current architectural boundary:

```text
AugmentationRepository
        ↓
AugmentationObserver
        ↓
AugmentationObservationResult
        ↓
AugmentationSnapshot
```

The package must not yet contain purchase execution, installation execution,
reset execution or a strategic execution adapter.

Observation must remain distinct from purchase planning. The observer records
prices, reputation requirements, prerequisites, ownership and faction offers,
but it does not select a target set or produce a purchase sequence.

Repeatable augmentations must preserve observable multiplicity or level rather
than being silently deduplicated.

#### v1 implementation structure

The implementation should use the smallest domain-specific structure consistent
with the existing repository conventions.

Expected responsibilities:

- `augmentation-model.ts`
  - immutable observation, ownership, capability and snapshot models;
- `augmentation-repository.ts`
  - repository contract and Bitburner-backed read implementation;
- `augmentation-observer.ts`
  - orchestration, deterministic normalization and status aggregation;
- `framework/tools/augmentation-observation.ts`
  - read-only diagnostic output;
- `framework/tests/test-augmentation-observer.ts`
  - isolated observer tests with a fake repository;
- repository-focused tests when required by the existing test organization.

File names may follow established repository conventions when the current code
base already uses a different consistent naming pattern. Responsibilities must
not be merged merely to reduce the number of files.

Observation implementation is now complete.

### Augmentation Purchase Planner v1

The active increment adds domain-specific planning responsibilities while
preserving observation unchanged.

Expected responsibilities:

- `augmentation-purchase-planning.ts`
  - planning request, target, action, plan and result models;
- `augmentation-purchase-planner.ts`
  - deterministic prerequisite expansion, eligibility validation, ordering and
    budget calculation;
- `augmentation-pricing-model.ts`
  - explicit sequential price projection contract or domain helper;
- `framework/tools/augmentation-purchase-plan.ts`
  - read-only diagnostic planning tool;
- `framework/tests/test-augmentation-purchase-planner.ts`
  - isolated planner tests using immutable snapshots.

Exact file names may follow existing conventions, but observation,
planning and later strategic evaluation must remain separate responsibilities.

The planner consumes AugmentationSnapshot. It does not read Bitburner APIs
directly.

The Augmentation Purchase Planner implementation is now complete.

### Augmentation Strategic Opportunity Evaluator v1

The active increment adds the domain adapter from one explicit augmentation
target portfolio and one purchase plan to the shared strategic opportunity
model.

Expected responsibilities:

- `augmentation-target-portfolio.ts`;
- `augmentation-opportunity-evaluator.ts`;
- deterministic traceability helpers only when existing conventions require
  them;
- `framework/tools/augmentation-strategic-opportunity.ts`;
- `framework/tests/test-augmentation-opportunity-evaluator.ts`.

The evaluator remains inside `framework/augmentations` and implements the
shared StrategicOpportunityEvaluator contract. The generic strategy package
must not depend on augmentation models.

The first version supports one explicit target portfolio per evaluation. It
does not introduce portfolio discovery, a registry or multi-portfolio ranking.

No purchase executor, installation executor, reset component, strategic
execution adapter or Autopilot integration belongs in this increment.

### progress
Snapshots, metrics, ETA prediction.

### progression

Responsible for observing and interpreting long-term BitNode progression.

The package may contain:

- BitNode progression snapshots;
- progression repositories or context adapters;
- progression milestone definitions;
- objective candidate advisors;
- progression diagnostics.

The first concrete component is the
`BitNodeProgressionObjectiveAdvisor`.

It produces StrategicObjectiveCandidates but does not resolve the active
objective and does not execute progression actions.

Current implementation:

- `bitnode-progression-snapshot.ts` defines immutable progression facts.
- `progression-milestone.ts` defines declarative milestone helpers.
- `bitnode-progression-objective-advisor.ts` produces candidates from a
  snapshot and explicit milestones.
- `framework/tools/bitnode-progression-objectives.ts` prints the advisory
  cycle, candidates, resolver output and resolved context for manual
  inspection.
- `framework/tests/test-bitnode-progression-objective-advisor.ts` covers the
  advisor and advisor-to-resolver flow.
- `framework/tests/test-strategic-objective-cycle.ts` covers the generic cycle
  and the real BitNode advisor integration.
- `framework/tools/strategic-advisory-cycle.ts` prints the complete advisory flow for manual inspection.
- `framework/tests/test-strategic-advisory-cycle.ts` covers stage coordination, short-circuiting and diagnostic preservation.


### bootstrap

Responsible for starting BAF under fresh-BitNode RAM constraints and handing control to the full Autopilot.

Expected responsibilities include:

- `bootstrap-model.ts`;
- `bootstrap-observer.ts`;
- `bootstrap-stage.ts`;
- `bootstrap-stage-resolver.ts`;
- `bootstrap-planner.ts`;
- `bootstrap-runtime.ts`;
- `bootstrap-handoff-evaluator.ts`;
- `bootstrap-entry.ts`;
- `framework/tools/bootstrap-diagnostic.ts`;
- isolated `framework/tests/test-bootstrap-*.ts`.

The package remains separate from `framework/strategy`. It may reuse existing repositories, managers, engines, scheduler and execution primitives, but must not move their business rules into Bootstrap.

The first version contains no strategic evaluation, strategic execution, automatic purchases, augmentation reset, second general-purpose Autopilot or fallback from full Autopilot.

### early-game

Responsible for tactical runtime progression after Bootstrap handoff and before
normal runtime maturity.

Expected responsibilities include:

- `early-game-runtime-model.ts`
  - immutable capability observation, profile, transition and cycle models;
- `early-game-capability-observer.ts`
  - read-only runtime capability observation;
- `early-game-runtime-profile.ts`
  - explicit declarative maturity profiles;
- `early-game-runtime-profile-resolver.ts`
  - deterministic profile selection;
- `early-game-execution-policy-adapter.ts`
  - profile-to-existing ExecutionPolicy adaptation;
- `early-game-distributed-deployment.ts`
  - deterministic deployment requests using existing scheduler/execution
    boundaries;
- `early-game-runtime-coordinator.ts`
  - cycle orchestration inside the full Autopilot;
- `framework/tools/early-game-runtime.ts`
  - read-only diagnostic and simulation tool;
- `framework/tests/test-early-game-*.ts`
  - observation, profile, target, deployment and transition tests.

The package may depend on tactical decision contracts and existing managers,
engines, scheduler and execution primitives.

It must not depend on strategic execution adapters or mutate strategic policy.

No TOR/program purchase, infrastructure purchase, augmentation execution,
reset, second Autopilot or Bootstrap fallback belongs in v1.

### autopilot recovery

Autopilot recovery is not a new package hierarchy by default.

The milestone primarily modifies and reconnects existing responsibilities in:

- `framework/autopilot` or the current Autopilot entry;
- `framework/decision`;
- `framework/managers`;
- `framework/engines`;
- `framework/scheduler`;
- `framework/common` targeting utilities;
- `framework/progression`;
- `framework/augmentations`;
- runtime integration boundaries already implemented.

New domain-specific files are permitted only for missing real actions, such as:

- access-program observation, planning and execution;
- faction invitation/work observation and execution;
- augmentation purchase execution;
- augmentation reset evaluation and guarded installation;
- a unified tool index and operator guide.

Do not create a top-level generic recovery framework, coordinator registry,
workflow abstraction or new diagnostic platform.

Expected documentation responsibilities include:

- `docs/tools.md` or the repository-equivalent tool index;
- `docs/validation/` for non-canonical live scenarios and evidence report
  templates;
- exact command examples for every retained operator tool;
- classification of each tool as read-only, dry-run, mutating or destructive;
- expected prerequisites and outputs.

### functional recovery delivery

Functional recovery remains a cross-cutting milestone over existing packages.
The four delivery slices do not create four new top-level directories.

Expected primary impact by slice:

- Productive Tactical Runtime:
  - current Autopilot entry;
  - `framework/decision`;
  - targeting utilities;
  - managers, engines, scheduler and execution primitives;
  - shared batch calculations in `framework/common/batch-planning`;
  - immutable target ranking in `framework/decision/money-target-portfolio`;
  - atomic multi-target execution in `framework/engines/money-portfolio-engine`;
- Access and Root Expansion:
  - progression/access-specific observation, plan and execution boundaries;
  - existing RootEngine and infrastructure observation;
  - `framework/progression/access-recovery-evidence.ts` for one bounded,
    current-run-only Slice 2 evidence snapshot synchronized to Home;
  - `framework/progression/access-recovery-diagnostic.ts` for pure operator
    status and new-host integration analysis;
  - `framework/tools/access-expansion.ts` for the read-only consolidated
    current state and transition view;
  - `framework/tests/test-access-recovery-evidence.ts` and
    `framework/tests/test-access-recovery-diagnostic.ts`;
- Faction and Augmentation Cycle:
  - existing faction boundaries;
  - `framework/augmentations` purchase-plan execution only;
- Reset and Productive Recovery:
  - augmentation reset assessment and installation boundary;
  - Bootstrap restart configuration;
  - post-reset runtime diagnostics.

A new file is permitted only when it represents a missing real action or typed
result. Do not create slice coordinators, generic step registries or a
BitNode-specific package merely to organize Functional Recovery.

BN2 Gang mechanics remain future domain work. They do not belong in existing
tactical, progression or augmentation packages as ad hoc conditionals.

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

### infrastructure strategic execution adapter

The infrastructure package contains the first concrete strategic execution
adapter.

Suggested implementation responsibilities include:

- validating infrastructure handoffs;
- resolving a referenced immutable PurchasedServerPlan;
- invoking PurchasedServerExecutor;
- mapping PurchasedServerExecutionResult to StrategicExecutionResult;
- preserving typed domain diagnostics.

The adapter remains domain-specific and must not be moved into
`framework/strategy`.

The strategy package owns only the generic StrategicExecutionResult contract.

Current implementation:

- `purchased-server-plan-fingerprint.ts` computes a deterministic fingerprint
  from immutable PurchasedServerPlan fields used for handoff validation.
- `infrastructure-strategic-execution-adapter.ts` validates approved
  infrastructure handoffs and invokes only PurchasedServerExecutor.
- `framework/tools/infrastructure-strategic-execute.ts` runs the adapter
  manually, dry-run by default.
- `framework/tests/test-infrastructure-strategic-execution-adapter.ts` covers
  validation, status mapping and preservation of the typed domain result.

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
