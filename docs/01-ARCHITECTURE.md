# Architecture

```
                Autopilot
                    │
                    ▼
        Infrastructure / Runtime
                    │
                    ▼
            Run State Machine
                    │
                    ▼
         Bottleneck Analyzer
                    │
                    ▼
           Execution Policy
                    │
      ┌─────────────┼─────────────┐
      ▼             ▼             ▼
 MoneyManager   XPManager   ShareManager
      │             │             │
      ├────── FactionManager ─────┤
      │             │             │
      └─────────────┼─────────────┘
                    ▼
            Execution Engine
                    ▼
            Thread Scheduler
                    ▼
               Bitburner NS
```

## Responsibilities

### Autopilot
Coordinates one control loop.

It delegates infrastructure, target selection, RAM allocation, script cleanup
and execution to managers.

## Infrastructure Manager

The Infrastructure Manager is responsible for maintaining and expanding the framework's execution capacity.

Its responsibilities are divided into two independent concerns:

- **Connectivity**
  - Discover new servers.
  - Obtain root access whenever possible.
  - Keep the available network up to date.

- **Compute Capacity**
  - Analyse the current infrastructure.
  - Evaluate possible infrastructure upgrades.
  - Recommend the most efficient investment.
  - Report infrastructure metrics to the decision layer.

The Infrastructure Manager orchestrates specialised components and does not perform purchases directly.

Typical architecture:
```
InfrastructureManager
├── RootEngine
├── InfrastructureUpgradeAnalyzer
├── PurchasedServerPlanner
├── PurchasedServerExecutor
└── InfrastructureOpportunityEvaluator
```

Current implementation:

- `RootEngine` performs rooting and network expansion.
- `InfrastructureUpgradeAnalyzer` analyses the current infrastructure and produces advisory upgrade recommendations.
- `PurchasedServerPlanner` computes complete investment plans within a given budget.
- `PurchasedServerExecutor` applies a previously generated plan without recalculating or optimising it.

The executor is responsible for:

- validating a plan immediately before execution;
- applying purchase and replacement actions;
- enforcing financial safety constraints;
- producing a detailed execution report.

Planning and execution are intentionally separated:

- the analyzer evaluates upgrade opportunities;
- the planner computes an investment strategy;
- the executor applies the selected strategy.

The executor does not make strategic decisions and must never generate or modify a plan.

The Infrastructure Opportunity Evaluator does not purchase servers and does
not alter infrastructure plans.

It translates infrastructure analysis and plans into the shared strategic
opportunity model.

### Runtime Manager
Builds role-specific RAM budgets and stops managed runtime scripts.

### Run State
Describes where the run currently is
(Early, Daedalus Rush, BitNode Rush...).

### Bottleneck Analyzer
Determines what currently limits progression.

### Execution Policy
Transforms the bottleneck into RAM allocation and execution priorities.

### Tactical Decision Layer
The `framework/decision` package contains short-lived decisions for the
current control loop: run state, bottleneck analysis and execution policy.

These decisions are recomputed frequently and should not perform long-term
investment planning.

### Strategic Layer
The `framework/strategy` package defines the model and interfaces for future
long-term decisions.

Strategic decisions represent investments or progression choices such as
infrastructure purchases, augmentations, Hacknet growth or BitNode completion.

The current implementation defines shared contracts, model helpers and
domain-specific opportunity evaluators.

Evaluators translate domain analysis into comparable strategic opportunities.

For example, the infrastructure evaluator may convert a purchased server plan
into an opportunity containing:

- investment cost
- expected RAM gain
- expected strategic value
- affordability
- financial reserve requirements
- a human-readable explanation

The first StrategicDecisionEngine is advisory only.

It coordinates one strategic evaluation cycle by:

- invoking registered strategic opportunity evaluators;
- collecting their results;
- identifying executable opportunities;
- producing a selected StrategicDecision when selection is unambiguous;
- returning an explicit diagnostic result when no decision can be selected.

The engine does not execute strategic actions.

It is exposed only through isolated tools and tests in its first version.
The autopilot does not call the strategic layer.

### BitNode Progression Objective Advisor

The BitNode Progression Objective Advisor is the first domain-specific source
of StrategicObjectiveCandidates.

It observes factual progression state for the current BitNode and translates
that state into explicit objective candidates.

Typical flow:

```text
BitNodeProgressionSnapshot
        ↓
BitNodeProgressionObjectiveAdvisor
        ↓
StrategicObjectiveCandidates
        ↓
StrategicObjectiveResolver
```

The advisor may produce candidates such as:

- increase hacking level;
- obtain a required faction invitation;
- increase faction reputation;
- acquire progression augmentations;
- prepare an augmentation reset;
- reach WorldDaemon;
- destroy WorldDaemon.

