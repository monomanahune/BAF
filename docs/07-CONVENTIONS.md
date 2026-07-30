# 07 - Conventions

## Architectural rules

Managers
- orchestrate
- never execute

Engines
- execute
- never decide

Repositories
- read state
- no business logic

Scheduler
- allocates RAM and threads only

Decision layer
- contains tactical choices for the current cycle

Strategy layer
- models long-term choices
- exposes evaluator contracts
- does not execute actions
- is not called from runtime until explicitly integrated

## Dependency rule

Allowed:

Autopilot -> Decision -> Managers -> Engines -> Scheduler

Future strategic path:

Strategy -> Planner -> Executor

Forbidden:

Engine -> Decision
Repository -> Engine
Manager -> Repository mutation
Strategy -> Engine

Current advisory strategic path:

```text
StrategicGoal
    -> StrategicObjectiveCycle
    -> BitNodeProgressionSnapshot
    -> StrategicObjectiveCandidateSource
    -> StrategicObjectiveResolver
    -> StrategicObjectiveResolution
    -> StrategicEvaluationContext
    -> StrategicOpportunityEvaluator
    -> StrategicEvaluationResult
    -> StrategicDecisionEngine
    -> StrategicComparisonPolicy
    -> StrategicComparisonResult
    -> StrategicDecisionCycleResult
    -> StrategicExecutionReadinessSnapshot
    -> StrategicExecutionReadinessEvaluator
    -> StrategicExecutionReadinessResult
```

Forbidden:
StrategicDecisionEngine -> Domain Executor
StrategicDecisionEngine -> Tactical Manager
StrategicDecisionEngine -> Engine
StrategicOpportunityEvaluator -> StrategicDecision selection
StrategicComparisonPolicy -> Domain Planner
StrategicComparisonPolicy -> Domain Executor
StrategicComparisonPolicy -> Tactical Manager
StrategicComparisonPolicy -> Engine
StrategicObjectiveResolver -> Domain Planner
StrategicObjectiveResolver -> Domain Executor
StrategicObjectiveResolver -> StrategicOpportunityEvaluator
StrategicObjectiveResolver -> Tactical Manager
StrategicObjectiveResolver -> Engine
StrategicComparisonPolicy -> StrategicObjectiveResolver
BitNodeProgressionObjectiveAdvisor -> StrategicObjectiveResolver selection
BitNodeProgressionObjectiveAdvisor -> StrategicOpportunityEvaluator
BitNodeProgressionObjectiveAdvisor -> Domain Planner
BitNodeProgressionObjectiveAdvisor -> Domain Executor
BitNodeProgressionObjectiveAdvisor -> Tactical Manager
BitNodeProgressionObjectiveAdvisor -> Engine
StrategicObjectiveCycle -> Domain Planner
StrategicObjectiveCycle -> Domain Executor
StrategicObjectiveCycle -> StrategicOpportunityEvaluator
StrategicObjectiveCycle -> StrategicDecisionEngine
StrategicObjectiveCycle -> Tactical Manager
StrategicObjectiveCycle -> Engine
StrategicExecutionReadinessEvaluator -> StrategicOpportunityEvaluator
StrategicExecutionReadinessEvaluator -> StrategicComparisonPolicy
StrategicExecutionReadinessEvaluator -> Domain Planner
StrategicExecutionReadinessEvaluator -> Domain Executor
StrategicExecutionReadinessEvaluator -> Tactical Manager
StrategicExecutionReadinessEvaluator -> Engine


## Investment Planning

Investment planners must:

- produce deterministic results
- never spend more than the configured budget
- account for resource limits and existing infrastructure
- report net gains rather than only target values
- maximise total net gain under the configured constraints
- order actions by target RAM descending, then hostname
- remain advisory until invoked by a dedicated executor
- support an optional financial reserve

Planner output must be reproducible for the same game state and configuration.

## Infrastructure Execution Safety

Infrastructure executors must:

