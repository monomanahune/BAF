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

Reserved placeholder for a possible generic action abstraction.

It is not currently used by the strategic decision system.

A StrategicDecision is advisory and must not be treated as an executable
action.

## AugmentationObservation

Represents one factual augmentation as observed from the game.

Typical fields include:

- augmentation name;
- factions currently known to offer it;
- current price, when observable;
- faction reputation requirement, when observable;
- declared prerequisite augmentation names;
- installed ownership count;
- purchased but not installed ownership count;
- repeatable status or observable level information;
- source capability and observation warnings.

The model contains observations only.

It must not contain a desirability score, purchase priority, target flag,
affordability decision, planned order or reset recommendation.

Unknown values remain explicitly absent or unknown.

For repeatable augmentations, ownership multiplicity must be preserved rather
than collapsed into a boolean.

## AugmentationSnapshot

Represents the immutable factual augmentation state captured at one instant.

Typical information includes:

- observation timestamp;
- installed augmentation ownership, preserving multiplicity;
- purchased but not installed augmentation ownership, preserving multiplicity;
- joined factions used as observation sources;
- visible faction augmentation offers;
- normalized AugmentationObservations;
- capability availability;
- snapshot warnings.

The snapshot is deterministic for identical repository observations.
Collections use stable ordering for reproducible diagnostics and tests.

The snapshot must not:

- choose augmentation objectives;
- define a target augmentation portfolio;
- compute a purchase plan;
- decide whether an augmentation is strategically useful;
- decide whether money or reputation is sufficient;
- determine installation or reset readiness;
- perform any game mutation.

## AugmentationObservationResult

Represents the complete outcome of one augmentation observation pass.

Typical fields include:

- observation status;
- observation timestamp;
- produced AugmentationSnapshot, when available;
- repository capability status;
- warnings;
- errors;
- human-readable explanation.

Supported statuses are:

- `complete`;
- `partial`;
- `unavailable`;
- `failed`.

A partial result preserves all reliable facts that were successfully observed.
An unavailable result reports that the required game capability cannot be used.
A failed result represents an unexpected observation failure.

Neither partial nor unavailable observations may be completed with synthetic
values.

## AugmentationRepository

Represents the read-only boundary used to obtain augmentation facts from
Bitburner.

The repository may read:

- installed and purchased augmentations;
- joined factions;
- faction augmentation offers;
- augmentation prices;
- faction reputation requirements;
- augmentation prerequisites;
- other directly observable metadata required by the snapshot.

The repository:

- performs no purchases, installations or resets;
- contains no ranking, planning or strategic policy;
- reports inaccessible APIs and missing observations explicitly;
- must not invent fallback values;
- may use script-scoped caching under the existing repository convention.

## AugmentationObserver

Represents the domain component that coordinates augmentation repository reads
and assembles one AugmentationObservationResult.

The observer:

- consumes an AugmentationRepository;
- combines directly observed ownership, offers and metadata;
- preserves unknown and unavailable facts;
- normalizes duplicate factual records without losing ownership multiplicity;
- applies deterministic ordering;
- returns complete diagnostics;
- performs no execution.

The observer must not:

- select a target augmentation set;
- calculate purchase order;
- evaluate strategic opportunity;
- invoke a purchase planner;
- buy or install augmentations;
- trigger or recommend a reset;
- resolve a StrategicObjective.

## AugmentationCapabilityObservation

Represents whether one augmentation-related fact can be observed.

Typical information includes:

- capability or read identifier;
- status;
- optional diagnostic explanation;
- optional error information.

Supported statuses are:

- `available`;
- `unavailable`;
- `failed`.

`unavailable` represents an expected inaccessible capability, such as a missing
required Bitburner API.

`failed` represents an unexpected error while attempting a supported read.

Capability status is factual metadata. The observer must not infer that an
unavailable collection is empty or that an unavailable numeric value is zero.

## AugmentationOwnershipObservation

Represents ownership multiplicity for one augmentation.

Typical fields include:

- augmentation name;
- installed count;
- purchased-but-not-installed count;
- optional repeatable or level metadata when directly observable.

Counts must be non-negative integers.

Purchased-but-not-installed ownership is derived only when both installed
ownership and all-owned-including-purchases observations are available. It is
calculated as a multiset difference by augmentation name.

An inconsistent negative difference is a structural observation failure and
must not be silently clamped to zero.

## Augmentation repository read result

Each logical repository read must distinguish:

- a successfully observed value;
- an unavailable capability;
- an unexpected read failure.

A successful empty collection means that the collection was observed and is
empty.

It is not equivalent to an unavailable collection.

The exact shared repository result type may reuse an existing core convention
when that convention already preserves these three states. No new generic
result abstraction should be introduced solely for Augmentations.

## Augmentation snapshot completeness

A snapshot may be produced from partial information.

For every augmentation record:

- known fields contain directly observed or mechanically normalized facts;
- unknown fields remain absent;
- offering factions are the stable union of successfully observed faction
  offers;
- prerequisites are normalized and sorted only when observed;
- ownership multiplicity is retained separately from offer metadata.

The observer must not fabricate augmentation records solely because a metadata
read was attempted. An augmentation enters the normalized set only when it was
observed in ownership, a faction offer, or another successfully observed
authoritative collection.

## AugmentationPurchaseTarget

Represents one augmentation explicitly requested by the planning caller.

Typical fields include:

- augmentation name;
- requested final ownership count or requested additional count;
- whether prerequisite expansion is allowed;
- optional acceptable offering factions;
- optional target identifier used for diagnostics.

The target expresses caller intent only.

It must not contain a strategic score or hidden priority.

For non-repeatable augmentations, requests above one effective owned copy are
invalid.

For repeatable augmentations, requested multiplicity must be explicit.

## AugmentationPurchasePlanningRequest

Represents immutable input to one planning pass.

Typical information includes:

- observation snapshot identifier or timestamp;
- explicit purchase targets;
- available money;
- configured financial reserve;
- explicit sequential pricing configuration;
- deterministic planning options.

The spendable budget is:

```text
max(0, available money - financial reserve)
```

The request must not contain mutable game state.

## AugmentationProjectedPurchase

Represents one ordered advisory purchase step.

Typical fields include:

- sequence index;
- augmentation name;
- selected offering faction;
- base observed price;
- projected purchase price;
- required faction reputation;
- prerequisite relationship;
- ownership count before and after the step;
- explanation.

A projected purchase is not an execution command.

## AugmentationPurchasePlan

Represents one immutable deterministic advisory plan.