The advisor does not select the active objective.

It reports candidate status, necessity, prerequisites, blocking conditions,
evidence and explanations.

The first version is deliberately limited to generic progression milestones
that can be observed reliably.

It does not attempt to encode a complete strategy for every BitNode.

Current implementation:

- `BitNodeProgressionSnapshot` stores immutable observations only.
- `ProgressionMilestone` definitions declare supported goals,
  prerequisites, necessity and evaluation rules.
- `BitNodeProgressionObjectiveAdvisor` turns those milestones into
  StrategicObjectiveCandidates.
- The default milestone set covers the generic WorldDaemon path.
- Faction, reputation, augmentation and reset milestones are supported when
  explicit milestone configuration provides the target facts.

It is exposed only through isolated tests and diagnostic tools and is not
called by the autopilot.

### Strategic Objective Resolver

The Strategic Objective Resolver determines the current milestone that should
guide strategic evaluation.

It distinguishes:

- the long-term StrategicGoal;
- the current StrategicObjective.

Typical flow:

```text
StrategicGoal
        ↓
StrategicObjectiveCandidates
        ↓
StrategicObjectiveResolver
        ↓
StrategicObjectiveResolution
        ↓
Active StrategicObjective
```

The resolver operates before strategic opportunity comparison.

It does not produce investment opportunities and does not compare domain
plans.

The first version is advisory and exposed only through isolated tests and
diagnostic tools.

It is not called by the autopilot.

### Strategic Objective Cycle

The Strategic Objective Cycle coordinates one complete advisory objective
resolution pass.

Typical flow:

```text
StrategicGoal
        ↓
BitNodeProgressionSnapshot
        ↓
BitNodeProgressionObjectiveAdvisor
        ↓
StrategicObjectiveCandidates
        ↓
StrategicObjectiveResolver
        ↓
StrategicObjectiveResolution
        ↓
Resolved StrategicEvaluationContext
```

The cycle does not add progression heuristics.

It delegates candidate production to domain-specific advisors and objective
selection to the StrategicObjectiveResolver.

It preserves all intermediate results for diagnostics:

- input goal;
- input snapshot;
- generated candidates;
- advisor diagnostics;
- objective resolution;
- resolved strategic context, when available;
- warnings and errors.

The first implementation supports one explicitly configured candidate source.

It is advisory, deterministic and exposed only through tests and diagnostic
tools.

It is not called by the autopilot and does not execute strategic actions.

### Strategic Decision Engine

The Strategic Decision Engine transforms domain opportunities into an advisory
strategic decision.

Typical flow:

```text
StrategicGoal
        ↓
StrategicObjectiveCycle
        ↓
Resolved StrategicEvaluationContext
        ↓
Registered StrategicOpportunityEvaluators
        ↓
StrategicEvaluationResults
        ↓
StrategicDecisionEngine
        ↓
StrategicComparisonPolicy
        ↓
StrategicDecisionCycleResult
```

The engine depends only on shared strategy contracts.

It must not contain infrastructure, augmentation, Hacknet or other
domain-specific heuristics.

The Strategic Decision Engine delegates multi-opportunity comparison to a
StrategicComparisonPolicy.

The engine applies the following flow:

- no executable opportunity produces no decision;
- exactly one executable opportunity produces one advisory decision;
- multiple executable opportunities are submitted to the comparison policy;
- a unique policy result produces one advisory decision;
- an unresolved comparison produces an ambiguous result.

The comparison policy is deterministic, explainable and allowed to abstain.

It uses ordered comparison criteria rather than a weighted global score.
Unsupported or incompatible metrics are skipped instead of being converted
into synthetic values.

This preserves the existing rule that domain evaluators produce opportunities while a central component selects, but does not execute, them.


### Strategic Advisory Cycle

The Strategic Advisory Cycle coordinates one complete advisory strategic pass.

Typical flow:

```text
StrategicGoal
        ↓
Immutable progression snapshot
        ↓
StrategicObjectiveCycle
        ↓
Resolved StrategicEvaluationContext
        ↓
StrategicDecisionEngine
        ↓
StrategicDecisionCycleResult
        ↓
Fresh StrategicExecutionReadinessSnapshot
        ↓
StrategicExecutionReadinessEvaluator
        ↓
StrategicAdvisoryCycleResult
```

The cycle is an orchestration and diagnostic boundary only.

It delegates:

- objective candidate production and resolution to the StrategicObjectiveCycle;
- opportunity evaluation and selection to the StrategicDecisionEngine;
- execution timing assessment to the StrategicExecutionReadinessEvaluator.

It preserves every nested result without replacing or flattening its status.

The cycle stops deterministically when a previous stage cannot produce the
input required by the next stage. It reports the stopping stage explicitly.

