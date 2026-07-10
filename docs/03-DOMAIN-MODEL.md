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

Represents a complete investment plan for purchased servers.

A plan contains:

- the available investment budget
- the configured financial reserve
- the spendable budget after reserve
- the current purchased server RAM
- the projected purchased server RAM after the plan
- the total planned cost
- the remaining budget
- the total net RAM gain
- the global RAM/cost efficiency
- the number of purchased server slots used before and after the plan
- the ordered list of purchase or replacement actions
- a human-readable explanation of the selected strategy

The plan must respect:

- the purchased server limit
- the maximum purchased server RAM
- the available budget
- existing purchased servers
- any configured financial reserve

A plan is advisory and does not modify the game state.

Planner actions are deterministic. They are ordered by target RAM descending,
then by hostname.


## PurchasedServerAction

Represents one step of a purchased server plan.

An action may be:

- `buy`: purchase a new server in an available slot
- `replace`: replace an existing server with a larger one

Typical fields include:

- action type
- existing hostname, when replacing a server
- target RAM
- net RAM gain
- cost
- explanation

## PurchasedServerExecutionResult

Represents the result of applying a purchased server plan.

Typical fields include:

- execution status
- requested action count
- completed action count
- failed action count
- skipped action count
- total amount actually spent
- actual net RAM gain
- created servers
- replaced servers
- failure reasons
- per-action results

Possible execution statuses include:

- completed
- partially-completed
- failed
- dry-run

## PurchasedServerExecutionOptions

Configures how a purchased server plan is applied.

Typical options include:

- dry-run mode
- server name prefix
- abort on first failure
- preserve financial reserve

The first executor is exposed only through a manual tool. Real execution must
be requested explicitly.