Typical fields include:

- plan identifier;
- source snapshot timestamp;
- requested targets;
- expanded prerequisite closure;
- spendable budget;
- total projected cost;
- projected remaining budget;
- ordered projected purchases;
- targets satisfied before planning;
- targets satisfied by the plan;
- blocked targets;
- warnings;
- explanation.

The plan must preserve traceability from every projected purchase to one
explicit target or prerequisite.

The plan must not contain installation or reset actions.

## AugmentationPurchasePlanningResult

Represents the complete outcome of one planning pass.

Supported statuses are:

- `planned`;
- `nothing-to-plan`;
- `blocked`;
- `unaffordable`;
- `partial`;
- `invalid`;
- `failed`.

Semantics:

- `planned`: one valid executable plan fits the spendable budget;
- `nothing-to-plan`: every requested target is already satisfied;
- `blocked`: the target closure is known but current faction membership,
  reputation or prerequisite availability prevents a valid current plan;
- `unaffordable`: a structurally valid sequence exists but exceeds the
  spendable budget;
- `partial`: reliable planning was possible for only part of the explicit
  target request because required observations remain unknown;
- `invalid`: the request or snapshot violates planning invariants;
- `failed`: an unexpected planning failure occurred.

The result preserves:

- the plan when one is available;
- blocked and unknown targets;
- affordability diagnostics;
- validation failures;
- warnings and errors;
- human-readable explanation.

## AugmentationPricingModel

Represents the domain rule used to project the price of sequential augmentation
purchases.

The model receives an observed base price and the number of prior purchases in
the projected sequence.

The first implementation must use an explicit configured or game-derived price
escalation rule. It must not silently hardcode a multiplier without making the
assumption visible and testable.

The pricing model performs no repository reads and no purchases.

## AugmentationPurchasePlanner

Represents the deterministic advisory component that converts one
AugmentationSnapshot and one AugmentationPurchasePlanningRequest into an
AugmentationPurchasePlanningResult.

The planner:

- consumes observations only;
- validates requested targets;
- subtracts already owned multiplicity;
- expands prerequisite closure;
- rejects prerequisite cycles;
- selects only joined factions observed to offer the augmentation;
- validates observed faction reputation requirements;
- calculates projected sequential prices;
- applies the spendable budget;
- produces stable ordering and full diagnostics;
- performs no mutation.

When several factions can supply the same augmentation with equivalent
eligibility, the planner uses an explicit deterministic tie-break rule for
reproducibility. This tie-break is local plan normalization and must not be
interpreted as strategic priority.

The planner must not choose the target set or evaluate global strategic value.

## AugmentationTargetPortfolio

Represents one explicit immutable augmentation target set supplied to the
evaluator.

Typical fields include:

- portfolio identifier, title and purpose;
- target augmentations and multiplicities;
- supported StrategicGoals;
- aligned StrategicObjectives;
- StrategicClass;
- optional explicit progression or typed comparison evidence;
- explanation.

The first evaluator version receives exactly one portfolio per evaluation.
Portfolio discovery, ranking and multi-portfolio selection are outside v1.

## AugmentationStrategicOpportunity

Represents an augmentation purchase plan through the shared
StrategicOpportunity model.

It preserves traceability to the portfolio, snapshot, planning request,
planning result and immutable plan.

Its cost is the plan total projected cost. StrategicClass and objective
alignment come only from the explicit portfolio.

Target count, prerequisite count and projected remaining budget may be exposed
as diagnostics, but must not become a synthetic expected-value score.

## AugmentationStrategicOpportunityEvaluator

Represents the domain-specific StrategicOpportunityEvaluator for augmentations.

It consumes one immutable snapshot, one explicit portfolio, the existing
planner, and explicit pricing/planning options.

Planner result mapping is:

```text
planned
→ one executable opportunity

unaffordable with a complete structurally valid plan
→ one theoretical opportunity

nothing-to-plan
→ no opportunity; portfolio already satisfied

blocked or partial
→ no opportunity; preserve diagnostics

invalid or failed
→ evaluation failure
```

It performs no execution and must not invent portfolios, ETA, ROI or comparison
values.

## BootstrapCapability

Represents one factual runtime capability relevant to startup. Supported states are `available`, `unavailable`, `unknown` and `failed`. A capability is an observation, not a priority.

## BootstrapObservation

Represents one immutable low-cost startup snapshot. It includes Home maximum/used/free RAM, configured reserve, discovered/rooted servers, available port-opening programs, bootstrap-managed processes, RAM costs of bootstrap scripts, full-Autopilot dependency and RAM readiness, capabilities, warnings and errors.

The observer must remain cheaper than the full runtime and preserve unknown facts.

## BootstrapStage

Represents one explicit declarative startup phase. Typical fields are identifier, explicit order, required capabilities, completion conditions, allowed operation kinds, maximum RAM budget, next stage, handoff eligibility and explanation.

A stage must not contain arbitrary executable callbacks or strategic policy.

## BootstrapStageResolution

Represents stage selection with statuses `selected`, `completed`, `blocked`, `ambiguous`, `invalid` and `failed`. Registration order must not be an undocumented fallback.

## BootstrapAction

Represents one explicit startup operation such as `discover-network`, `root-available-servers`, `deploy-lightweight-worker`, `start-lightweight-worker`, `stop-bootstrap-process`, `prepare-handoff` or `launch-autopilot`. Each action declares requirements, estimated RAM impact, target, execution component and reason.

## BootstrapExecutionPlan

Represents one immutable single-cycle RAM-bounded plan. It records the source observation, stage, available/reserved/maximum RAM, ordered actions, expected capability changes, skipped actions, warnings and explanation.

## BootstrapHandoffReadiness

Represents whether control may move to full Autopilot, with statuses `ready`, `waiting`, `blocked`, `stale` and `invalid`. It validates launch facts only.

## BootstrapHandoff

Represents one immutable one-way runtime transition request. It contains source cycle/stage, Autopilot entry script, required RAM, reserve, processes to stop, arguments and explanation.

## BootstrapCycleResult

Represents the complete outcome of one cycle. Summary statuses include `progressed`, `waiting`, `blocked`, `handoff-ready`, `handoff-completed`, `invalid` and `failed`.

## BootstrapRuntime

Represents the temporary pre-Autopilot coordinator. It observes, resolves one stage, builds one plan, invokes only allowed operations, evaluates handoff readiness and preserves diagnostics. It must not duplicate the full Autopilot decision pipeline.

## StrategicRuntimeSchedule