The first version:

- receives all snapshots and contexts explicitly;
- supports one configured objective candidate source through the existing
  StrategicObjectiveCycle;
- invokes readiness only when the decision cycle selected one decision and a
  readiness snapshot is supplied;
- performs no repository reads, planning, comparison or execution itself;
- is exposed only through isolated tests and one end-to-end diagnostic tool;
- is not called by the autopilot.

### Strategic Execution Gateway

The Strategic Execution Gateway defines the explicit boundary between advisory
strategy and future domain execution.

Typical flow:

```text
StrategicAdvisoryCycleResult
        ↓
Ready StrategicExecutionReadinessResult
        ↓
Explicit StrategicExecutionApproval
        ↓
StrategicExecutionGateway
        ↓
StrategicExecutionHandoffResult
        ↓
Approved StrategicExecutionHandoff
        ↓
Future domain-specific execution adapter
```

The gateway does not execute a strategic decision.

It validates that:

- the advisory cycle completed with one selected decision;
- the readiness result is exactly `ready`;
- the approval refers to the same advisory cycle, decision and opportunity;
- the approval is explicit and has not expired;
- decision, opportunity, goal and objective traceability remains complete;
- the requested execution domain matches the selected opportunity domain.

When validation succeeds, the gateway produces one immutable
StrategicExecutionHandoff.

The handoff identifies the approved decision and its source opportunity. It
does not contain an untyped execution payload and it does not recreate or
modify a domain plan.

A future domain-specific execution adapter remains responsible for resolving
the referenced domain plan and invoking the appropriate executor.

The first version:

- accepts explicit manual approval only;
- supports approval, rejection and absence of approval as distinct facts;
- returns `approved`, `not-approved`, `not-ready`, `stale`, `invalid` or
  `handoff-failed`;
- performs no repository reads, planning, executor selection or execution;
- is exposed only through isolated tests and a diagnostic tool;
- is not called by the autopilot.

### Infrastructure Strategic Execution Adapter

The Infrastructure Strategic Execution Adapter is the first concrete bridge
between an approved strategic handoff and an existing domain executor.

Typical flow:

```text
Approved StrategicExecutionHandoff
        ↓
InfrastructureStrategicExecutionAdapter
        ↓
Referenced PurchasedServerPlan
        ↓
PurchasedServerExecutor
        ↓
PurchasedServerExecutionResult
        ↓
StrategicExecutionResult
```

The adapter belongs to `framework/infrastructure`, not to the generic strategy
package.

It is responsible for:

- verifying that the handoff targets the infrastructure domain;
- resolving the exact purchased-server plan referenced by the selected
  opportunity;
- validating plan identity and traceability;
- invoking the existing PurchasedServerExecutor with explicit execution
  options;
- translating PurchasedServerExecutionResult into the shared
  StrategicExecutionResult model;
- preserving all domain execution diagnostics.

The adapter must not:

- call the InfrastructureOpportunityEvaluator;
- call the PurchasedServerPlanner;
- recalculate or optimise a plan;
- replace the selected decision or opportunity;
- alter readiness or approval;
- select another executor;
- know about non-infrastructure domains.

The first version is manual and isolated from the autopilot. It may be exposed
through a dedicated tool requiring an approved handoff and explicit execution
options.

### Strategic Execution Result

StrategicExecutionResult is the shared post-execution envelope returned by
future domain-specific strategic execution adapters.

It preserves generic traceability and summary status while retaining the
original typed domain execution result.

It does not replace domain execution models and must not flatten their detailed
diagnostics.

### Strategic Execution Readiness

Strategic Execution Readiness determines whether one selected advisory
StrategicDecision is currently safe and appropriate to hand to a future
strategic execution approval or execution component.

Typical flow:

```text
StrategicDecisionCycleResult
        ↓
Selected StrategicDecision
        ↓
Fresh StrategicExecutionReadinessSnapshot
        ↓
StrategicExecutionReadinessEvaluator
        ↓
StrategicExecutionReadinessResult
        ↓
Future approval or domain executor
```

Readiness is evaluated after strategic opportunity selection.

It does not compare opportunities and it does not reconsider which decision
should win.

The evaluator operates only on explicit shared facts and readiness conditions.
It may determine that a selected decision is:

- `ready`;
- `waiting`;
- `blocked`;
- `stale`;
- `invalid`.

The first implementation is advisory and conservative.

It validates:

- that the input cycle selected exactly one decision;
- that decision-to-opportunity traceability is complete;
- that the current strategic goal and objective still match the decision;
- that the decision has not exceeded the configured maximum age;
- that its cost still fits within the current spendable budget;
- that all explicitly supplied readiness conditions are satisfied.

