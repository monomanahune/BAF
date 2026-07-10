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
