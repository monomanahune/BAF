# 04 - Execution Pipeline

Autopilot
→ InfrastructureManager
→ Context
→ RunState
→ BottleneckAnalysis
→ ExecutionPolicy
→ RuntimeManager
→ TargetManager
→ Managers
→ Engines
→ ThreadScheduler
→ ExecutionEngine
→ Scripts
→ Progress measurement

Each layer has a single responsibility.


## Strategic advisory and execution pipeline

The strategic pipeline remains separate from the tactical runtime pipeline.

```text
StrategicGoal
→ StrategicObjectiveCycle
→ StrategicEvaluationContext
→ StrategicDecisionEngine
→ StrategicDecisionCycleResult
→ StrategicExecutionReadinessEvaluator
→ StrategicAdvisoryCycleResult
→ StrategicExecutionApproval
→ StrategicExecutionGateway
→ StrategicExecutionHandoffResult
→ InfrastructureStrategicExecutionAdapter
→ PurchasedServerExecutor
→ PurchasedServerExecutionResult
→ StrategicExecutionResult
```

The StrategicAdvisoryCycle coordinates advisory reasoning only.

The StrategicExecutionGateway validates explicit approval and creates an
immutable handoff only.

The InfrastructureStrategicExecutionAdapter is the first component in this
pipeline allowed to invoke a domain executor. It remains manual and isolated
from the autopilot in v1.

## Augmentation advisory domain pipeline

```text
AugmentationRepository
→ AugmentationObserver
→ AugmentationSnapshot
→ Explicit AugmentationTargetPortfolio
→ AugmentationPurchasePlanner
→ AugmentationPurchasePlanningResult
→ AugmentationStrategicOpportunityEvaluator
→ StrategicEvaluationResult
→ StrategicDecisionEngine
```

This pipeline is advisory only and remains isolated from the Autopilot.

## Early BitNode Bootstrap pipeline

```text
Minimal bootstrap entry
→ BootstrapObserver
→ BootstrapObservation
→ BootstrapStageResolver
→ BootstrapStageResolution
→ BootstrapPlanner
→ BootstrapExecutionPlan
→ BootstrapRuntime
→ Bootstrap-safe existing execution components
→ BootstrapHandoffEvaluator
→ BootstrapHandoff
→ Full Autopilot entry
```

The pipeline is active only while the full Autopilot cannot be launched safely within configured Home RAM and reserve constraints. The transition is explicit and one-way in v1. The strategic pipeline remains inactive during Bootstrap.

## Strategic runtime advisory integration pipeline

```text
Autopilot
→ StrategicRuntimeScheduler
→ StrategicRuntimeInputAssembler
→ StrategicRuntimeInputBundle
→ StrategicRuntimeCoordinator
→ StrategicAdvisoryCycle
→ StrategicAdvisoryCycleResult
→ StrategicRuntimeCycleRecord
→ Diagnostic sink
```

This first runtime integration stops after advisory result recording. It does
not create approval, handoff or execution. The tactical pipeline continues even
when strategic input assembly or evaluation fails.

## Strategic runtime diagnostic history pipeline

```text
StrategicRuntimeCycleRecord
→ StrategicRuntimeHistoryStore
→ Retention policy
→ StrategicRuntimeHistorySnapshot
→ StrategicRuntimeHistoryAnalyzer
→ Diagnostic renderer
```

The history pipeline observes advisory runtime results only and never feeds
historical decisions back into evaluation, readiness, approval or execution.

## Strategic runtime readiness pipeline

```text
StrategicRuntimeCycleRecord
→ selected decision?
→ StrategicRuntimeReadinessInputAssembler
→ StrategicExecutionReadinessSnapshot
→ StrategicExecutionReadinessEvaluator
→ StrategicRuntimeReadinessRecord
→ StrategicRuntimeHistoryStore
```

This pipeline evaluates readiness only. It creates no approval, handoff or
execution.

## Controlled Infrastructure strategic execution runtime pipeline