A waiting, blocked, unknown or stale condition prevents readiness.
Unknown domain facts must never be interpreted as satisfied.

The evaluator does not query repositories, recalculate plans, invoke domain
planners or perform pre-execution mutations.

It does not replace the final validation performed by a domain executor
immediately before execution.

The first version is exposed only through isolated tests and a diagnostic tool.
It is not called by the autopilot and does not authorize automatic execution.

### Strategic Comparison Policy

The Strategic Comparison Policy compares executable strategic opportunities.

It does not produce opportunities and does not execute decisions.

Typical flow:

```text
Executable StrategicOpportunities
        ↓
StrategicComparisonPolicy
        ↓
StrategicComparisonResult
```

The first policy uses lexicographic criteria:
1. strategic class;
2. alignment with the active strategic objective;
3. comparable ETA reduction;
4. compatible return-efficiency metrics.

A criterion is applied only when the required data is present and semantically
compatible.

The policy returns an ambiguous result when no unique winner can be justified.

It must not contain hidden domain-specific priorities.

### Augmentation Observation

Augmentation Observation is the first increment of the augmentation strategic
domain.

It establishes a deterministic factual view of the augmentations currently
visible to the framework without selecting, ranking or purchasing them.

Typical flow:

```text
Bitburner augmentation APIs
        ↓
AugmentationRepository
        ↓
AugmentationObserver
        ↓
AugmentationObservationResult
        ↓
Immutable AugmentationSnapshot
```

The AugmentationRepository reads augmentation-related game state only. It
reports unavailable capabilities explicitly and contains no purchase or
progression policy.

The AugmentationObserver coordinates repository reads and produces one
immutable snapshot containing factual observations such as:

- installed augmentations;
- purchased but not yet installed augmentations;
- joined factions and their visible augmentation offers;
- augmentation prices and faction reputation requirements;
- declared augmentation prerequisites;
- repeatable augmentation ownership multiplicity or level when observable;
- observation timestamp, capability status, warnings and errors.

The observer may normalize representation and deterministic ordering, but it
must not infer a target augmentation set, construct a purchase path, calculate
a strategic value, decide affordability or determine reset readiness.

The observation result distinguishes complete, partial, unavailable and failed
observation. Missing Singularity access or inaccessible facts remain explicit
and must never be replaced by guessed values.

The first version is exposed only through isolated tests and a diagnostic tool.
It is not called by the Autopilot and is not yet registered as a strategic
opportunity evaluator.

#### Augmentation Observation implementation v1

The implementation must preserve the observation boundary already defined by
the architecture.

The domain is split into:

```text
BitburnerAugmentationRepository
        ↓
AugmentationObserver
        ↓
AugmentationObservationResult
        ↓
AugmentationSnapshot
```

The repository is the only component allowed to call augmentation-related
Bitburner APIs. Each repository read must preserve whether the requested fact
was available, unavailable or failed. It must not replace inaccessible values
with empty collections, zeroes or false values.

The observer coordinates the reads, normalizes factual records and derives only
facts that are mechanically implied by repository observations. In particular,
it may calculate purchased-but-not-installed ownership as the multiset
difference between all owned augmentations including purchases and installed
augmentations. This is factual normalization, not strategic inference.

Observation status is aggregated deterministically:

- `complete`: every fact supported by v1 was observed successfully;
- `partial`: a snapshot was produced, but at least one supported fact is
  unavailable or one non-fatal read failed;
- `unavailable`: the required augmentation capability is unavailable and no
  meaningful augmentation snapshot can be produced;
- `failed`: the observer cannot safely produce a snapshot because of an
  unexpected or structurally invalid failure.

A partial snapshot contains only reliable observed facts. Missing facts remain
explicit through capability metadata, warnings and per-observation absence.

Stable ordering is required for:

- joined factions;
- augmentation names;
- offering faction names;
- prerequisite names;
- ownership entries;
- warnings and errors where their source order is not semantically meaningful.

The implementation must not introduce a generic observation framework. The
repository, observer and models remain specific to augmentations until a second
independent domain demonstrates the same need.


### Augmentation Purchase Planner

The Augmentation Purchase Planner is the second increment of the augmentation
strategic domain.

It transforms one immutable AugmentationSnapshot and one explicit purchase
planning request into a deterministic advisory AugmentationPurchasePlan.

Typical flow:

```text
AugmentationSnapshot
        ↓
Explicit AugmentationPurchasePlanningRequest
        ↓
AugmentationPurchasePlanner
        ↓
AugmentationPurchasePlanningResult
        ↓
Immutable AugmentationPurchasePlan
```

The planning request supplies the desired augmentation targets. The planner
must not decide which augmentations are strategically desirable.

The planner is responsible for:

