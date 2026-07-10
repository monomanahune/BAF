# 05 - Decision System

The framework makes decisions at two different levels.

## Tactical decisions

Tactical decisions optimise the current execution cycle.

They live in `framework/decision`.

Pipeline:

Observation
→ RunState
→ Bottleneck Analysis
→ Execution Policy
→ Managers
→ Engines

Examples:

- allocate RAM
- select XP target
- run share
- execute batches

Tactical decisions are short-lived and continuously recomputed.

---

## Strategic decisions

Strategic decisions optimise long-term progression.

Their shared model and future engine contracts live in `framework/strategy`.

They typically involve investments or irreversible actions.

Examples:

- purchase infrastructure
- buy augmentations
- install augmentations
- purchase TOR or programs
- invest in Hacknet
- join factions
- trigger BitNode completion

Strategic decisions should be based on estimated return on investment (ROI)
rather than immediate bottlenecks.

The current strategic system defines shared models, evaluator interfaces and
an advisory StrategicDecisionEngine.

The engine is not called by the autopilot.

It is initially exposed only through isolated tests and diagnostic tools.

## Strategic opportunity evaluation

Each strategic domain may expose one or more opportunity evaluators.

An evaluator:

1. observes its domain;
2. obtains an advisory plan or recommendation;
3. converts it into a StrategicOpportunity;
4. reports measurable costs and expected impacts;
5. performs no execution.

Initial example:

```text
InfrastructureReport
        ↓
PurchasedServerPlan
        ↓
InfrastructureOpportunityEvaluator
        ↓
StrategicOpportunity
```

At this stage, opportunities are produced for inspection and testing only.
They are not yet selected or executed automatically.

## Strategic decision cycle

One strategic decision cycle follows this pipeline:

```text
StrategicEvaluationContext
        ↓
Evaluate each registered strategic domain
        ↓
Collect StrategicEvaluationResults
        ↓
Extract executable opportunities
        ↓
Apply the current selection policy
        ↓
Produce StrategicDecisionCycleResult
```

The first selection policy does not compare heterogeneous strategic value.

It behaves as follows:

No executable opportunity
→ No decision

One executable opportunity
→ Advisory StrategicDecision

Multiple executable opportunities
→ Ambiguous cycle result

An ambiguous result is valid and expected.

It indicates that the framework requires a future comparison policy rather
than an arbitrary implementation choice.




## Budget and reserve handling

Strategic evaluators must apply financial reserves before generating executable
plans.

```text
Available money
      ↓
Subtract required reserve
      ↓
Spendable budget
      ↓
Domain planner
      ↓
Affordable strategic opportunity
```

A plan generated from the gross budget must not be presented as the current
executable recommendation when it violates the configured reserve.

Evaluators may optionally expose both:

the best currently affordable opportunity;
the best theoretical opportunity without the reserve constraint.

These two concepts must never be confused.


## Decision hierarchy

Strategic decisions constrain tactical decisions.

Example:

Goal:
Reach WorldDaemon as quickly as possible.

↓

Strategic decision:
Invest in infrastructure.

↓

Tactical decision:
Allocate 100% RAM to XP farming.


## Advisory boundary

A selected StrategicDecision:

- records what the framework currently recommends;
- explains the source opportunity and expected impact;
- may later be reviewed by a planner, approval component or executor;
- does not authorize execution by itself.

The StrategicDecisionEngine must not:

- purchase infrastructure;
- buy or install augmentations;
- start faction work;
- trigger a reset;
- invoke domain executors;
- modify tactical execution policy;
- alter plans returned by domain planners.
