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