- validating target identities and requested multiplicities;
- excluding already satisfied ownership;
- expanding declared prerequisite relationships;
- determining which joined faction may supply each augmentation;
- validating currently observed faction reputation eligibility;
- calculating a valid purchase sequence;
- applying the configured financial reserve before planning;
- accounting for sequential augmentation price escalation through an explicit
  pricing model;
- selecting a deterministic plan when several equivalent faction assignments
  or valid orders exist;
- returning complete planning diagnostics.

The planner may distinguish:

- an executable plan within the spendable budget and currently observed
  reputation constraints;
- a blocked plan whose targets are known but cannot currently be purchased;
- an unaffordable plan that is structurally valid but exceeds the spendable
  budget;
- an invalid request or insufficient observation state.

The planner does not:

- rank augmentations by strategic value;
- invent a target portfolio;
- plan faction work or reputation acquisition;
- purchase augmentations;
- install augmentations;
- decide or trigger a reset;
- produce a StrategicOpportunity;
- call the Autopilot.

The first version remains exposed only through isolated tests and a diagnostic
tool.

The Augmentation Purchase Planner implementation is now complete.

### Augmentation Strategic Opportunity Evaluator

The Augmentation Strategic Opportunity Evaluator is the third and final
advisory increment of the augmentation strategic domain.

Typical flow:

```text
StrategicEvaluationContext
        +
Immutable AugmentationSnapshot
        +
Explicit AugmentationTargetPortfolio
        ↓
AugmentationStrategicOpportunityEvaluator
        ↓
AugmentationPurchasePlanner
        ↓
AugmentationPurchasePlanningResult
        ↓
StrategicEvaluationResult
        ↓
Augmentation StrategicOpportunity
```

The evaluator adapts one explicitly supplied augmentation target portfolio and
one domain purchase plan to the shared strategic opportunity model.

The first version supports exactly one explicit target portfolio per evaluator
instance or evaluation request. It does not discover, rank or compare several
augmentation portfolios.

The explicit portfolio declares its targets, supported goals, aligned
objectives, StrategicClass and optional explicit comparison evidence.

The evaluator validates applicability, invokes the existing planner with the
current money and reserve, maps `planned` to at most one executable
opportunity, and may map a complete `unaffordable` plan to one theoretical
opportunity.

It preserves blocked, partial, invalid and failed diagnostics without
fabricating an opportunity and retains traceability to portfolio, snapshot,
planning request and plan.

The evaluator must not invent portfolios, rank augmentations, modify plans,
invent ETA or ROI, execute purchases, install augmentations, trigger resets or
integrate with the Autopilot.

When this increment is completed, Infrastructure and Augmentations constitute
two complete advisory strategic domains. The next major milestone becomes the
Early BitNode Bootstrap runtime.

### Early BitNode Bootstrap Runtime

The Early BitNode Bootstrap Runtime is the deployment/runtime boundary used when a fresh BitNode does not yet provide enough Home RAM to launch the full framework.

It preserves the existing logical architecture and progressively activates existing runtime capabilities.

```text
Fresh BitNode
        ↓
BootstrapObservation
        ↓
BootstrapStageResolver
        ↓
BootstrapExecutionPlan
        ↓
BootstrapRuntime
        ↓
Capability activation
        ↓
BootstrapHandoffEvaluator
        ↓
BootstrapHandoff
        ↓
Full Autopilot
```

The Bootstrap Runtime is not a second Autopilot. It is a temporary coordinator whose responsibility is to reach the explicitly configured minimum runtime capability required to launch the existing full Autopilot safely.

The first version uses explicit declarative stages. A stage declares its identifier, deterministic order, required capabilities, RAM budget, allowed operation kinds, completion conditions, next stage and handoff eligibility.

Bootstrap-safe operations may include network discovery, rooting through already available port-opening programs, deployment of lightweight workers, lightweight hacking/grow/weaken activity through existing execution primitives when affordable, and observation of Home RAM and script RAM costs.

The first version must not invoke the strategic advisory or execution pipeline. It must reuse existing managers, engines, scheduler and execution components when they fit the current budget. Bootstrap-specific lightweight components are permitted only where measured RAM constraints make the full component unusable.

The handoff is explicit and one-way. It requires fresh validation that the full Autopilot entry script and dependency set are available, enough Home RAM remains free after reserve, incompatible bootstrap-managed processes are stopped, and the bootstrap state is valid. Fallback from full Autopilot to Bootstrap is outside v1.

A read-only diagnostic tool must simulate observation, stage resolution, planning and handoff without launching scripts.

### Strategic Runtime Integration — Advisory Cycle v1

The first strategic runtime integration invokes the existing advisory strategic
pipeline from the full Autopilot without authorizing or executing strategic
actions.

