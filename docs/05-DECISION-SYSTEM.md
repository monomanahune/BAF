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

## Bootstrap runtime decisions

Bootstrap decisions answer which minimum runtime capability can safely run now and when control may move to the full Autopilot. They are deployment/runtime decisions, not long-term strategy.

Stage resolution uses immutable observations and explicit stage requirements. Initial stage families may include `minimal-observation`, `network-expansion`, `lightweight-execution`, `autopilot-readiness` and `handoff`. The exact set is configuration, not hidden control flow.

A stage advances only when its completion conditions are satisfied. Bootstrap planning is cycle-scoped and does not invoke the StrategicDecisionEngine. Ambiguity stops mutation for that cycle.

---

## Early-game runtime decisions

Early-game runtime decisions answer:

```text
Which existing tactical capabilities can be used now to maximize safe progress
toward normal runtime maturity?
```

They do not answer:

```text
Which long-term investment should be purchased?
```

The maturity profile is resolved from explicit capability facts.

The profile adapts tactical policy, target mode and allowed execution
components.

The first implementation may distinguish XP-oriented, money-oriented and
balanced target policies, but the active choice must be explicit profile
configuration.

Distributed deployment must use deterministic host and target ordering.

A target change occurs only when:

- the previous target is no longer valid;
- the configured target policy changes;
- or a new target exceeds an explicit measurable improvement threshold.

Early-game runtime decisions are continuously recomputed and remain tactical.

## Functional progression-cycle decisions

The long-term goal may remain `complete-bitnode`, but the active operational
objective must follow the current repeatable progression cycle.

Initial resolution order is based on explicit prerequisites:

```text
missing required access capability
→ acquire access capability

relevant faction not joined
→ acquire faction access

required faction reputation insufficient
→ increase faction reputation

configured augmentation portfolio incomplete
→ acquire augmentations

portfolio sufficiently acquired but reset not justified
→ continue productive money/XP progression

reset justified and installation safe
→ install augmentations and restart

post-reset runtime not productive
→ recover productive runtime

all configured repeatable progression complete
→ advance toward final BitNode milestones
```

This is prerequisite progression, not a weighted global score.

Daedalus may remain visible as a future milestone, but it must not be reported
as the immediate bottleneck when an earlier configured augmentation or faction
phase is active.

## Target and execution-mode decision

Tactical optimization selects target and execution mode together.

The decision evaluates at least:

- current target money and security state;
- preparation work required;
- available runtime capability;
- distributed RAM actually usable;
- expected money or XP throughput;
- execution duration and stability;
- current tactical purpose.

Selection flow:

```text
no richer engine affordable
→ lightweight fallback

target not prepared and preparation affordable
→ prepare

money purpose and normal money engine affordable
→ money engine

XP purpose and XP engine affordable
→ XP engine

batch prerequisites and RAM satisfied
→ atomic batch
```

A fallback loop must not remain selected merely because it is already running.

For a batch-capable money decision, one selected primary target does not imply
that residual money RAM may be discarded. Prepared candidates are converted to
independently capped batch-capacity facts and compared lexicographically by:

1. expected money per GB-second;
2. expected money per second per group;
3. smaller complete-batch RAM;
4. stable hostname.

The best target is filled only to its own safe simultaneous-hack limit. The
same global RAM budget then flows to the next candidate. The complete
multi-target request set must fit one atomic distributed execution plan.

Unprepared candidates do not receive batches. At most one deterministic
candidate may receive residual preparation work in the current cycle. A final
per-host fragment that remains genuinely free is recyclable into XP until the
next money cycle boundary.
Temporary target state observed while one-shot money workers remain active does
not replace the in-flight tactical decision.

## Strategic runtime scheduling

Strategic reasoning is slower-lived than tactical execution. Autopilot does not
invoke it unconditionally on every loop.

A dedicated scheduler answers whether an advisory cycle is due from explicit
cadence, last-attempt state, retry delay and current time. It does not inspect
opportunity content.

A dedicated assembler then builds immutable inputs and distinguishes available,
unavailable, partial, stale and failed observations. Unknown required facts
prevent invocation rather than becoming defaults.

The coordinator invokes the existing StrategicAdvisoryCycle unchanged. The
first integration supplies no automatic readiness snapshot by default, so a
selected decision normally ends as `readiness-not-evaluated`.

Strategic advisory failure is non-fatal to the tactical loop.