Represents explicit cadence configuration for advisory strategic evaluation.
Typical fields include minimum interval, first-cycle behavior, input freshness,
result reuse age and retry delay after failure. It is runtime configuration,
not strategic policy.

## StrategicRuntimeState

Represents immutable scheduling state between Autopilot cycles: last attempt,
last success, last cycle identifier and status, consecutive failures and next
eligible timestamp.

## StrategicRuntimeInputBundle

Represents the complete immutable input for one runtime advisory cycle. It
contains the explicit StrategicGoal, BitNodeProgressionSnapshot, shared
StrategicEvaluationContext facts, domain evaluator inputs, freshness and
capability diagnostics, warnings and errors.

In Advisory Cycle v1, readiness input is absent by default so a selected
StrategicDecision normally ends as `readiness-not-evaluated`.

The assembler observes and adapts facts only. It does not resolve objectives,
evaluate opportunities or choose decisions.

## StrategicRuntimeCycleRecord

Represents one complete runtime advisory attempt. Typical fields include cycle
identifier, attempt timestamp, scheduling decision, input bundle,
StrategicAdvisoryCycleResult, elapsed time, warnings, errors and explanation.

Supported statuses include `not-due`, `input-unavailable`, `completed`,
`completed-without-decision`, `ambiguous` and `failed`.

The record preserves nested strategic statuses without flattening them.

## StrategicRuntimeScheduler

Deterministically decides whether a strategic advisory attempt is due from
explicit schedule, current time and StrategicRuntimeState. It performs no
observation, evaluation or execution.

## StrategicRuntimeInputAssembler

Builds one StrategicRuntimeInputBundle from current read-only observations. It
preserves unavailable and stale facts and never invokes strategic cycles.

## StrategicRuntimeCoordinator

The integration component invoked by Autopilot. It checks cadence, assembles
inputs, invokes the existing StrategicAdvisoryCycle, isolates failures and
returns a StrategicRuntimeCycleRecord. It performs no strategic execution.

## StrategicRuntimeHistoryPolicy

Represents explicit retention rules for strategic runtime diagnostics. Typical
fields include maximum record count, optional maximum age, retention of
`not-due` records, repeated-record compaction policy, persistence mode and
explanation. Retention must not depend on opportunity desirability.

## StrategicRuntimeHistoryEntry

Represents one immutable stored entry containing a monotonic sequence number,
append timestamp, original StrategicRuntimeCycleRecord, deterministic
fingerprint, optional transition summary and warnings.

## StrategicRuntimeHistorySnapshot

Represents one immutable ordered view of retained history, including retention
policy, oldest/newest sequence, retained count, dropped count, entries,
integrity diagnostics and explanation.

## StrategicRuntimeTransition

Represents one factual transition between adjacent retained records, such as
scheduling state, input status, objective, decision, selected opportunity,
ambiguity or failure recovery. It is diagnostic only.

## StrategicRuntimeHistoryStore

Appends immutable records, assigns monotonic sequence numbers, applies explicit
retention, returns immutable snapshots and reports malformed persisted data. It
performs no strategic reasoning.

## StrategicRuntimeHistoryAnalyzer

Purely derives deterministic summaries and transitions from one history
snapshot. It must not predict future decisions, infer ROI or alter runtime
state.

## StrategicRuntimeReadinessAssemblyResult

Represents the result of building one runtime readiness snapshot. Supported
statuses are `complete`, `partial`, `unavailable`, `stale`, `invalid` and
`failed`. It preserves source cycle/decision identity, capability and freshness
diagnostics, warnings, errors and the snapshot when available.

A partial or stale assembly must not be treated as complete.

## StrategicRuntimeReadinessRecord

Represents one runtime readiness attempt. It preserves the source runtime cycle,
selected decision, assembly result, nested StrategicExecutionReadinessResult,
elapsed time, warnings, errors and explanation.

Summary statuses are `not-applicable`, `input-unavailable`, `evaluated-ready`,
`evaluated-not-ready`, `stale`, `invalid` and `failed`.

## StrategicRuntimeReadinessInputAssembler

Builds one fresh immutable StrategicExecutionReadinessSnapshot from explicit
read-only observations. It performs no selection, approval or execution.

## StrategicRuntimeReadinessCoordinator

Invokes runtime readiness only after exactly one selected decision, delegates
evaluation to the existing readiness evaluator, preserves all diagnostics and
performs no approval or execution.

## StrategicRuntimeApprovalPolicy

Represents explicit immutable rules controlling whether one runtime-ready
StrategicDecision may receive automatic approval.

Typical fields include:

- policy identifier and version;
- enabled flag;
- allowed strategic domain;
- allowed opportunity or decision kinds;
- dry-run-only flag;
- maximum absolute cost;
- maximum spendable-budget ratio;
- required minimum remaining reserve;
- optional minimum measurable impact;
- execution cooldown;
- maximum readiness age;
- maximum approval lifetime;
- maximum attempts per decision;
- explanation.

The first policy supports Infrastructure only.

It must not infer authorization from titles, identifiers, history frequency or
free text.

## StrategicRuntimeApprovalDecision

Represents the result of evaluating one ready runtime decision against one
explicit approval policy.

Supported statuses include:

- `approved`;
- `rejected`;
- `not-applicable`;
- `disabled`;
- `stale`;
- `invalid`;
- `failed`.

Typical fields include:

- approval decision identifier;
- policy identifier and version;
- source runtime cycle and readiness record identifiers;
- selected decision and opportunity identifiers;
- evaluated safeguards;
- produced StrategicExecutionApproval, when approved;
- rejection reasons;
- warnings;
- errors;
- explanation.

An approval decision is not an execution result.

## StrategicRuntimeExecutionAttempt

Represents one immutable request to process one approved Infrastructure
handoff.

Typical fields include:

- attempt identifier;
- source readiness and approval identifiers;
- handoff identifier;
- domain;
- dry-run mode;
- execution options;
- attempt timestamp;
- explanation.

The request must not contain a recalculated domain plan.

## StrategicRuntimeExecutionRecord

Represents the complete runtime outcome of one controlled strategic execution
attempt.

Typical fields include:

- runtime execution record identifier;
- source strategic cycle identifier;
- readiness record;
- approval decision;
- StrategicExecutionHandoffResult;
- StrategicExecutionResult when an adapter was invoked;
- runtime summary status;
- elapsed time;
- warnings;
- errors;
- explanation.

Supported summary statuses include:

- `not-applicable`;
- `not-approved`;
- `handoff-rejected`;
- `dry-run`;
- `completed`;
- `partially-completed`;
- `failed`;
- `stale`;
- `invalid`.

