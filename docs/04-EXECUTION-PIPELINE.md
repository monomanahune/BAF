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


## Strategic advisory pipeline

The strategic advisory pipeline is separate from the tactical runtime pipeline.

```text
StrategicGoal
→ StrategicObjectiveCycle
→ StrategicEvaluationContext
→ StrategicDecisionEngine
→ StrategicDecisionCycleResult
→ StrategicExecutionReadinessEvaluator
→ StrategicAdvisoryCycleResult
```

The StrategicAdvisoryCycle coordinates this flow for diagnostics and tests.

It is not part of the Autopilot execution loop and does not invoke any executor.