Typical flow:

```text
Autopilot control loop
        ↓
StrategicRuntimeScheduler
        ↓
StrategicRuntimeInputAssembler
        ↓
StrategicAdvisoryCycle
        ↓
StrategicRuntimeCycleRecord
        ↓
Diagnostic sink
```

This increment does not change the responsibilities of the existing
StrategicAdvisoryCycle.

The runtime integration is responsible only for:

- deciding whether an advisory cycle is due according to explicit scheduling
  configuration;
- collecting the immutable runtime inputs already required by the strategic
  pipeline;
- invoking the existing StrategicAdvisoryCycle;
- preserving the complete nested result;
- recording deterministic diagnostics;
- exposing the latest advisory result to manual inspection.

The Autopilot remains the only normal runtime orchestrator. It delegates
strategic runtime coordination to one dedicated integration component and must
not embed strategic objective, evaluator, comparison or readiness rules.

The first version stops after advisory cycle production. It must not create
automatic approval, invoke the gateway or a domain execution adapter, perform
strategic mutations, modify ExecutionPolicy from a strategic result, or block
the tactical loop waiting for a strategic action.

Strategic evaluation uses explicit cadence and freshness rules because it
evolves more slowly than tactical execution. Advisory failure remains isolated
from the tactical loop.

Readiness snapshot collection and automatic readiness evaluation remain the
next independent increment.

### Strategic Runtime Diagnostics and History v1

The second strategic runtime integration increment adds bounded diagnostic
history around the already integrated advisory cycle.

```text
StrategicRuntimeCycleRecord
        ↓
StrategicRuntimeHistoryPolicy
        ↓
StrategicRuntimeHistoryStore
        ↓
StrategicRuntimeHistorySnapshot
        ↓
Diagnostic renderer
```

This increment does not change strategic reasoning. It preserves a bounded
sequence of immutable StrategicRuntimeCycleRecords so operators and tests can
inspect cadence, input freshness, objective changes, opportunity changes,
selected decisions, ambiguity, failures and retries.

History retention is explicit and deterministic. The history store is not a
source of strategic truth and must not influence scheduling, replace current
observations, alter objective resolution or comparison, infer readiness, or
authorize execution.

The first implementation uses one lightweight local store owned by the live
Autopilot process or an existing repository persistence mechanism. It must not
become an event bus, database or generic telemetry platform.

Automatic readiness snapshot assembly remains the next independent increment.

### Strategic Runtime Readiness Integration v1

The third strategic runtime integration increment assembles one fresh
StrategicExecutionReadinessSnapshot after an advisory cycle selects exactly one
StrategicDecision.

```text
StrategicRuntimeCoordinator
        ↓
StrategicAdvisoryCycle without readiness
        ↓
Selected StrategicDecision
        ↓
StrategicRuntimeReadinessInputAssembler
        ↓
Fresh StrategicExecutionReadinessSnapshot
        ↓
StrategicExecutionReadinessEvaluator
        ↓
StrategicRuntimeReadinessRecord
        ↓
StrategicRuntimeHistoryStore
```

The assembler observes selected decision identity, active goal and objective,
current money, financial reserve, RunState, explicit readiness conditions and
freshness diagnostics. It performs no selection, approval or execution.

The existing StrategicExecutionReadinessEvaluator remains the sole authority
for `ready`, `waiting`, `blocked`, `stale` and `invalid`.

A `ready` result remains advisory. No StrategicExecutionApproval is created,
no StrategicExecutionGateway is invoked and no domain adapter is called.
Readiness failures remain isolated from the tactical loop.

Controlled approval and execution integration remain the next independent
milestone.

### Controlled Strategic Approval and Infrastructure Execution Integration v1

The fourth strategic runtime integration increment closes the first controlled
execution path for the Infrastructure domain.

Typical flow:

```text
StrategicRuntimeReadinessRecord
        ↓
StrategicRuntimeApprovalPolicy
        ↓
StrategicRuntimeApprovalDecision
        ↓
StrategicExecutionGateway
        ↓
StrategicExecutionHandoff
        ↓
InfrastructureStrategicExecutionAdapter
        ↓
PurchasedServerExecutor
        ↓
StrategicRuntimeExecutionRecord
        ↓
StrategicRuntimeHistoryStore
```

The runtime may proceed only when:

- one advisory decision was selected;
- runtime readiness is exactly `evaluated-ready`;
- the selected opportunity belongs to the Infrastructure domain;
- one explicit runtime approval policy authorizes execution;
- approval, readiness, decision and opportunity traceability all match;
- no equivalent execution is already active or already completed for the same
  decision and opportunity;
- the domain adapter and executor perform their own final validation.

The first runtime approval policy is intentionally narrow.