Nested gateway, adapter and domain execution results remain authoritative.

## StrategicRuntimeExecutionCoordinator

Represents the runtime coordinator that:

- validates one ready runtime readiness record;
- invokes StrategicRuntimeApprovalPolicy;
- passes explicit approval to StrategicExecutionGateway;
- routes one approved Infrastructure handoff to the existing
  InfrastructureStrategicExecutionAdapter;
- preserves all nested diagnostics;
- prevents duplicate attempts for the same decision and opportunity;
- performs no planning and no strategic selection.

## EarlyGameCapabilityObservation

Represents one immutable observation of runtime capability after Bootstrap
handoff.

Typical fields include:

- observation timestamp;
- Home maximum, used, free and reserved RAM;
- total discovered, rooted and rootable server counts;
- total external rooted RAM and currently free rooted RAM;
- available port-opening programs;
- current hacking level;
- currently hackable targets;
- RAM cost and availability of lightweight and normal runtime components;
- active managed worker processes;
- current execution target;
- warnings and errors.

The observation contains facts only.

## EarlyGameRuntimeProfile

Represents one explicit runtime maturity configuration.

Typical fields include:

- profile identifier;
- deterministic order;
- required capabilities;
- minimum Home RAM;
- minimum external rooted RAM;
- allowed worker kinds;
- allowed manager/engine capabilities;
- target policy identifier;
- Home reserve;
- redeployment threshold;
- completion conditions;
- next profile;
- explanation.

Profiles do not select strategic goals.

## EarlyGameRuntimeProfileResolution

Represents deterministic profile selection.

Supported statuses include:

- `selected`;
- `normal-runtime`;
- `blocked`;
- `ambiguous`;
- `invalid`;
- `failed`.

Registration order must not be used as an undocumented tie-break.

## EarlyGameTargetPolicy

Represents the explicit tactical target policy used during one early-game
profile.

The first version may support:

- `xp`;
- `money`;
- `balanced`.

The policy consumes existing targeting observations and returns one
deterministic target result.

It must not use a hidden weighted global score.

## EarlyGameDeploymentPlan

Represents one immutable single-cycle deployment plan across eligible rooted
hosts.

Typical fields include:

- plan identifier;
- source observation timestamp;
- active runtime profile;
- selected target;
- worker script and arguments;
- eligible hosts;
- reserved Home RAM;
- per-host available RAM;
- per-host thread allocation;
- total planned threads;
- skipped hosts and reasons;
- processes to stop or replace;
- expected runtime capability effect;
- warnings and explanation.

The plan must use all eligible rooted hosts subject to explicit reserve and
compatibility constraints.

## EarlyGameRuntimeCycleResult

Represents one complete early-game runtime cycle.

Typical fields include:

- cycle identifier;
- capability observation;
- profile resolution;
- target result;
- deployment plan;
- execution results;
- profile transition;
- warnings;
- errors;
- explanation.

Supported statuses include:

- `progressed`;
- `stable`;
- `waiting`;
- `blocked`;
- `normal-runtime-reached`;
- `invalid`;
- `failed`.

## EarlyGameRuntimeCoordinator

Represents the Autopilot-delegated coordinator active while the runtime profile
is not `normal-runtime`.

It:

- obtains a fresh capability observation;
- resolves one maturity profile;
- selects one target through an explicit policy;
- builds a deterministic distributed deployment plan;
- delegates rooting, cleanup, deployment and launch to existing components;
- records one immutable cycle result;
- returns control to the normal Autopilot loop.

It performs no strategic purchase or irreversible action.

## RuntimeCapabilitySet

Represents the immutable set of runtime capabilities currently affordable and
available to the Autopilot.

Typical capabilities include:

- distributed lightweight execution;
- target preparation;
- normal money execution;
- normal XP execution;
- atomic batching;
- strategic advisory runtime;
- Singularity observation;
- access-program acquisition;
- faction work;
- augmentation purchasing;
- augmentation installation and restart.

Each capability records availability, measured RAM cost, missing prerequisites
and explanation.

Capabilities are factual runtime affordances, not strategic priorities.

## TacticalExecutionMode

Represents the execution mechanism selected together with one target.

Supported initial modes may include:

- `lightweight-fallback`;
- `prepare`;
- `money-engine`;
- `xp-engine`;
- `batch`.

The selected mode must preserve its measured RAM requirement, target-state
requirements, expected throughput and explanation.

## TargetExecutionDecision

Represents one coordinated tactical decision containing:

- tactical purpose;
- selected target;
- selected execution mode;
- current target state;
- required preparation;
- expected money or XP throughput;
- RAM requirement and available allocation;
- candidate exclusions;
- deterministic explanation.

Target and execution mode must not be selected independently.

## MoneyTargetPortfolioPlan

Represents one immutable cycle-scoped expansion of a money
TargetExecutionDecision across multiple prepared targets.

It contains:

- deterministically ordered target entries;
- each target's exact batch shape and independent simultaneous-hack cap;
- expected money per second and money per GB-second;
- one optional secondary preparation candidate;
- explicit exclusions and explanation.

MoneyPortfolioAllocation records the groups and RAM actually admitted for one
target by the global atomic allocation. MoneyPortfolioExecutionResult records
the combined execution result, expected rate and residual per-host RAM budget.

The portfolio is tactical. It does not discover investments, change strategic
objectives or bypass TargetExecutionDecision.

## RunProgressionCycle

Represents the current repeatable progression cycle inside the long-term
BitNode goal.

Supported initial phases may include:

- `access-capability`;
- `faction-access`;
- `faction-reputation`;
- `augmentation-acquisition`;
- `reset-preparation`;
- `installation-and-restart`;
- `post-reset-recovery`;
- `final-bitnode-progression`.

The cycle is derived from explicit observations and configured augmentation
portfolio facts.

It prevents final milestones such as Daedalus or WorldDaemon from becoming the
operational objective before earlier repeatable progression phases are
satisfied.

## AccessProgramPlan

Represents an explicit deterministic plan for TOR and port-opening program
acquisition.

It contains observed ownership, missing items, prices, budget, reserve,
ordered purchases, blockers and explanation.

The plan must not purchase anything.

## FactionProgressionPlan

Represents one explicit current faction action, such as accepting an invitation
or performing one supported faction work type toward a configured reputation
target.

It preserves faction identity, target reputation, current reputation, work
type, expected gain when observable and blockers.

## AugmentationPurchaseExecutionResult