## Strategic runtime diagnostic history

History answers what advisory results were produced over time and how observable
runtime strategic state changed. It never answers which past decision should be
reused now.

The store appends completed StrategicRuntimeCycleRecords and applies an explicit
bounded retention policy. Historical records never replace fresh observations.
The analyzer may derive factual transitions, counts and durations only.

Corrupted or unavailable persistence is reported and isolated from the tactical
loop.

## Strategic runtime readiness

Runtime readiness asks whether the selected decision is still fresh, aligned,
affordable and explicitly unblocked. It does not approve or execute it.

Readiness runs only after exactly one selected decision. Unknown, stale or
unavailable facts prevent `ready`. The existing readiness evaluator remains
authoritative, and repeated `ready` history never implies approval.

## Controlled strategic runtime approval and execution

Runtime approval answers:

```text
May this exact ready Infrastructure decision proceed through the existing
gateway under the configured safety policy?
```

It does not answer:

```text
Which decision should be selected?
```

The policy is evaluated only after readiness is exactly `ready`.

The initial policy is lexically and structurally explicit, not score-based.

It may authorize only preconfigured Infrastructure opportunity kinds and
enforces cost, reserve, freshness, cooldown, attempt-count and dry-run
constraints.

Approval status is independent from readiness.

A ready decision may still be rejected.

After approval, the existing StrategicExecutionGateway validates traceability
and creates the handoff.

The existing InfrastructureStrategicExecutionAdapter and
PurchasedServerExecutor remain responsible for domain plan resolution and final
pre-mutation validation.

No automatic retry occurs after failed or partial mutation in v1.

Execution failure is non-fatal to the tactical loop.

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

## Augmentation observation

The augmentation strategic domain begins with a factual observation boundary.

```text
Bitburner augmentation state
        ↓
AugmentationRepository
        ↓
AugmentationObserver
        ↓
AugmentationObservationResult
        ↓
AugmentationSnapshot
```

This first increment answers only:

```text
Which augmentation facts are currently observable?
```

It does not answer:

```text
Which augmentations should be bought?
In which order should they be bought?
Should they be installed now?
Should the current run be reset?
```

The snapshot preserves ownership, faction offers, prices, reputation
requirements and prerequisites when those facts are accessible.

Missing Singularity access or unavailable augmentation facts produce explicit
partial or unavailable diagnostics. Unknown information is never interpreted
as zero, false or satisfied.

Repeatable augmentation ownership is represented with multiplicity or an
observable level, not as a simple owned/not-owned flag.

Observation remains domain-specific and is not yet a
StrategicOpportunityEvaluator. Purchase planning is the next independent
increment.

### Observation implementation algorithm

The v1 observer follows a deterministic factual assembly sequence:

```text
Read capability-bearing augmentation facts
        ↓
Preserve every read outcome
        ↓
Build ownership multisets
        ↓
Derive purchased-but-not-installed multiset when possible
        ↓
Collect joined-faction offers
        ↓
Collect observable augmentation metadata
        ↓
Normalize by augmentation name
        ↓
Sort all non-semantic collections
        ↓
Aggregate complete | partial | unavailable | failed
```

The sequence is an assembly order, not a priority rule.

A failed metadata read for one augmentation does not erase other reliable facts
about that augmentation. It produces a partial result when the remaining facts
are sufficient to build a valid snapshot.

The observer must fail the complete observation only when:

- core ownership or offer data is internally inconsistent;
- normalization invariants are violated;
- an unexpected failure prevents construction of a trustworthy snapshot.

Diagnostic output must make the difference between these cases visible:

- observed empty data;
- inaccessible data;
- failed data;
- absent optional metadata.

The diagnostic tool is read-only and must print enough information to inspect
status, capability availability, ownership multiplicity, faction offers,
unknown metadata, warnings and errors.

## Augmentation purchase planning

Augmentation purchase planning answers:

```text
Given this explicit target set, what valid purchase sequence can currently be
constructed?
```

It does not answer:

```text
Which target set should BAF pursue?
```

Planning pipeline:

```text
Immutable AugmentationSnapshot
        ↓
Explicit targets and budget
        ↓
Validate observations and request
        ↓
Remove already satisfied ownership
        ↓
Expand prerequisite closure
        ↓
Validate faction offer and reputation eligibility
        ↓
Construct valid dependency order
        ↓
Project sequential purchase prices
        ↓
Apply spendable budget
        ↓
AugmentationPurchasePlanningResult
```