- validate the plan immediately before execution
- support dry-run mode
- avoid hidden purchases
- never exceed the plan budget
- never violate the configured financial reserve
- report every completed, skipped or failed action
- use deterministic server names
- stop running scripts before replacing a server
- avoid deleting a server unless its replacement can be purchased
- tolerate partial execution and report it explicitly

Executors must not optimise or alter the plan.

## Strategic Objective Cycles

Strategic objective cycles must:

- orchestrate candidate production and objective resolution only;
- receive an explicit StrategicGoal;
- consume immutable snapshots;
- preserve generated candidates and diagnostics;
- delegate candidate production to a StrategicObjectiveCandidateSource;
- delegate selection to the StrategicObjectiveResolver;
- create a new immutable StrategicEvaluationContext only after successful
  resolution;
- return explicit no-objective, ambiguous, goal-completed and failure states;
- remain deterministic for identical inputs;
- never duplicate advisor milestone rules;
- never duplicate resolver criteria;
- never evaluate StrategicOpportunities;
- never invoke the StrategicDecisionEngine;
- never execute actions;
- remain isolated from the autopilot in the first version.

The first cycle implementation supports one candidate source.

Multi-source aggregation requires a later architectural decision.

## Strategic Objective Candidate Sources

Strategic objective candidate sources must:

- remain domain-specific;
- consume immutable observations;
- produce candidates only for explicitly supported StrategicGoals;
- return deterministic results for identical inputs;
- attach factual evidence to every candidate;
- expose explicit blocking and completion reasons;
- declare prerequisite relationships explicitly;
- represent inaccessible information as unknown;
- avoid candidates based on unsupported assumptions;
- never resolve the final objective;
- never compare StrategicOpportunities;
- never execute actions;
- never mutate repositories or snapshots.

The BitNodeProgressionObjectiveAdvisor must:

- use a BitNodeProgressionSnapshot as its input;
- begin with a deliberately limited set of reliable milestones;
- keep milestone definitions explicit and testable;
- avoid encoding a complete BitNode-specific strategy;
- preserve declared milestone order for diagnostics;
- preserve completed and blocked candidates for diagnostics;
- remain isolated from the autopilot in its first version.

## Strategic Objective Resolution

Strategic objective resolvers must:

- receive an explicit StrategicGoal;
- operate on explicit objective candidates;
- exclude blocked, completed and non-applicable candidates;
- preserve excluded candidates for diagnostics;
- apply resolution criteria in deterministic order;
- use only declared prerequisite relationships;
- use only declared run-state relevance;
- preserve ambiguity when no unique objective can be justified;
- never infer priority from objective identifiers or titles;
- never depend on candidate registration order;
- never use an opaque weighted score;
- never evaluate strategic opportunities;
- never execute actions;
- never modify tactical policy.

Objective candidate sources must:

- remain domain-specific;
- expose evidence and blocking reasons;
- never select the final objective;
- never execute actions.

## Strategic Execution Readiness

Strategic execution readiness evaluators must:

- receive one complete StrategicDecisionCycleResult;
- receive one fresh immutable StrategicExecutionReadinessSnapshot;
- require one explicitly selected StrategicDecision;
- validate decision-to-opportunity traceability;
- validate decision identity, StrategicGoal and StrategicObjective consistency;
- calculate the current spendable budget from current money and reserve;
- reject decisions that are no longer affordable;
- reject stale decisions when a maximum age is configured;
- aggregate explicit readiness conditions deterministically;
- preserve waiting, blocking and unknown conditions for diagnostics;
- treat unknown required facts conservatively;
- return explicit `ready`, `waiting`, `blocked`, `stale` or `invalid` status;
- remain deterministic for identical inputs;
- perform no execution;
- remain isolated from the autopilot in the first version.

Strategic execution readiness evaluators must not:

- compare StrategicOpportunities;
- select a replacement StrategicDecision;
- modify the selected decision or source opportunity;
- recalculate or optimise a domain plan;
- query repositories directly;
- invoke domain planners or executors;
- call tactical managers or engines;
- interpret condition identifiers, titles or free text as hidden rules;
- treat a `ready` result as execution authorization.