```text
StrategicRuntimeReadinessRecord
→ readiness exactly evaluated-ready
→ StrategicRuntimeApprovalPolicy
→ StrategicRuntimeApprovalDecision
→ StrategicExecutionGateway
→ StrategicExecutionHandoffResult
→ InfrastructureStrategicExecutionAdapter
→ PurchasedServerExecutor
→ StrategicExecutionResult
→ StrategicRuntimeExecutionRecord
→ StrategicRuntimeHistoryStore
```

This first controlled runtime execution path supports Infrastructure only.

It does not support Augmentation purchase, installation or reset and introduces
no generic executor registry.

## Early Game Runtime Progression pipeline

```text
BootstrapHandoff
→ Full Autopilot
→ EarlyGameCapabilityObserver
→ EarlyGameRuntimeProfileResolver
→ EarlyGameExecutionPolicyAdapter
→ TargetManager
→ RuntimeManager
→ RootEngine
→ ThreadScheduler
→ ExecutionEngine
→ distributed lightweight workers
→ capability re-observation
→ normal-runtime profile
```

The full Autopilot remains active throughout this phase.

The pipeline performs tactical progression only and introduces no strategic
purchase or irreversible action.

## Autopilot functional recovery pipeline

```text
Game and runtime observations
→ RuntimeCapabilitySet
→ RunProgressionCycle
→ coordinated TargetExecutionDecision
→ PrepareEngine when required
→ MoneyTargetPortfolioPlan for batch-capable money candidates
→ MoneyPortfolioEngine | MoneyEngine | XPEngine | BatchEngine | lightweight fallback
→ one global ThreadScheduler / ExecutionEngine allocation
→ progress measurement
→ access-program plan/execution when required
→ hacking-training plan/execution when an explicit prerequisite is unmet
→ faction invitation/work plan/execution when required
→ explicit augmentation portfolio planning/purchase
→ reset assessment
→ guarded installation and restart
→ post-reset Bootstrap and productive runtime
```

This pipeline reuses existing boundaries and closes one real progression loop.

`lightweight-fallback` is selected only when richer measured capabilities are
unavailable.

Every mutating step requires its own explicit plan, validation and result, but
the milestone is accepted only when the complete gameplay journey works without
manual intervention.

## Functional recovery delivery sequence

The complete functional recovery pipeline is implemented and validated in four
ordered slices:

```text
1. Productive Tactical Runtime
   observations
   → RuntimeCapabilitySet
   → TargetExecutionDecision
   → MoneyTargetPortfolioPlan when residual money RAM exists
   → PrepareEngine when required
   → MoneyPortfolioEngine | MoneyEngine | XPEngine | BatchEngine
   → actual RAM, host, thread and throughput measurement

2. Access and Root Expansion
   access observations
   → AccessProgramPlan
   → guarded acquisition
   → RootEngine
   → distributed redeployment on newly usable hosts

3. Hacking Training, Faction and Augmentation Cycle
   RunProgressionCycle
   → HackingTrainingObservation
   → HackingTrainingPlan
   → guarded travel, university course or distributed-XP fallback
   → explicit stop/handoff at the target level
   → FactionProgressionPlan
   → faction action
   → explicit augmentation portfolio
   → AugmentationPurchasePlan
   → exact purchase execution

4. Reset and Productive Recovery
   AugmentationResetAssessment
   → guarded installation
   → configured Bootstrap restart
   → Autopilot handoff
   → productive execution evidence
```

A later slice must not compensate for an incomplete earlier slice. In
particular, progression automation must not be used to declare success while
tactical execution remains trapped in `lightweight-fallback`.

The Slice 3 Singularity path is invoked through a supervised optional runtime
when direct imports would raise the one-thread cost of `autopilot-v2.js` above
32 GB. The base Autopilot only supervises availability and consumes typed
results. The optional runtime performs no tactical allocation and does not
become a second control loop.

The active BitNode may expose additional mechanics. Those mechanics are not
inserted into this pipeline until a separate architectural milestone is opened.
For BN2, Gang is outside this recovery sequence.