The planner must treat prerequisite ordering as a dependency problem.

A prerequisite must appear before every dependent augmentation that still
needs to be purchased.

A prerequisite cycle is invalid.

The planner must not silently omit a prerequisite because it is unaffordable,
unavailable or blocked. The corresponding target remains explicitly blocked or
unaffordable.

### Target ownership

The caller supplies explicit targets.

The planner calculates the unsatisfied requested multiplicity from installed
and purchased-but-not-installed ownership.

Already purchased but not installed augmentations count as owned for purchase
planning.

### Faction assignment

A projected purchase must identify one joined faction that was observed to
offer the augmentation.

A faction is currently eligible only when the relevant reputation observation
is available and satisfies the observed requirement.

Unknown faction reputation does not imply eligibility.

When several factions are equally eligible, the planner applies a documented
stable tie-break such as faction name ordering. This is deterministic
normalization, not strategic faction selection.

### Sequential pricing

Augmentation purchases change the prices of later purchases.

The planner must project the sequence using an explicit AugmentationPricingModel.

The pricing rule and initial purchase count assumptions must be visible in the
request, configuration or game-derived context and covered by tests.

A plan calculated from independent base prices without sequential escalation is
not valid.

### Budget result

The planner first computes a structurally valid complete sequence.

It then distinguishes:

- executable within spendable budget;
- structurally valid but unaffordable;
- blocked by eligibility or missing prerequisites;
- partially planable because of unknown observations;
- invalid input.

It must not greedily return a smaller unrelated subset and present it as
satisfying the original target request.

## Augmentation strategic opportunity evaluation

The evaluator answers:

```text
Does this explicit augmentation target portfolio represent a current
executable or theoretical strategic opportunity?
```

It does not discover or rank portfolios.

Pipeline:

```text
StrategicEvaluationContext
        +
AugmentationSnapshot
        +
Explicit AugmentationTargetPortfolio
        ↓
Validate goal and objective alignment
        ↓
Build planning request from current money and reserve
        ↓
Invoke AugmentationPurchasePlanner
        ↓
Map result to StrategicEvaluationResult
```

`planned` becomes one executable opportunity. A complete `unaffordable` plan
may become one theoretical opportunity. `nothing-to-plan`, `blocked` and
`partial` produce no opportunity. `invalid` and `failed` preserve evaluation
failure diagnostics.

Opportunity cost equals total projected plan cost. StrategicClass and objective
alignment come only from the explicit portfolio.

The evaluator must not use augmentation count as a score, invent ROI or ETA,
assign `required` implicitly, or perform cross-domain comparison.

The first version processes exactly one portfolio per evaluation.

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

In current runtime policy, final BitNode execution is detected when
WorldDaemon becomes visible in the network graph. That concrete observation
allows the tactical policy to shift strongly toward hacking XP, while earlier
augmentation progression cycles remain protected from premature WorldDaemon
priority.


## Strategic execution readiness

A selected StrategicDecision answers:

```text
Which opportunity is currently preferred?
```

It does not answer:

```text
Is the decision still safe and appropriate to execute now?
```

Strategic Execution Readiness introduces a separate advisory step after
selection:

```text
StrategicDecisionCycleResult
        ↓
Selected StrategicDecision
        ↓
Fresh StrategicExecutionReadinessSnapshot
        ↓
StrategicExecutionReadinessEvaluator
        ↓
ready | waiting | blocked | stale | invalid
```

This step must not rerun opportunity comparison or replace the selected
decision.

The first evaluator uses only shared explicit facts:

1. validate that the decision cycle selected one decision;
2. validate decision and opportunity traceability;
3. validate snapshot identity, goal and objective consistency;
4. validate decision freshness;
5. recompute the current spendable budget;
6. validate current affordability;
7. aggregate explicit readiness conditions.

Readiness status precedence is:

```text
invalid
> stale
> blocked
> waiting
> ready
```

Examples:

- a changed active objective makes the assessment `invalid`;
- an expired decision makes it `stale`;
- insufficient spendable money makes it `blocked`;
- an explicit cooldown condition makes it `waiting`;
- missing or unknown required evidence makes it `blocked`;
- only a fully valid, fresh, affordable decision with all conditions satisfied
  becomes `ready`.

A readiness snapshot is immutable and supplied explicitly in v1.
The evaluator does not read repositories or game state itself.