It may approve only one preconfigured class of Infrastructure opportunity,
subject to explicit safeguards such as:

- allowed strategic domain;
- allowed opportunity kind;
- maximum absolute spend;
- maximum fraction of currently spendable money;
- mandatory reserve preservation;
- optional minimum expected RAM gain;
- optional dry-run-only mode;
- cooldown between completed strategic executions;
- maximum readiness and approval age;
- maximum one execution attempt per decision.

Approval is a typed runtime policy decision.

It is not inferred from repeated readiness, history stability, opportunity
title or evaluator order.

The runtime coordinator must reuse the existing StrategicExecutionGateway and
InfrastructureStrategicExecutionAdapter.

It must not:

- create a generic executor registry;
- support Augmentation execution;
- purchase, install or reset augmentations;
- choose or recalculate an Infrastructure plan;
- bypass final PurchasedServerExecutor validation;
- execute when readiness is waiting, blocked, stale or invalid;
- retry failed or partially completed mutations automatically in v1;
- alter tactical ExecutionPolicy;
- stop the tactical loop after execution failure.

Execution results and all approval/handoff diagnostics are retained in bounded
history.

The first version may default to dry-run until explicitly configured for live
execution.

Expansion to additional domains requires a separate architectural milestone.

### Early Game Runtime Progression v1

Early Game Runtime Progression is the normal-runtime phase active immediately
after Bootstrap handoff while the framework is technically launchable but not
yet tactically mature.

Typical flow:

```text
BootstrapHandoff
        ↓
Full Autopilot
        ↓
EarlyGameCapabilityObserver
        ↓
EarlyGameRuntimeProfileResolver
        ↓
EarlyGameExecutionPolicyAdapter
        ↓
Existing TargetManager / RuntimeManager / Managers / Engines
        ↓
Distributed lightweight execution
        ↓
Capability re-observation
        ↓
Normal runtime profile
```

This phase is not a second Autopilot and is not part of Bootstrap.

Bootstrap remains responsible only for reaching safe full-Autopilot launch
readiness.

Early Game Runtime Progression is responsible for using the existing full
runtime aggressively and deterministically while capabilities remain limited.

It must:

- observe Home RAM, rooted external RAM, discovered and rootable servers,
  available port-opening programs, hacking level and currently affordable
  runtime components;
- resolve one explicit runtime maturity profile;
- adapt tactical execution policy to that profile;
- deploy lightweight workers across all eligible rooted hosts rather than one
  hard-coded host;
- select one explicit early-game target through existing targeting boundaries;
- re-evaluate rooting, deployment and target suitability as capability grows;
- preserve Home reserve;
- activate richer existing tactical capabilities progressively;
- exit automatically when the configured normal-runtime conditions are met.

The first version uses explicit maturity profiles:

- `minimal`;
- `distributed-lightweight`;
- `tactical-ready`;
- `normal-runtime`.

Profiles describe available runtime capability, not strategic progression.

The profile resolver must not infer maturity from registration order or hidden
thresholds. Every threshold and capability requirement is explicit
configuration.

Early-game execution may reuse existing TargetManager, RuntimeManager,
ThreadScheduler, ExecutionEngine, RootEngine and lightweight workers.

A dedicated lightweight adapter is permitted only where measured RAM cost makes
the normal component unusable.

The first version must not:

- purchase TOR or programs;
- purchase servers;
- upgrade Home;
- purchase or install augmentations;
- trigger reset;
- invoke a new strategic domain;
- duplicate the full tactical pipeline;
- modify Bootstrap stage logic;
- hard-code `n00dles` or one execution host as universal behavior;
- use hidden XP-versus-money heuristics.

The phase ends through an explicit profile transition to `normal-runtime`.

No process handoff is required because the full Autopilot remains active
throughout the phase.

### Autopilot Functional Recovery v1

Autopilot Functional Recovery reconnects the existing tactical, strategic and
execution components around one observable gameplay outcome:

```text
Autopilot launch
        ↓
Exploit all usable rooted RAM
        ↓
Select target and execution mode together
        ↓
Prepare when required
        ↓
Run the best affordable money or XP engine
        ↓
Acquire missing access capabilities
        ↓
Train hacking toward the next explicit progression threshold when required
        ↓
Progress relevant factions
        ↓
Acquire an explicit augmentation portfolio
        ↓
Evaluate reset value
        ↓
Install and restart
        ↓
Resume productive execution
```

This milestone is a functional consolidation milestone.

It must prefer correction, activation and simplification of existing
components over introducing new generic orchestration layers.

The Autopilot remains the single normal control loop, but it must now coordinate
capabilities according to measured runtime affordability rather than waiting for
one monolithic full-runtime threshold.