A domain executor must still validate its exact plan immediately before any
mutation.

## Augmentation Observation

Augmentation repositories must:

- read augmentation state only;
- expose inaccessible Singularity capabilities explicitly;
- preserve unknown values instead of inventing defaults;
- preserve repeatable augmentation ownership multiplicity;
- perform no purchase, installation or reset mutation;
- contain no ranking, target selection or planning logic.

Augmentation observers must:

- consume repository observations only;
- produce immutable AugmentationSnapshots;
- return complete, partial, unavailable or failed results explicitly;
- preserve reliable partial observations and all diagnostics;
- normalize factual duplicates without losing ownership multiplicity;
- use deterministic ordering for factions, augmentations and prerequisites;
- remain deterministic for identical repository inputs;
- remain independently testable;
- remain isolated from the Autopilot in v1.

Augmentation observers must not:

- select desirable augmentations;
- calculate affordability or reputation progression;
- create a target augmentation portfolio;
- produce a purchase sequence;
- evaluate a StrategicOpportunity;
- resolve a StrategicObjective;
- buy or install augmentations;
- decide or trigger an augmentation reset.

Observation, purchase planning, purchasing, installation and reset are separate
architectural concerns.

### Augmentation Observation v1 acceptance rules

The implementation is complete only when all of the following are true:

- all augmentation-related game reads are behind AugmentationRepository;
- expected capability unavailability is represented without throwing away
  other reliable observations;
- successful empty values remain distinguishable from unavailable values;
- installed and purchased-but-not-installed counts preserve multiplicity;
- purchased-but-not-installed counts are derived as a multiset difference only
  when both source observations are available;
- inconsistent ownership observations fail explicitly;
- duplicate faction offers are normalized without losing the set of offering
  factions;
- unknown price, reputation or prerequisite facts remain unknown;
- snapshot and diagnostics use deterministic ordering;
- complete, partial, unavailable and failed status aggregation is covered by
  tests;
- identical fake repository inputs produce deeply equivalent results;
- the diagnostic tool performs no mutation;
- no purchase planning or StrategicOpportunity is introduced;
- no existing tactical runtime or Autopilot behavior changes.

Tests must include at least:

- complete observation;
- empty but available observation;
- partial metadata availability;
- unavailable required capability;
- unexpected repository failure;
- duplicate offers across factions;
- installed versus purchased-but-not-installed multiset handling;
- repeatable augmentation multiplicity;
- inconsistent ownership data;
- deterministic ordering;
- preservation of warnings and errors.

## Augmentation Purchase Planning

Augmentation purchase planners must:

- consume an immutable AugmentationSnapshot;
- receive explicit targets from the caller;
- treat installed and purchased-but-not-installed augmentations as ownership;
- preserve requested multiplicity for repeatable augmentations;
- expand prerequisite closure deterministically;
- reject missing prerequisite definitions when they are required for a safe
  plan;
- reject prerequisite cycles;
- require one joined eligible offering faction for every projected purchase;
- treat unknown faction reputation as unknown, never sufficient;
- apply financial reserve before affordability evaluation;
- project sequential purchase price escalation explicitly;
- produce deterministic action ordering;
- preserve target-to-prerequisite traceability;
- distinguish planned, already satisfied, blocked, unaffordable, partial,
  invalid and failed outcomes;
- remain advisory and independently testable.

Augmentation purchase planners must not:

- read Bitburner APIs directly;
- select strategically desirable augmentations;
- rank target portfolios;
- plan faction work;
- purchase or install augmentations;
- decide or trigger resets;
- produce StrategicOpportunities;
- call strategic comparison components;
- alter tactical policy or Autopilot behavior.

The v1 implementation is complete only when tests cover at least:

- already satisfied targets;
- one directly purchasable target;
- multi-level prerequisite ordering;
- shared prerequisites;
- prerequisite cycles;
- missing or unknown prerequisite data;
- multiple eligible offering factions;
- joined versus unjoined offering factions;
- sufficient, insufficient and unknown faction reputation;
- financial reserve handling;
- sequential price escalation;
- exact-budget and insufficient-budget cases;
- non-repeatable duplicate requests;
- repeatable target multiplicity;
- deterministic output for reordered inputs;
- blocked, unaffordable, partial, invalid and failed results;
- absence of game mutations.

## Augmentation Strategic Opportunity Evaluation

Augmentation evaluators must:

- remain domain-specific;
- implement the shared evaluator contract;
- consume one immutable snapshot and one explicit portfolio in v1;
- validate explicit goal and objective alignment;
- delegate all purchase feasibility to the existing planner;
- expose at most one executable opportunity;
- expose a complete unaffordable plan only as theoretical;
- preserve full portfolio, snapshot, request, result and plan traceability;
- use total projected plan cost as opportunity cost;
- preserve blocked, partial, invalid and failed diagnostics;
- remain deterministic, advisory and isolated from the Autopilot.

They must not discover or rank portfolios, duplicate planner rules, modify
plans, invent ETA/ROI/scores, execute actions or compare opportunities globally.

Tests must cover executable, theoretical, satisfied, blocked, partial, invalid
and failed mappings; unsupported goal; non-aligned objective; budget/reserve
propagation; traceability; metric omission; deterministic output; and
integration with the existing StrategicDecisionEngine using Infrastructure and
Augmentation evaluators.

## Strategic Opportunity Evaluators

Strategic opportunity evaluators must:

- implement the shared evaluator contract
- remain domain-specific
- return deterministic results for identical inputs
- expose measurable costs and impacts
- preserve the configured financial reserve
- never execute actions
- never modify an existing plan
- never invent unsupported ETA or ROI values
- explain why an opportunity is or is not available
- pass the spendable budget to domain planners;
- treat the configured reserve as unavailable money;
- never mark a plan as executable when its cost exceeds the spendable budget;
- avoid producing only an unaffordable plan when a smaller affordable plan
  exists;
- distinguish executable opportunities from theoretical opportunities.

Evaluators adapt domain-specific analysis to the shared strategic model.

They do not select the globally best opportunity.

Each evaluator must return a structured StrategicEvaluationResult.

The result must keep these concepts separate:

- executable opportunities;
- theoretical opportunities;
- unavailable or skipped opportunities;
- evaluation failures.

During the first StrategicDecisionEngine version, each domain should expose at
most one recommended executable opportunity per evaluation cycle.

Additional alternatives may be exposed as theoretical or diagnostic
opportunities.

## Strategic Decision Engine

The Strategic Decision Engine must:

- operate on one immutable StrategicEvaluationContext per cycle;
- invoke evaluators in deterministic order;
- preserve evaluator results for diagnostics;
- consider only executable opportunities during selection;
- preserve traceability from decision to opportunity;
- return an explicit result when no decision is possible;
- invoke the configured StrategicComparisonPolicy when several executable
  opportunities exist;
- preserve the StrategicComparisonResult in the cycle result;
- return an explicit ambiguous result when comparison abstains;
- never invent a global strategic score;
- never execute strategic actions;
- never modify domain plans;
- never call tactical managers or engines;
- remain deterministic for identical context and evaluator results.

Evaluator ordering must not affect the selected result.

The engine may select directly when exactly one executable opportunity exists.
With multiple executable opportunities, it may select only when the comparison
policy returns one unique winner.

## Strategic Comparison Policies

Strategic comparison policies must:

- receive only executable opportunities;
- operate on shared strategic models;
- remain independent from domain implementations;
- apply criteria in deterministic order;
- record every applied and skipped criterion;
- compare ETA values only for the same objective or milestone;
- compare efficiency metrics only when kind, unit and horizon are compatible;
- preserve ambiguity when no unique winner is justified;
- never use evaluator order as a selection criterion;
- never use opportunity identifiers or titles as hidden priorities;
- never invent missing metrics;
- never calculate an opaque weighted global score;
- never execute actions;
- never modify opportunities or domain plans.