The first implementation is exposed only through tests and a diagnostic tool.
It is not integrated into the autopilot.

## Readiness and executor validation

Strategic readiness and executor validation are different boundaries.

Readiness answers:

```text
May this selected decision move toward execution?
```

Executor validation answers:

```text
Can this exact domain plan still be applied safely immediately before mutation?
```

Therefore a `ready` result:

- remains advisory;
- does not authorize execution by itself;
- does not bypass plan validation;
- does not remove dry-run or reserve checks;
- may become obsolete before an executor runs.


## Strategic advisory cycle

The StrategicAdvisoryCycle assembles the existing advisory stages into one
traceable diagnostic flow.

```text
StrategicGoal
        ↓
StrategicObjectiveCycle
        ↓
objective selected?
    no ─────────────→ stop and preserve objective result
        ↓ yes
StrategicDecisionEngine
        ↓
decision selected?
    no ─────────────→ stop and preserve decision result
        ↓ yes
readiness snapshot supplied?
    no ─────────────→ readiness-not-evaluated
        ↓ yes
StrategicExecutionReadinessEvaluator
        ↓
ready | not-ready
```

The coordinator adds no strategic rule.

It must not:

- produce objective candidates;
- resolve objectives;
- evaluate or compare opportunities;
- reconstruct a StrategicDecision;
- infer readiness conditions;
- query repositories;
- invoke planners, managers, engines or executors;
- modify tactical policy.

Each nested component remains the sole authority for its own result.

The advisory cycle only:

- validates the presence of the input required by each next stage;
- invokes stages in the defined order;
- short-circuits deterministically;
- preserves nested results, warnings and failures;
- reports where and why the complete advisory flow stopped.

The first version is diagnostic-only and remains isolated from the autopilot.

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

## Infrastructure strategic execution adapter

The first concrete strategic execution adapter belongs to the infrastructure
domain.

```text
Approved StrategicExecutionHandoff
        ↓
InfrastructureStrategicExecutionAdapter
        ↓
PurchasedServerExecutor
        ↓
StrategicExecutionResult
```

The adapter is an anti-corruption boundary between generic strategic contracts
and the existing purchased-server execution subsystem.

It resolves and validates the exact plan already selected through the source
opportunity. It must not produce a new plan or reconsider the strategic
selection.

The generic StrategicExecutionResult provides shared traceability and a common
summary status. The complete PurchasedServerExecutionResult remains attached as
typed domain data and remains authoritative for action-level diagnostics.

Execution remains manually triggered in v1. The autopilot does not invoke the
gateway, adapter or PurchasedServerExecutor.

## Functional recovery delivery order

Autopilot Functional Recovery remains one end-to-end milestone, but its
implementation decisions are validated in this order:

1. make tactical execution productive;
2. acquire access capabilities and expand usable rooted RAM;
3. satisfy the next explicit hacking prerequisite when required, progress
   factions and purchase one explicit augmentation portfolio;
4. assess reset value, install safely and resume productive execution.

This order is a dependency rule, not a weighted priority system.

Within Slice 3, RunProgressionCycle selects exactly one current phase from:

```text
hacking-training
→ faction-access
→ faction-reputation
→ augmentation-acquisition
```

The training planner does not select the phase. It receives an explicit
hacking-level prerequisite and decides only the next applicable training
action. A coordinated money-target requirement may supply that prerequisite,
but measured low income alone must not create an undocumented target level.
Faction work must not replace an applicable training phase, and training must
not replace an already applicable higher-priority faction action.

A slice is complete only when its runtime outcome is observable in a real run.
Tests and diagnostic scenarios alone do not satisfy the slice gate.

### Current BitNode mechanics

The current BitNode may contain a high-value unique mechanic. During Functional
Recovery, that mechanic must be classified as one of:

- `non-blocking domain debt`: the generic recovery loop can be validated
  without automating it;
- `validation blocker`: the mechanic prevents a required recovery outcome and
  must be addressed through an explicit architectural decision;
- `next-domain candidate`: evidence suggests it should be considered after
  Functional Recovery completes.

Classification must be supported by run evidence. It must not be inferred only
from the BitNode identifier.

For the current BN2 run, Gang starts as `non-blocking domain debt` and a
possible `next-domain candidate`. No Gang-specific heuristic belongs in
RunProgressionCycle, target selection, faction progression or augmentation
planning during Slice 1.