Represents the result of purchasing the exact sequence from one existing
AugmentationPurchasePlan.

It preserves completed, skipped and failed purchases, actual spend, plan
identity, reserve validation and complete diagnostics.

It does not install augmentations.

## AugmentationResetAssessment

Represents whether the current purchased augmentation set justifies an
installation reset.

Typical facts include:

- installed and purchased-but-not-installed augmentations;
- configured minimum portfolio completion;
- expected capability gain when explicitly available;
- current run age and progression rates;
- remaining affordable high-value targets;
- post-reset bootstrap readiness;
- blockers and explanation.

Supported statuses include:

- `continue-current-run`;
- `prepare-reset`;
- `ready-to-install`;
- `blocked`;
- `invalid`.

## AugmentationInstallationResult

Represents one guarded installation and restart attempt.

It records the exact purchased set, restart script, validation status and
mutation outcome.

It must never be produced from implicit approval or missing restart
configuration.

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

A StrategicOpportunity may also expose comparison metadata:

- strategic class;
- aligned strategic objectives;
- optional ETA impact;
- optional typed efficiency metrics.

Comparison metadata must be based on domain observations or explicit
configuration.

Unknown values must remain absent or unknown.

Opportunity titles, identifiers and domains must not be interpreted as implicit
priority rules.

## StrategicClass

Describes how an opportunity contributes to long-term progression.

Supported values are:

- `required`
- `progression`
- `investment`
- `optimization`
- `optional`

The default preference order is:

```text
required
> progression
> investment
> optimization
> optional
```

required must only be used when the active strategic objective cannot be
completed without the opportunity.

Strategic class is categorical and must not be converted into an arbitrary
numeric expected value.

## StrategicGoal

Represents the long-term outcome currently pursued by the framework.

Examples include:

- completing the current BitNode;
- reaching WorldDaemon;
- acquiring a target augmentation set;
- increasing execution capacity.

A StrategicGoal is longer-lived than a StrategicObjective.

The first implementation receives the goal explicitly. It does not select
goals automatically.

## StrategicObjective

Represents the current strategic milestone that guides opportunity evaluation
and comparison.

An objective must be associated with one StrategicGoal.

Examples include:

- increasing hacking level;
- acquiring a faction invitation;
- increasing faction reputation;
- acquiring augmentations;
- preparing an augmentation reset;
- reaching WorldDaemon;
- destroying WorldDaemon;
- increasing compute capacity;
- increasing money income.

The objective describes what should currently be advanced.

It does not describe the action used to advance it.

The StrategicComparisonPolicy consumes the active objective but does not select
or modify it.

## StrategicObjectiveCandidate

Represents one possible current objective.

Typical fields include:

- objective;
- linked strategic goal;
- candidate status;
- strategic necessity;
- prerequisites;
- relevant run states;
- blocking conditions;
- source;
- evidence;
- explanation.

Possible candidate statuses include:

- `eligible`
- `blocked`
- `completed`
- `not-applicable`

## StrategicObjectiveNecessity

Describes how strongly an objective contributes to the active strategic goal.

Supported values are:

- `mandatory`
- `progression`
- `supporting`
- `optional`

The preference order is:

```text
mandatory
> progression
> supporting
> optional
```

Necessity is categorical and must not be converted into an arbitrary weighted
score.

## StrategicObjectiveResolution

Represents the result of resolving an active objective.

Typical fields include:

- strategic goal;
- resolution status;
- all candidate objectives;
- eligible candidates;
- excluded candidates and reasons;
- selected objective, when one was selected;
- applied criteria;
- ambiguity reason;
- diagnostic explanation.

Possible statuses include:

- `selected`
- `no-objective`
- `ambiguous`
- `goal-completed`
- `resolution-failed`

The result is advisory and produces no side effects.

## StrategicObjectiveResolver

Represents the component responsible for selecting the current objective from
explicit objective candidates.

The resolver:

- receives one StrategicGoal;
- receives objective candidates;
- removes completed, blocked and non-applicable candidates;
- applies deterministic resolution criteria;
- returns a StrategicObjectiveResolution;
- may abstain when no unique objective can be justified;
- performs no opportunity evaluation;
- performs no execution.

The first resolver uses lexicographic resolution rather than a weighted score.

## BitNodeProgressionSnapshot

Represents the immutable factual state used to evaluate progression objectives
for the current BitNode.

Typical information may include:

- current BitNode identifier;
- current RunState;
- current hacking level;
- known progression thresholds;
- joined and invited factions;
- faction reputation;
- owned and purchased augmentations;
- augmentation installation readiness;
- WorldDaemon reachability;
- WorldDaemon root and backdoor state;
- current progression blockers;
- observation timestamp.

The snapshot contains observations only.

It must not select objectives or prescribe actions.

The first version may expose only the information required by supported
milestones.

Missing or inaccessible information must remain explicitly unknown.

## StrategicObjectiveCandidateSource

Represents a domain-specific component that produces
StrategicObjectiveCandidates.

A candidate source:

- receives an immutable domain snapshot and StrategicGoal;
- reports candidates supported by observable evidence;
- declares status, necessity, prerequisites and blocking conditions;
- returns deterministic results for identical inputs;
- does not resolve the final objective;
- does not produce StrategicOpportunities;
- performs no execution.

## BitNodeProgressionObjectiveAdvisor

Represents the first concrete StrategicObjectiveCandidateSource.

It translates a BitNodeProgressionSnapshot into candidates for the
`complete-bitnode` or `reach-world-daemon` strategic goals.

Supported initial objective families may include:

- `increase-hacking-level`;
- `acquire-faction-invitation`;
- `increase-faction-reputation`;
- `acquire-augmentations`;
- `prepare-augmentation-reset`;
- `reach-world-daemon`;
- `destroy-world-daemon`.

The advisor must distinguish:

- a candidate that is currently eligible;
- a candidate that is blocked by an unmet prerequisite;
- a candidate that is already completed;
- a candidate that is not applicable to the current snapshot or goal.

The advisor must attach factual evidence and a human-readable explanation to
every candidate.

It may declare explicit prerequisite relationships between candidates.

It must not choose which candidate wins.

The first implementation supports these milestone families when their required
facts are present:

- hacking level threshold;
- explicit faction invitation target;
- explicit faction reputation target;
- explicit target augmentation set;
- explicit augmentation reset readiness;
- WorldDaemon reachability;
- WorldDaemon destruction readiness.

Unknown required facts produce blocked candidates with evidence rather than
synthetic values.

