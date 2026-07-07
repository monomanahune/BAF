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

Repositories are stateless.

Reason:
NS instances are short-lived and script-scoped.

## Decision 0005

The framework is bottleneck-driven.

Reason:
The limiting resource changes during a run.