The first comparison policy uses lexicographic comparison.

A later policy may use another method only after an explicit architectural
decision.


## Strategic Advisory Cycles

Strategic advisory cycles must:

- coordinate existing strategic stages only;
- receive an explicit StrategicGoal and immutable input snapshots;
- invoke the StrategicObjectiveCycle before the StrategicDecisionEngine;
- invoke readiness only after one decision was selected;
- preserve every nested result unchanged;
- expose the stage at which processing stopped;
- short-circuit deterministically when a required next-stage input is absent;
- distinguish a missing readiness snapshot from a negative readiness result;
- remain deterministic for identical inputs and configured components;
- never duplicate advisor, resolver, evaluator, comparison or readiness rules;
- never query repositories or construct domain observations;
- never invoke planners, managers, engines or executors;
- never authorize execution;
- remain isolated from the autopilot in v1.

Stable ordering may be used for diagnostic output only.

## Early BitNode Bootstrap Runtime

Bootstrap components must use immutable observations, declarative ordered stages, single-cycle RAM-bounded plans and an explicit Home reserve. They must reuse existing components when affordable, expose skipped actions and missing capabilities, remain deterministic, stop mutation on ambiguous/invalid/failed resolution, evaluate handoff from fresh facts, clean incompatible bootstrap processes and perform a one-way transition in v1.

They must not become a second Autopilot, invoke strategic pipelines, perform purchases or resets, hide RAM assumptions, optimistically launch full Autopilot, use process order as a decision rule, exceed stage budgets or duplicate existing execution rules.

Tests must cover minimal Home RAM, missing dependencies, deterministic selection, blocked/ambiguous stages, exact RAM budgets, reserve preservation, insufficient RAM, network/root progression, worker deployment and cleanup, stale handoff data, full dependency readiness, successful launch, launch failure diagnostics, deterministic cycle results and absence of strategic calls.

## Early Game Runtime Progression

Early-game runtime components must:

- operate only after Bootstrap handoff;
- remain inside the full Autopilot lifecycle;
- use immutable capability observations;
- use explicit declarative maturity profiles;
- resolve one profile deterministically or abstain;
- preserve a configured Home reserve;
- use all eligible rooted hosts for distributed execution;
- reuse existing TargetManager, RuntimeManager, RootEngine, scheduler and
  execution primitives where affordable;
- justify every lightweight-specific component through measured RAM cost;
- use explicit XP, money or balanced target policy;
- apply a measurable target-change threshold;
- redeploy idempotently as rooted RAM or target suitability changes;
- expose skipped hosts, failed deployments and profile blockers;
- transition explicitly to normal-runtime;
- remain independently testable.

They must not:

- become a second Autopilot;
- modify Bootstrap stages;
- hard-code one target or one host;
- perform strategic purchases;
- buy TOR or programs;
- upgrade Home;
- purchase servers or augmentations;
- install augmentations or reset;
- duplicate manager, engine or scheduler algorithms;
- introduce hidden scoring;
- use scan order, process order or host registration order as policy;
- consume Home reserve;
- launch duplicate workers.

The v1 implementation is complete only when tests cover:

- minimal post-handoff capability;
- multiple rooted hosts;
- zero external rooted RAM;
- deterministic profile selection;
- ambiguous and blocked profiles;
- XP, money and balanced target modes;
- deterministic target selection;
- target-change hysteresis;
- all-host deployment;
- Home reserve preservation;
- per-host thread calculation;
- already deployed workers;
- stale workers and cleanup;
- new root capability and redeployment;
- increased hacking level and target change;
- insufficient RAM on individual hosts;
- normal-runtime transition;
- tactical continuation after deployment failure;
- absence of strategic purchases and Bootstrap mutation.

## Autopilot Functional Recovery

Functional recovery work must:

- begin from observed real-run failures;
- prefer wiring or correcting existing components;
- measure actual RAM use rather than only configured allocation;
- select target and execution mode together;
- treat lightweight loops as fallback only;
- invoke PrepareEngine before money exploitation when target state requires it;
- activate normal money, XP and batch engines as soon as measured capability
  permits;
- use all eligible rooted execution hosts;
- keep long-term goal and current repeatable progression phase separate;
- automate access programs, explicit hacking training when required, faction
  progression, explicit augmentation purchasing and guarded reset through
  distinct typed boundaries;
- keep the one-thread `autopilot-v2.js` entry cost at or below 32 GB after
  every slice;
- preserve financial reserve and final pre-mutation validation;
- document every retained operator tool;
- prove behavior through one real run.

Functional recovery work must not:

- introduce a new generic coordinator or workflow engine;
- add another strategic decision engine;
- add a new diagnostic history subsystem;
- declare completion from unit tests alone;
- keep tools without discoverable documentation;
- hard-code BN5, Daedalus, one faction, one target or one server;
- infer reset value from augmentation count alone;
- install augmentations without explicit restart configuration;
- hide manual intervention in acceptance evidence.

The milestone is complete only when a real run demonstrates, without manual
intervention:

- productive execution after Autopilot launch;
- measured use of all eligible rooted RAM;
- preparation followed by a richer engine when affordable;
- automatic TOR and required program acquisition when Singularity permits;
- automatic rooting expansion after program acquisition;
- supplemental university training toward an explicit prerequisite while
  tactical workers continue, when Singularity and budget permit;
- explicit stop of BAF-owned study and handoff to faction progression;
- safe faction invitation acceptance and faction work;
- purchase of one explicit augmentation portfolio;
- explicit reset assessment;
- guarded installation and restart;
- resumed productive execution after reset.

Required tests include:

- capability activation under several Home RAM levels;
- fallback-to-prepare transition;
- prepare-to-money transition;
- XP and money mode selection;
- batch activation and atomic allocation;
- actual-versus-allocated RAM accounting;
- target/mode coordinated selection;
- access-program budget and reserve handling;
- hacking-training threshold resolution and absence of hard-coded levels;
- university capability, city, course, current-work and budget observation;
- one-action training plans, immediate validation and reserve preservation;
- travel/course re-observation and BAF-owned stop conditions;
- distributed-XP fallback and tactical continuation while studying;
- player-action conflict without stopping unrelated work;
- `mem autopilot-v2.js` remaining at or below 32 GB;
- faction work applicability and stop conditions;
- exact augmentation plan execution;
- partial purchase failure preservation;
- reset continue/prepare/ready states;
- installation guard and restart script validation;
- no Daedalus immediate objective during an earlier active cycle;
- complete post-reset resume scenario;
- tool documentation coverage.

## Strategic Runtime Advisory Integration

Runtime strategic integration components must use explicit cadence, immutable
inputs, deterministic scheduling and the existing StrategicAdvisoryCycle. They
must preserve unavailable, partial and stale facts, keep full nested results,
isolate failures from tactical execution, record attempt/success timestamps,
apply retry delay and expose diagnostics.

They must not duplicate strategic rules, run every tactical iteration without
configuration, create implicit goals or portfolios, synthesize missing facts,
create approvals, invoke gateway or executors, alter ExecutionPolicy, stop the
tactical loop for no-decision, or hide ambiguity and failures.

Tests must cover due/not-due, immediate first cycle, cadence, retry delay,
immutable assembly, unavailable and stale input, selected/no-objective/
no-opportunity/ambiguous outcomes, readiness-not-evaluated, failure isolation,
tactical continuation, deterministic records and absence of gateway/executor
calls.

## Strategic Runtime Diagnostics and History

History components must store immutable records, use monotonic sequence
numbers, apply bounded retention deterministically, preserve nested results,
expose dropped counts, distinguish missing from corrupted history, derive
transitions purely, and isolate persistence failures from tactical execution.