The default WorldDaemon hacking milestone uses the observed
`worldDaemonRequiredHackingLevel` from the snapshot.
It must not rely on a fixed generic threshold.

Diagnostic progress tools resolve the hacking target in this order:

- an explicit user-provided target;
- the observed `w0r1d_d43m0n` hacking requirement, when visible;
- `3000 * BitNodeMultipliers.WorldDaemonDifficulty`, when multipliers are
  available before WorldDaemon is visible;
- a documented fallback target.

For WorldDaemon progression, reachability and hacking-level readiness are
parallel facts.
`reach-world-daemon` does not depend on the WorldDaemon backdoor hacking
requirement.
`destroy-world-daemon` depends on both reachability and the hacking milestone.
`backdoored=false` is the normal state before the final action and is not a
blocker.

## ProgressionMilestone

Represents one declarative milestone known by the progression advisor.

Typical fields include:

- milestone identifier;
- resulting StrategicObjective;
- supported StrategicGoals;
- completion predicate;
- eligibility predicate;
- blocking predicate;
- prerequisite milestone identifiers;
- default StrategicObjectiveNecessity;
- relevant RunStates;
- explanation template.

Milestones should be declarative where practical.

They must not contain execution commands.

The first implementation should define only milestones that can be evaluated
reliably from the available snapshot.

## HackingTrainingObservation

Represents one immutable observation used when the active
RunProgressionCycle is blocked by an explicit hacking-level prerequisite.

Typical fields include:

- current hacking level;
- exact target hacking level and its source;
- current player work;
- whether the current university action was started by BAF;
- current city;
- Singularity travel, university and stop-action capability;
- configured university, course and focus policy;
- Home money, financial reserve and configured training runway;
- measured tactical hacking-XP and money throughput;
- observation timestamp, warnings and errors.

The target level must come from an explicit current prerequisite such as the
active faction-access requirement, a coordinated economically relevant money
target requirement or a configured progression milestone. It must not be a
fixed universal level or a hidden score.

## HackingTrainingPlan

Represents one immutable, deterministic next action for supplemental hacking
training.

Supported outcomes include:

- `not-required`;
- `continue-course`;
- `travel-required`;
- `start-course`;
- `stop-course`;
- `distributed-xp-fallback`;
- `waiting-for-money`;
- `player-action-conflict`;
- `capability-unavailable`;
- `invalid-observation`.

The plan records the exact target and current levels, target source, intended
city, university, course, focus policy, expected next action, observed money,
reserve, required training runway, current player work and explanation.

One plan selects at most one player-action mutation. Travel and course start
therefore require separate complete observations and plans.

## HackingTrainingValidation

Represents immediate validation of the exact training plan before mutation.

Validation checks at least:

- plan freshness and identity;
- current hacking level and target applicability;
- current player work and BAF ownership of any action to stop;
- current city for a course-start plan;
- Singularity capability;
- money and reserve, including the configured training runway;
- exact university, course and focus configuration.

The validator never substitutes a different city, course, target level or
player action.

## HackingTrainingResult

Represents the real result of one validated training action.

It preserves the plan and validation identities, attempted mutation, player
work before and after, observed money, whether travel/course/stop was verified,
fallback reason, errors and explanation.

University training supplements rather than replaces distributed
`farm-xp.js`. It never launches, stops or reallocates tactical workers. A
faction-work handoff is allowed only after the training threshold is reached
or RunProgressionCycle selects a different explicit higher-priority phase.

## StrategicObjectiveCycleResult

Represents the complete result of one advisory objective cycle.

Typical fields include:

- cycle status;
- StrategicGoal;
- source identifier;
- input snapshot metadata;
- generated StrategicObjectiveCandidates;
- source diagnostics and warnings;
- StrategicObjectiveResolution;
- resolved StrategicEvaluationContext, when an objective was selected;
- cycle errors;
- human-readable explanation.

Possible statuses include:

- `selected`;
- `no-objective`;
- `ambiguous`;
- `goal-completed`;
- `source-failed`;
- `resolution-failed`.

The result preserves intermediate data for diagnostics.

It does not imply that opportunity evaluation or execution has occurred.

## StrategicObjectiveCycle

Represents the coordinator responsible for one advisory objective resolution
cycle.

The cycle:

- receives one explicit StrategicGoal;
- receives one immutable domain snapshot;
- invokes one configured StrategicObjectiveCandidateSource;
- passes the generated candidates to the StrategicObjectiveResolver;
- creates a new immutable StrategicEvaluationContext when an objective is
  selected;
- returns one StrategicObjectiveCycleResult;
- preserves source and resolution diagnostics;
- performs no opportunity evaluation;
- performs no execution.

The first implementation supports one candidate source per cycle.

Multi-source candidate aggregation is deferred until more than one real source
exists.

The cycle must not duplicate milestone rules or resolver logic.

## StrategicEtaImpact

Represents an estimated reduction of the time required to reach one specific
strategic objective or milestone.

Typical fields include:

- objective or milestone identifier;
- baseline ETA;
- projected ETA;
- estimated reduction;
- confidence or measurement source;
- explanation.

ETA impacts may only be compared when they refer to the same objective or
milestone.

Unsupported ETA values must not be invented.

## StrategicEfficiencyMetric

Represents a typed return-efficiency value.

Typical fields include:

- metric kind;
- value;
- unit;
- horizon;
- explanation.

Efficiency values may only be compared when their metric kind, unit and horizon
are compatible.

A generic untyped ROI number must not be used to compare unrelated strategic
domains.

## StrategicComparisonResult

Represents the result of comparing several executable strategic opportunities.

Typical fields include:

- comparison status;
- input opportunity count;
- eligible opportunity count;
- selected opportunity, when one was selected;
- candidates remaining after each comparison criterion;
- applied criteria;
- skipped criteria;
- ambiguity reason;
- diagnostic explanation.

Possible statuses include:

- `selected`
- `ambiguous`
- `no-eligible-opportunity`

A comparison result is advisory and has no side effects.

## StrategicComparisonPolicy

Represents a replaceable policy that compares executable strategic
opportunities.

The policy:

- receives executable opportunities and one immutable strategic evaluation
  context;
- applies deterministic comparison criteria;
- returns a StrategicComparisonResult;
- may abstain from selecting a winner;
- performs no execution;
- contains no domain-specific planning logic.

The first policy applies lexicographic comparison.

It does not calculate a weighted global score.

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

In the first StrategicDecisionEngine version, a StrategicDecision represents
an advisory selection derived from exactly one executable opportunity.

It must retain traceability to:

- the source opportunity;
- the strategic evaluation cycle;
- the evaluator domain;
- the original cost and expected impact;
- the explanation used during selection.

A selected strategic decision is not an execution command.

## StrategicOpportunityEvaluator

Represents a component that can expose opportunities to a future
StrategicDecisionEngine.

An evaluator observes one strategic domain and returns opportunities. It does
not execute actions.

## StrategicEvaluationResult

Represents the result returned by one strategic opportunity evaluator.

Typical fields include:

- strategic domain
- evaluation status
- executable opportunities
- theoretical opportunities
- skipped reason
- diagnostic explanation
- evaluation errors, when applicable

Executable and theoretical opportunities must remain separate.

An evaluator result may contain no opportunity when the domain has no useful
action under the current context.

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

A StrategicEvaluationContext may contain:

- the active StrategicGoal;
- the resolved StrategicObjective.

Objective resolution creates a new immutable evaluation context.

It must not mutate the context used to collect objective candidates.

The available investment budget must be interpreted as follows:

```text
spendable budget = available money - required financial reserve
```

Domain evaluators must pass the spendable budget, rather than the gross
available money, to their planners.

An evaluator may expose an unaffordable opportunity for diagnostic purposes,
but it must clearly distinguish it from the best executable opportunity under
the current reserve constraint.

## StrategicDecisionCycleResult

Represents the complete outcome of one strategic decision cycle.

Typical fields include:

- cycle status
- evaluation timestamp
- evaluation context
- collected evaluator results
- executable opportunity count
- comparison result, when several executable opportunities were compared
- selected decision, when one was selected
- diagnostic explanation
- ambiguity reasons
- evaluation errors

Possible cycle statuses include:

- `selected`
- `no-opportunity`
- `ambiguous`
- `evaluation-failed`

A cycle result is advisory only.

It does not imply that any strategic action was approved or executed.

## StrategicDecisionEngine

Represents the component responsible for coordinating one strategic evaluation
cycle and producing a StrategicDecisionCycleResult.

The engine:

- receives one immutable StrategicEvaluationContext;
- invokes registered StrategicOpportunityEvaluators;
- collects their evaluation results;
- considers only executable opportunities for selection;
- preserves theoretical opportunities for diagnostics;
- produces no side effects;
- performs no execution.

The first implementation does not calculate a global strategic score.

Its deterministic selection flow is:

```text
0 executable opportunities:
    return no-opportunity

1 executable opportunity:
    create one advisory StrategicDecision

more than 1 executable opportunity:
    invoke the configured StrategicComparisonPolicy

comparison selects one opportunity:
    create one advisory StrategicDecision

comparison remains unresolved:
    return ambiguous without selecting a decision
```

The cycle result preserves the full StrategicComparisonResult whenever a
comparison policy was invoked.

The engine must preserve the StrategicComparisonResult in the decision cycle
result.

## StrategicExecutionApproval

Represents an explicit decision to approve or reject the handoff of one ready
StrategicDecision toward domain execution.

Typical fields include:

- approval identifier;
- approval status;
- advisory cycle identifier;
- decision identifier;
- opportunity identifier;
- strategic domain;
- approver source;
- approval timestamp;
- optional expiration timestamp;
- human-readable reason.

Supported approval statuses are:

- `approved`;
- `rejected`.

Absence of approval is represented by the absence of an approval object, not by
inventing an implicit status.

The first version accepts approvals supplied explicitly by a manual diagnostic
or integration boundary.

An approval is not an execution command and does not bypass executor
validation.

## StrategicExecutionHandoff

Represents the immutable output produced when one ready StrategicDecision has
received a valid explicit approval.

Typical fields include:

- handoff identifier;
- handoff creation timestamp;
- approval identifier;
- advisory cycle identifier;
- decision identifier;
- opportunity identifier;
- StrategicGoal;
- StrategicObjective;
- strategic domain;
- decision evaluation timestamp;
- readiness observation timestamp;
- approval timestamp;
- optional handoff expiration timestamp;
- traceability explanation.

The handoff contains references and traceability only.

It must not contain:

- an untyped domain payload;
- a recalculated plan;
- mutable game state;
- executor options invented by the gateway;
- authorization to skip final executor validation.

A domain-specific execution adapter may later resolve the referenced immutable
domain plan and translate the handoff into an executor-specific request.

## StrategicExecutionHandoffResult

Represents the complete result of one approval and handoff attempt.

Typical fields include:

- result status;
- input advisory cycle summary;
- selected decision and opportunity traceability;
- readiness status;
- approval status;
- produced StrategicExecutionHandoff, when successful;
- validation failures;
- warnings;
- human-readable explanation.

Supported statuses are:

- `approved`;
- `not-approved`;
- `not-ready`;
- `stale`;
- `invalid`;
- `handoff-failed`.

Status precedence is deterministic:

```text
invalid
> stale
> not-ready
> not-approved
> handoff-failed
> approved
```

`handoff-failed` is reserved for an unexpected failure after all input
validation succeeded.

The result performs no execution.

## StrategicExecutionGateway

Represents the component responsible for validating explicit strategic
approval and producing one immutable StrategicExecutionHandoff.

The gateway receives:

- one complete StrategicAdvisoryCycleResult;
- zero or one explicit StrategicExecutionApproval;
- immutable gateway options such as maximum approval age and handoff lifetime.

The gateway:

- requires the advisory cycle to contain exactly one selected decision;
- requires readiness status `ready`;
- validates approval-to-cycle, decision and opportunity identity;
- validates strategic domain, goal and objective traceability;
- rejects expired or stale approvals;
- creates a deterministic handoff from validated references;
- returns one StrategicExecutionHandoffResult;
- performs no side effects.

The gateway must not:

- select or replace a StrategicDecision;
- reevaluate readiness;
- compare opportunities;
- recalculate or retrieve a domain plan;
- choose a domain executor;
- create an untyped execution payload;
- query repositories;
- invoke planners, managers, engines or executors;
- mutate tactical policy.

The first implementation accepts explicit manual approval only and remains
isolated from the autopilot.

## StrategicExecutionResult

Represents the generic outcome returned after one approved strategic handoff
has been processed by a domain-specific execution adapter.

Typical fields include:

- execution identifier;
- execution status;
- execution timestamp;
- advisory cycle identifier;
- approval identifier;
- handoff identifier;
- decision identifier;
- opportunity identifier;
- strategic domain;
- StrategicGoal;
- StrategicObjective;
- executor identifier;
- whether execution was a dry run;
- generic warnings and errors;
- retry recommendation;
- human-readable explanation;
- original typed domain execution result.

