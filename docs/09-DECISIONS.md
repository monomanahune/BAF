# 09 - Architectural Decisions

## Decision 0001

Execution and decision must be separated.

Reason:
Execution code becomes reusable.

## Decision 0002

Thread allocation is centralized.

Reason:
Avoid duplicated allocation algorithms.

## Decision 0003

Replace GoalPolicy by ExecutionPolicy.

Reason:
Goals are static.
Bottlenecks are dynamic.

## Decision 0004

Repositories are script-scoped and cacheable.

Reason:
NS instances are short-lived and script-scoped. Repositories may cache a
snapshot briefly inside a script invocation, but they must not own business
decisions or mutate game state.

## Decision 0005

The framework is bottleneck-driven.

Reason:
The limiting resource changes during a run.

## Decision 0006

Runtime RAM allocation is role-scoped.

Reason:
Managers and engines must receive explicit RAM budgets so money, XP and share
execution cannot accidentally consume each other's allocation.

## Decision 0007

Batch execution is planned atomically.

Reason:
A batch should only launch if the full hack/weaken/grow/weaken group can be
allocated before execution begins.


## Decision 0008

Infrastructure management is divided into analysis and execution.

### Context

Infrastructure upgrades involve long-term investment decisions.

Those decisions should be observable, explainable and testable.

### Decision

Infrastructure analysis and infrastructure execution are implemented as separate responsibilities.

The Infrastructure Manager orchestrates the process.

Specialised analyzers evaluate available upgrade options.

Dedicated executors perform infrastructure modifications.

### Consequences

- Infrastructure decisions become testable.
- Future upgrade strategies can be added without modifying execution code.
- Automatic purchasing can be introduced later without redesigning the architecture.


## Decision 0008

Infrastructure analysis and infrastructure planning are separate responsibilities.

### Context

Infrastructure investment often involves multiple purchases.

Choosing a single upgrade does not necessarily produce the best long-term result.

### Decision

The analyzer evaluates available upgrade options.

The planner computes the optimal upgrade strategy according to the available budget.

### Consequences

Infrastructure optimisation becomes extensible.

Future investment strategies can evolve independently from the analysis phase.