They must not influence scheduling, replace fresh inputs, select historical
decisions, infer readiness or approval, invoke gateway or executors, mutate
ExecutionPolicy, create unbounded collections or introduce generic telemetry.

Tests must cover empty history, ordered append/read, deterministic sequencing,
count/age trimming, optional omission of `not-due`, repeated records, objective
and decision transitions, ambiguity and recovery, failure and recovery, dropped
counts, malformed persistence, write failure, tactical continuation,
deterministic rendering and absence of feedback into scheduling/readiness/
execution.

## Strategic Runtime Readiness Integration

Components must assemble fresh immutable snapshots, preserve goal/objective/
decision identity, current money, reserve, RunState and explicit conditions,
reuse the existing evaluator, preserve nested results, isolate failures and
record diagnostics in bounded history.

They must not select decisions, duplicate readiness rules, infer domain facts,
rebuild plans, create approvals, invoke gateway/executors, mutate ExecutionPolicy
or use historical readiness as current truth.

Tests must cover no selected decision, complete/partial/unavailable/stale input,
identity and goal/objective mismatches, affordability, satisfied/waiting/
blocked/unknown conditions, every readiness status, failure isolation, history
recording, determinism and absence of approval/gateway/executor calls.

## Controlled Strategic Runtime Approval and Execution

Runtime approval and execution components must:

- require readiness status exactly `evaluated-ready`;
- use one explicit immutable approval policy;
- support Infrastructure only in v1;
- preserve policy version and evaluated safeguards;
- create explicit StrategicExecutionApproval only after approval;
- reuse StrategicExecutionGateway unchanged;
- reuse InfrastructureStrategicExecutionAdapter unchanged;
- preserve PurchasedServerExecutor final validation;
- default to dry-run unless live execution is explicitly enabled;
- prevent duplicate attempts for one decision/opportunity pair;
- apply cooldown and maximum-attempt rules;
- preserve all nested results;
- isolate rejection and failures from tactical execution;
- record execution diagnostics in bounded history;
- remain deterministic except for the underlying explicit mutation.

They must not:

- approve non-ready decisions;
- infer approval from history or repeated readiness;
- approve by opportunity title or identifier;
- select or replace a StrategicDecision;
- recalculate or modify a PurchasedServerPlan;
- bypass StrategicExecutionGateway;
- bypass InfrastructureStrategicExecutionAdapter;
- introduce a generic executor registry;
- support Augmentation execution;
- retry partial or failed mutations automatically;
- mutate ExecutionPolicy;
- stop the tactical loop.

The v1 implementation is complete only when tests cover:

- readiness not applicable;
- waiting, blocked, stale and invalid readiness rejection;
- policy disabled;
- unsupported domain;
- unsupported opportunity kind;
- exact and exceeded absolute cost limit;
- exact and exceeded spendable-budget ratio;
- reserve preservation;
- minimum impact rule when configured;
- cooldown active and expired;
- maximum attempt count;
- dry-run default;
- explicit live execution enablement;
- approval identity and expiration;
- gateway approved, not-approved, stale and invalid results;
- plan identity mismatch;
- executor completed, partially-completed, failed and dry-run results;
- duplicate-attempt prevention;
- tactical continuation;
- history recording;
- absence of augmentation execution;
- deterministic approval and runtime records.

## Testing

Every major component must have an isolated test script.

## Strategic Execution Adapters

Domain-specific strategic execution adapters must:

- live inside their domain package;
- accept only an approved StrategicExecutionHandoff for their own domain;
- validate handoff expiration and traceability;
- resolve the exact immutable domain plan referenced by the opportunity;
- invoke only the executor explicitly associated with that plan type;
- preserve executor options supplied explicitly by the caller;
- map the typed domain execution result to StrategicExecutionResult;
- preserve the complete typed domain result;
- remain deterministic apart from the underlying executor side effects;
- support dry-run whenever the domain executor supports it;
- remain isolated from the autopilot until a later architectural decision.

Adapters must not:

- call opportunity evaluators;
- call domain planners;
- recalculate, optimise or mutate plans;
- compare or replace strategic decisions;
- infer approval;
- reevaluate readiness;
- choose between several executors;
- hide partial execution or domain failures;
- convert domain diagnostics into a lossy generic status only.

The InfrastructureStrategicExecutionAdapter must additionally:

- accept infrastructure handoffs only;
- resolve one PurchasedServerPlan;
- invoke PurchasedServerExecutor only;
- preserve PurchasedServerExecutionResult in full;
- enforce existing purchased-server execution safety rules.

## Strategic Execution Results

StrategicExecutionResult is a shared envelope, not a replacement for domain
execution results.

It must preserve cycle, approval, handoff, decision and opportunity
traceability and must never discard typed domain diagnostics.

## Functional Recovery delivery slices

The four Functional Recovery slices are vertical acceptance boundaries, not
new architectural layers.

### Slice 1 — Productive Tactical Runtime

Completion requires live evidence that:

- all eligible rooted RAM is considered;
- target and execution mode are selected together;
- preparation occurs when required;
- fallback yields to a richer engine when affordable;
- actual RAM, hosts, threads and throughput are measured;
- tactical execution continues after one host or deployment failure.

### Slice 2 — Access and Root Expansion

Completion requires live evidence that:

- missing required access programs are planned explicitly;
- reserve and affordability are validated before purchase;
- purchases are exact and traceable;
- RootEngine re-observes the network after acquisition;
- newly usable hosts join distributed execution automatically.

Slice 2 diagnostic evidence must remain bounded, current-run-scoped and
observational. Repeated equivalent states may be compacted, but transition
order, first/last observation time and dropped-entry count remain explicit.
The evidence may compare runtime capacity before and after an acquisition, but
it must never feed acquisition planning, validation, RootEngine, RuntimeManager
or ThreadScheduler.

An automated diagnostic may report `EVIDENCE_CANDIDATE_OPERATOR_REVIEW_REQUIRED`
only after ownership verification, complete post-root observation, measurable
capacity increase, normal tactical use of at least one new host and preserved
Home reserve. It must still report live validation as not acquired. `PASS`
requires the separate operator report to confirm that no manual action in the
Slice 2 scope occurred.

### Slice 3 — Hacking Training, Faction and Augmentation Cycle

Completion requires live evidence that:

- the active RunProgressionCycle identifies the correct earlier prerequisite;
- an unmet explicit hacking prerequisite selects supplemental university
  training when available and safe;
- tactical money and distributed XP workers continue while studying;
- unavailable, unaffordable or conflicting university action falls back
  without stopping tactical production;
- travel, course start and course stop use separate fresh plans and immediate
  validation;
- only a BAF-owned course is stopped;
- the exact target level stops training and hands control to the faction phase;
- faction invitation or work is selected through typed boundaries;
- one explicit portfolio is planned through AugmentationPurchasePlanner;
- execution follows the exact plan;
- partial or failed purchases remain visible and are not silently retried.

The live gate must also show `mem autopilot-v2.js <= 32GB` for one thread.
Passing that limit is a Slice 3 failure even if an external host has enough RAM
to launch the oversized entry.

### Slice 4 — Reset and Productive Recovery

Completion requires live evidence that:

- reset value is assessed explicitly;
- installation requires valid restart configuration and explicit policy;
- Bootstrap is used after installation;
- the full Autopilot resumes;
- productive execution is measured after reset without manual launch.

No slice may be marked complete solely from unit tests or synthetic tools.

## BitNode-specific mechanics during recovery

A BitNode-specific mechanic must not be inserted into generic packages through
special-case conditionals.

Before Functional Recovery completes, a new BitNode domain may be opened only
when real evidence shows that the mechanic blocks a required generic recovery
outcome. Otherwise it remains documented domain debt and a candidate for the
single next expansion chosen after recovery.

For BN2, Gang is initially outside scope. Gang-related manual activity must be
listed separately in run evidence and must not conceal manual intervention in
access-program, faction, augmentation, reset or worker-launch behavior.