Supported statuses are:

- `completed`;
- `partially-completed`;
- `failed`;
- `cancelled`;
- `stale`;
- `invalid`;
- `dry-run`.

The generic status summarizes the domain result but must not replace or discard
its detailed status, actions, costs, failures or diagnostics.

The result is immutable and represents an observed execution outcome. It does
not authorize another execution.

## InfrastructureStrategicExecutionAdapter

Represents the domain-specific adapter that consumes one approved
StrategicExecutionHandoff for a purchased-server opportunity.

The adapter receives:

- one approved and unexpired StrategicExecutionHandoff;
- the exact PurchasedServerPlan referenced by the source opportunity, or a
  deterministic plan resolver supplied by the infrastructure domain;
- explicit PurchasedServerExecutionOptions;
- the existing PurchasedServerExecutor.

The adapter validates:

- handoff status and expiration;
- infrastructure domain identity;
- decision and opportunity traceability;
- plan identifier and plan fingerprint or equivalent immutable identity;
- consistency between plan cost and opportunity cost;
- consistency between plan reserve and approved readiness facts;
- execution option compatibility.

It then invokes the PurchasedServerExecutor without changing the plan and maps
the typed PurchasedServerExecutionResult to StrategicExecutionResult.

The adapter must never recalculate the plan or call the planner or opportunity
evaluator.

## StrategicExecutionReadinessCondition

Represents one explicit condition that affects whether a selected strategic
decision may proceed toward approval or execution.

Typical fields include:

- condition identifier;
- condition kind;
- condition status;
- source;
- observed value or evidence;
- human-readable explanation.

Supported condition statuses are:

- `satisfied`;
- `waiting`;
- `blocked`;
- `unknown`.

A condition is an observed readiness fact, not an execution command.

Domain-specific facts may be represented as explicit conditions, but the
generic readiness evaluator must not infer their meaning from identifiers,
titles or free text.

Unknown conditions must never be treated as satisfied.

## StrategicExecutionReadinessSnapshot

Represents the fresh immutable state used to evaluate the readiness of one
selected StrategicDecision.

Typical fields include:

- observation timestamp;
- decision identifier being assessed;
- active StrategicGoal;
- active StrategicObjective;
- available money;
- configured financial reserve;
- current RunState;
- explicit readiness conditions;
- optional snapshot warnings.

The snapshot contains observations only.

It must not select opportunities, approve execution or perform actions.

The spendable budget is calculated as:

```text
spendable budget = max(0, available money - financial reserve)
```

The first implementation receives the snapshot explicitly.
It does not introduce repository or autopilot integration.

## StrategicExecutionReadinessResult

Represents the advisory result of evaluating whether one selected strategic
decision is ready to move toward approval or execution.

Typical fields include:

- readiness status;
- decision identifier;
- evaluation timestamp;
- decision age;
- spendable budget;
- required decision cost;
- evaluated conditions;
- satisfied conditions;
- waiting conditions;
- blocking conditions;
- unknown conditions;
- validation failures;
- diagnostic explanation.

Supported readiness statuses are:

- `ready`;
- `waiting`;
- `blocked`;
- `stale`;
- `invalid`.

Status precedence is deterministic:

```text
invalid
> stale
> blocked
> waiting
> ready
```

Unknown conditions produce `blocked` readiness in the first conservative
implementation, while remaining separately visible in diagnostics.

The result is advisory and has no side effects.

A `ready` result is not an execution command and does not bypass domain
executor validation.

## StrategicExecutionReadinessEvaluator

Represents the component responsible for determining whether one selected
StrategicDecision is currently ready to move toward a future approval or
execution boundary.

The evaluator receives:

- one StrategicDecisionCycleResult;
- one fresh StrategicExecutionReadinessSnapshot;
- explicit readiness options such as maximum decision age.

The evaluator:

- requires the decision cycle to contain one selected decision;
- validates traceability to the selected StrategicOpportunity;
- verifies that snapshot and decision identities match;
- verifies that the active StrategicGoal and StrategicObjective have not
  changed;
- verifies decision freshness when a maximum age is configured;
- recomputes the current spendable budget from snapshot observations;
- verifies that the selected decision remains affordable;
- aggregates explicit readiness conditions conservatively;
- returns one deterministic StrategicExecutionReadinessResult;
- performs no execution.

The evaluator must not:

- compare opportunities;
- choose another StrategicDecision;
- modify the selected decision;
- recalculate or alter a domain plan;
- query repositories;
- invoke planners, managers, engines or executors;
- authorize automatic execution.

The first implementation is generic and advisory.

Domain-specific readiness observation is outside its responsibility and may be
added later only when a real execution integration requires it.


## StrategicAdvisoryCycleResult

Represents the complete diagnostic result of one end-to-end advisory strategic
cycle.

Typical fields include:

- cycle status;
- stopping stage, when the full flow did not complete;
- input StrategicGoal;
- StrategicObjectiveCycleResult;
- StrategicDecisionCycleResult, when decision evaluation occurred;
- StrategicExecutionReadinessResult, when readiness evaluation occurred;
- warnings and errors;
- human-readable explanation.

Possible statuses include:

- `objective-unresolved`;
- `decision-unavailable`;
- `readiness-not-evaluated`;
- `ready`;
- `not-ready`;
- `cycle-failed`.

The status summarizes where the advisory flow stopped.

It must never replace or reinterpret the detailed status of a nested result.

## StrategicAdvisoryCycle

Represents the coordinator responsible for one complete advisory strategic
pass.

The cycle:

- receives one explicit StrategicGoal;
- receives one immutable objective-domain snapshot;
- invokes the configured StrategicObjectiveCycle;
- invokes the StrategicDecisionEngine only when an objective was selected;
- invokes the StrategicExecutionReadinessEvaluator only when one decision was
  selected and a readiness snapshot is supplied;
- preserves all intermediate results and diagnostics;
- stops deterministically when a stage cannot provide the next stage input;
- performs no objective resolution, opportunity evaluation, comparison or
  readiness rule itself;
- performs no execution.

The first implementation receives all inputs explicitly.

It does not collect game state and does not create domain snapshots.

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
- `replace`: upgrade an existing purchased server in place to a larger RAM
  size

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

Replacement execution uses the same upgrade semantics as the planner:
`getServerUpgradeCost(host, targetRam)` for validation and
`cloud.upgradeServer(host, targetRam)` for mutation.
It must not delete and repurchase a server to perform a planned replacement.
