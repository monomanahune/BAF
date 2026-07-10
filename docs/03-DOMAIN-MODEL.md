# 03 - Domain Model

## RunState
Current lifecycle phase.

## BottleneckAnalysis
Explains what limits progression.

## ExecutionPolicy
Resource allocation:
- moneyRatio
- xpRatio
- shareRatio
- preferredFaction

## ProgressSnapshot
Observed metrics at a given instant.

## Decision (future)
Abstract executable action.

## InfrastructureReport

Represents the current execution infrastructure.

Typical information includes:

- rooted server count
- purchased server count
- home RAM
- purchased server RAM
- total rooted RAM
- infrastructure recommendation
- advisory upgrade options

The report is produced by the Infrastructure Manager and consumed by the decision layer.


## InfrastructureRecommendation

Represents the best currently available infrastructure investment.

Fields typically include:

- recommendation type
- estimated cost
- expected RAM gain
- efficiency (RAM gained per monetary unit)
- affordability at the time of analysis
- human-readable explanation

The recommendation is advisory only.

Execution is performed by dedicated managers or future automation.

## PurchasedServerPlan

Represents a complete purchased server upgrade strategy.

A plan may include:

- purchasing new servers
- replacing existing servers
- estimated total cost
- estimated total RAM gain

The planner produces plans.

The executor performs them.
