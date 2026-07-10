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

## StrategicOpportunity

Represents a long-term opportunity that may be evaluated by a future strategic
decision engine.

Typical fields include:

- unique id
- strategic domain
- title
- cost
- expected value
- horizon
- expected impact
- human-readable reason

## StrategicDecision

Represents a selected or candidate long-term decision.

Typical fields include:

- unique id
- decision kind
- strategic domain
- linked opportunity id
- status
- priority
- cost
- expected value
- ROI
- required reserve
- expected impact
- explanation

Strategic decisions are advisory model objects until a dedicated planner or
executor consumes them.

## StrategicOpportunityEvaluator

Represents a component that can expose opportunities to a future
StrategicDecisionEngine.

An evaluator observes one strategic domain and returns opportunities. It does
not execute actions.

## StrategicEvaluationContext

Contains the information shared by strategic opportunity evaluators.

Typical information includes:

- available money
- configured financial reserve
- current run state
- current bottleneck
- relevant progress rates
- relevant ETA estimates

The context is immutable for one strategic evaluation cycle.

The available investment budget must be interpreted as follows:

```text
spendable budget = available money - required financial reserve
```

Domain evaluators must pass the spendable budget, rather than the gross
available money, to their planners.

An evaluator may expose an unaffordable opportunity for diagnostic purposes,
but it must clearly distinguish it from the best executable opportunity under
the current reserve constraint.

## InfrastructureStrategicOpportunity

Represents an infrastructure investment expressed through the generic
StrategicOpportunity model.

Its expected impact may include:

- net RAM gain
- relative compute-capacity increase
- expected XP throughput increase
- expected money throughput increase
- estimated reduction of a relevant ETA

The first implementation may expose only directly measurable impacts.

It must not invent ETA improvements when no reliable measurement is available.

The current infrastructure evaluator exposes purchased server investment
opportunities with:

- affordability after preserving the configured reserve
- current and projected purchased server RAM
- current and projected rooted RAM
- net RAM gain
- relative capacity increase
- RAM gained per money spent
- investment horizon

If no useful purchased server plan exists, the evaluator returns an explicit
empty result with a skipped reason instead of a synthetic opportunity.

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