Runtime capability activation is explicit and incremental:

- lightweight distributed execution;
- target preparation;
- normal money or XP execution;
- batch-capable execution when affordable;
- strategic runtime when affordable;
- Singularity-backed progression actions when available.

Target selection and execution-mode selection are one coordinated tactical
decision. A target is not considered optimal independently from:

- its current security and money state;
- the preparation cost;
- the available execution engines;
- the current distributed RAM;
- measured XP or money throughput;
- the active tactical purpose.

`loop.js` is a fallback worker only. It must not remain authoritative when the
PrepareEngine and higher-throughput money or XP engines are affordable.

The active strategic objective must distinguish the long-term goal from the
current run cycle. For a normal augmentation progression run, valid current
objectives may include:

- acquire missing access programs;
- increase hacking level toward the next explicit money or faction
  prerequisite;
- join a relevant faction;
- increase relevant faction reputation;
- acquire the next explicit augmentation portfolio;
- prepare an augmentation reset;
- install augmentations and restart;
- resume post-reset progression.

Daedalus and WorldDaemon remain long-term milestones and must not automatically
become the active operational objective while earlier augmentation cycles are
still economically and strategically required.

Once WorldDaemon is visible in the network graph, the run is considered to be
in final BitNode execution. At that point the tactical policy may prioritize
hacking XP heavily so the final backdoor requirement can be reached.

The first recovery milestone may automate the following existing or minimally
extended execution boundaries:

- TOR and port-opening program acquisition;
- guarded university travel, course start and owned-course stop;
- safe faction invitation acceptance;
- faction work selection and execution;
- explicit augmentation portfolio purchasing;
- reset-value evaluation;
- guarded augmentation installation and restart.

These responsibilities remain separated internally, but they are delivered and
validated together because they form one real progression loop.

Singularity-backed training, faction and augmentation components must remain
outside the base Autopilot static import graph when their transitive Netscript
RAM cost would make the entry script exceed 32 GB. The Autopilot may supervise
one specialised optional progression runtime through the existing optional
runtime boundary, but that runtime is not a second Autopilot: it receives the
current progression phase, invokes only the corresponding domain manager and
never selects tactical targets or launches tactical workers.

The one-thread RAM cost reported by `mem autopilot-v2.js` is an architectural
acceptance constraint and must remain less than or equal to 32 GB after every
Functional Recovery slice.

The milestone must not introduce:

- a new general-purpose Autopilot;
- a FunctionalRecoveryCoordinator;
- a new generic workflow engine;
- another strategic comparison engine;
- a new telemetry or history layer;
- hidden weighted scores;
- BitNode-5-specific hardcoding.

Existing diagnostic tools required to operate or inspect the runtime must be
indexed and documented with exact commands, arguments, mutation risk and
expected output.

#### Functional recovery delivery slices

Autopilot Functional Recovery v1 remains one architectural milestone, but it is delivered through four ordered vertical slices.

```text
Slice 1 — Productive Tactical Runtime
    RuntimeCapabilitySet
    → coordinated target and execution-mode selection
    → PrepareEngine when required
    → MoneyEngine | XPEngine | BatchEngine
    → measured distributed throughput

Slice 2 — Access and Root Expansion
    AccessProgramPlan
    → guarded TOR and port-opening program acquisition
    → RootEngine re-observation
    → automatic incorporation of newly rootable hosts

Slice 3 — Hacking Training, Faction and Augmentation Cycle
    RunProgressionCycle
    → explicit hacking-training threshold
    → guarded university action or distributed-XP fallback
    → faction invitation and work
    → explicit AugmentationTargetPortfolio
    → AugmentationPurchasePlan
    → exact guarded purchase execution

Slice 4 — Reset and Productive Recovery
    AugmentationResetAssessment
    → guarded installation and restart
    → Bootstrap
    → Autopilot
    → productive post-reset execution
```

The slices are implementation and validation order, not new runtime layers.
They must not introduce a FunctionalRecoveryCoordinator, workflow engine or
parallel Autopilot.

Each slice must produce observable gameplay value before implementation begins
on the next slice. Unit tests remain required, but completion evidence for a
slice must include live runtime diagnostics.

The current BitNode is a validation environment, not an excuse to introduce a
new domain prematurely. While Functional Recovery is active, a BitNode-specific
mechanic is recorded as domain debt unless it directly prevents validation of
the generic progression loop. In the current BN2 run, Gang automation remains
outside Functional Recovery v1 and must not delay Slice 1.

### Managers
Orchestrate engines. Never execute scripts directly.

### Engines
Perform concrete work (batch, XP, share, prepare, root, faction work...).

### Scheduler
Transforms budgets into thread allocations.

### Target Manager
Selects runtime targets using common targeting utilities.
