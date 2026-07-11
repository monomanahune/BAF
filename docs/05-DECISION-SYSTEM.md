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

## Strategic goals and objectives

Strategic evaluation distinguishes a long-term goal from the current
objective.

```text
StrategicGoal
    = the long-term result BAF wants to achieve

StrategicObjective
    = the current milestone that should be advanced
```

Example:

```text
Goal:
Complete the current BitNode

Objective:
Acquire the augmentations required for Daedalus progression
```

The StrategicObjectiveResolver selects an objective before opportunity
comparison begins.

## BitNode progression candidate production

The BitNodeProgressionObjectiveAdvisor is the first real source of strategic
objective candidates.

It observes one immutable BitNodeProgressionSnapshot and produces candidates
for an explicit StrategicGoal.

```text
BitNodeProgressionSnapshot
        ↓
BitNodeProgressionObjectiveAdvisor
        ↓
StrategicObjectiveCandidates
        ↓
StrategicObjectiveResolver
```

The advisor reports facts and candidate relationships.

It may determine that an objective is:

- eligible;
- blocked;
- completed;
- not applicable.

It may also declare that one objective is a prerequisite of another.

The advisor does not decide which objective becomes active.

The StrategicObjectiveResolver remains the only component responsible for
resolving the candidate set.

The first advisor version should remain intentionally conservative.

It should not create candidates for progression states it cannot observe
reliably, and it should represent unavailable information explicitly rather
than guessing.

Current v1 behavior:

- default milestones cover the generic WorldDaemon path;
- the WorldDaemon hacking threshold is read from the progression snapshot;
- WorldDaemon reachability and hacking-level readiness are modelled as
  parallel prerequisites of destruction;
- a missing WorldDaemon backdoor is not a blocker because installing it is the
  final completion action;
- faction, reputation, augmentation and reset milestones require explicit
  milestone configuration;
- missing required observations produce blocked candidates with readable
  blockers;
- completed and blocked candidates remain visible for diagnostics;
- candidate order follows the declared milestone order and is never a
  selection rule.

## Strategic objective cycle

The StrategicObjectiveCycle assembles the advisory objective-resolution flow.

```text
StrategicGoal
        ↓
Immutable domain snapshot
        ↓
StrategicObjectiveCandidateSource
        ↓
StrategicObjectiveCandidates
        ↓
StrategicObjectiveResolver
        ↓
StrategicObjectiveResolution
        ↓
Resolved StrategicEvaluationContext
```

The cycle is an orchestrator only.

It does not:

- produce candidates itself;
- contain BitNode progression rules;
- select an objective independently from the resolver;
- evaluate StrategicOpportunities;
- invoke the StrategicDecisionEngine;
- execute actions.

The cycle preserves all intermediate results so that a diagnostic tool can
explain:

- which facts were observed;
- which candidates were produced;
- why candidates were blocked or completed;
- how the resolver selected or rejected an objective;
- which resolved context would be used by later strategic evaluation.

The first version supports one explicit candidate source.

Candidate aggregation across several sources is deferred until a second real
source exists.

## Objective resolution cycle

```text
StrategicGoal
        ↓
StrategicObjectiveCycle
        ↓
Generate StrategicObjectiveCandidates
        ↓
Exclude blocked, completed and non-applicable candidates
        ↓
Prefer highest strategic necessity
        ↓
Apply explicit prerequisite relationships
        ↓
Apply declared run-state relevance
        ↓
Unique candidate ─────────────→ selected
No candidate ─────────────────→ no-objective
Several equivalent candidates → ambiguous
```

Ambiguity is valid.

The resolver must not fabricate an objective using candidate order or hidden
domain priorities.

## Objective and opportunity boundaries

Objective resolution answers:

```text
What milestone should currently be pursued?
```

Opportunity comparison answers:

```text
Which available action best advances that milestone?
```

The StrategicObjectiveResolver must not:

- evaluate infrastructure investments;
- select purchased server plans;
- compare ROI metrics;
- invoke opportunity evaluators;
- execute actions.

The StrategicComparisonPolicy must not replace or select the active objective.

The BitNodeProgressionObjectiveAdvisor must not:

- resolve the active objective;
- compare StrategicOpportunities;
- select infrastructure plans;
- invoke executors, managers or engines;
- start faction work;
- purchase or install augmentations;
- connect to WorldDaemon;
- destroy the current BitNode.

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

At this stage, opportunities may be selected by the advisory strategic engine
for inspection and testing only.
They are not executed automatically.

## Strategic comparison

When one strategic cycle produces several executable opportunities, the
Strategic Decision Engine delegates comparison to a
StrategicComparisonPolicy.

The policy uses ordered comparison criteria instead of a weighted score.

Initial criteria are:

1. strategic class;
2. alignment with the active strategic objective;
3. comparable ETA reduction;
4. compatible return-efficiency metrics.

Each criterion is optional.

A criterion must be skipped when its required values are missing, unsupported
or semantically incompatible.

The comparison policy may return an ambiguous result.

Ambiguity remains preferable to an unsupported selection.


## Strategic decision cycle

One strategic decision cycle follows this pipeline:

```text
StrategicGoal
        ↓
StrategicObjectiveCycle
        ↓
Resolved StrategicEvaluationContext
        ↓
Evaluate each registered strategic domain
        ↓
Collect StrategicEvaluationResults
        ↓
Extract executable opportunities
        ↓
0 opportunities ───────────────→ no-opportunity
        ↓
1 opportunity ─────────────────→ selected
        ↓
multiple opportunities
        ↓
StrategicComparisonPolicy
        ↓
unique winner ─────────────────→ selected
unresolved comparison ─────────→ ambiguous
```

The cycle result keeps the StrategicComparisonResult when a comparison policy
was invoked.

An ambiguous result is valid and expected when the available evidence does not
justify a unique winner.

## Comparison safety

The policy must not compare values only because they are both numeric.

The following values are not automatically comparable:

- different ETA targets;
- different efficiency units;
- different time horizons;
- different strategic objectives;
- domain-specific expected values with unrelated semantics.

Stable ordering may be used for output and diagnostics, but never as a
selection fallback.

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
