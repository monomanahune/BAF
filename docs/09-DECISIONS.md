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


## Decision 0008

Infrastructure management is divided into analysis and execution.

### Context

Infrastructure upgrades involve long-term investment decisions.

Those decisions should be observable, explainable and testable.

### Decision

Infrastructure analysis and infrastructure execution are implemented as separate responsibilities.

The Infrastructure Manager orchestrates the process.

Specialised analyzers evaluate available upgrade options.

Dedicated executors perform infrastructure modifications.

### Consequences

- Infrastructure decisions become testable.
- Future upgrade strategies can be added without modifying execution code.
- Automatic purchasing can be introduced later without redesigning the architecture.


## Decision 0009

Infrastructure analysis and infrastructure planning are separate responsibilities.

### Context

Infrastructure investment often involves multiple purchases.

Choosing a single upgrade does not necessarily produce the best long-term result.

### Decision

The analyzer evaluates available upgrade options.

The planner computes the optimal upgrade strategy according to the available budget.

### Consequences

Infrastructure optimisation becomes extensible.

Future investment strategies can evolve independently from the analysis phase.


## Decision 0010

Purchased server planning is solved as a constrained optimisation problem.

### Context

Purchased server investment is constrained by:

- the available budget
- the purchased server slot limit
- the maximum server RAM
- the RAM of existing purchased servers

Selecting the individually most efficient server does not necessarily produce
the largest total RAM gain.

### Decision

The Purchased Server Planner evaluates complete investment plans and selects
the plan that maximises net RAM gain within the configured constraints.

The planner remains advisory and does not perform purchases.

Planner output is deterministic for identical inputs. Actions are ordered by
target RAM descending, then by hostname, so manual review and future execution
can consume a stable plan.

The configured financial reserve is treated as unavailable budget.

### Consequences

- Plans can contain servers of different RAM sizes.
- The selected plan may favour absolute RAM gain over per-server efficiency.
- Plan optimality must be covered by dedicated validation tests.
- Plan reports include current and projected purchased RAM, cost, efficiency,
  slots used before and after, and preserved reserve.
- Execution remains the responsibility of a separate component.


## Decision 0011

Purchased server execution is manual and isolated from the autopilot in its first version.

### Context

Purchased server operations modify persistent infrastructure and may:

- spend large amounts of money
- stop running scripts
- delete existing servers
- affect current resource allocation

Automatic execution would therefore introduce significant runtime risk.

### Decision

The first Purchased Server Executor is exposed through a manual tool.

It supports:

- dry-run execution
- explicit confirmation
- deterministic naming
- pre-execution validation
- detailed execution reporting
- abort-on-first-failure behavior
- preserved financial reserve

The executor is not called by the autopilot.

### Consequences

- Infrastructure plans can be validated safely before execution.
- Runtime risks remain controlled.
- Automatic integration may be added later after sufficient testing.

## Decision 0012

Strategic and tactical decisions are separated.

### Context

The framework now performs both short-term execution decisions and long-term
investment decisions.

These decisions evolve at different frequencies and optimise different goals.

### Decision

The decision system is divided into:

- Tactical decisions
- Strategic decisions

Tactical decisions optimise the current execution cycle.

Strategic decisions optimise long-term progression using ROI and ETA analysis.

### Consequences

- Infrastructure investments become independent from runtime execution.
- Future investment systems (Hacknet, Corporation, Sleeves, etc.) can reuse the same strategic layer.
- Tactical execution remains simple and reactive.


## Decision 0013

The strategic layer starts as models and interfaces only.

### Context

Strategic automation will eventually compare long-term opportunities across
multiple domains.

Introducing a StrategicDecisionEngine too early would couple investment logic
to runtime behavior before the contracts are stable.

### Decision

The first `framework/strategy` package defines:

- strategic opportunities
- strategic decisions
- strategic evaluation context
- opportunity evaluator interfaces
- future StrategicDecisionEngine interface

It does not implement an engine and is not called by the autopilot.

### Consequences

- Future strategic systems can share a common vocabulary.
- Runtime behavior remains unchanged.
- Tactical and strategic decision code can evolve independently.


## Decision 0014

Strategic opportunities are produced by domain-specific evaluators.

### Context

Strategic investment data already exists inside domain-specific analyzers and
planners.

The strategic layer needs comparable opportunities without duplicating domain
logic or coupling domains to a central engine.

### Decision

Each strategic domain may implement a StrategicOpportunityEvaluator.

The evaluator converts existing domain reports, recommendations or plans into
the shared StrategicOpportunity model.

The evaluator:

- does not execute actions;
- does not modify domain plans;
- does not select the global strategy;
- reports only measurable or explicitly estimated impacts.

The first concrete evaluator targets purchased server infrastructure.

### Consequences

- Domain-specific logic remains inside its domain.
- Future evaluators can be added for augmentations, Hacknet and other systems.
- The future StrategicDecisionEngine can compare opportunities through a
  common model.
- Runtime behaviour remains unchanged until the strategic layer is explicitly
  integrated.


## Decision 0015

Financial reserves are applied before strategic planning.

### Context

A strategic evaluator may receive both available money and a required financial
reserve.

If the domain planner receives the gross budget, it may produce an optimal plan
that cannot be executed without consuming the reserve.

### Decision

The spendable budget is calculated before invoking a domain planner:

```text
spendable budget = max(0, available money - financial reserve)
```

Domain planners optimise within the spendable budget.

An evaluator may expose a separate theoretical opportunity based on the gross
budget, but the executable recommendation must preserve the reserve.

### Consequences
Recommended opportunities are directly executable.
Financial reserves are consistently preserved.
Smaller affordable plans are preferred over larger unaffordable plans.
The distinction between executable and theoretical opportunities remains
explicit.


## Decision 0016

The first Strategic Decision Engine is advisory and uses conservative
selection.

### Context

Domain-specific strategic opportunity evaluators can now expose long-term
opportunities through a shared model.

The framework needs a component responsible for coordinating evaluations and
transforming opportunities into strategic decisions.

However, the current opportunity model does not yet provide a reliable common
unit for comparing heterogeneous impacts such as:

- compute-capacity gain;
- augmentation progression;
- faction reputation;
- passive income;
- BitNode completion ETA.

Introducing a synthetic score at this stage would create unsupported strategic
assumptions.

### Decision

The first StrategicDecisionEngine coordinates one immutable strategic
evaluation cycle.

It:

- invokes registered StrategicOpportunityEvaluators;
- collects structured StrategicEvaluationResults;
- separates executable and theoretical opportunities;
- creates an advisory StrategicDecision when selection is unambiguous;
- returns a complete StrategicDecisionCycleResult;
- performs no execution.

Its initial deterministic selection policy is:

```text
0 executable opportunities
→ no decision

1 executable opportunity
→ select one advisory StrategicDecision

more than 1 executable opportunity
→ ambiguous result and no selected decision
```

The engine is initially accessible only through isolated tests and diagnostic
tools.

It is not called by the autopilot.

### Consequences
- The strategic evaluation lifecycle becomes explicit and testable.
- Strategic decisions remain traceable to their source opportunities.
- Evaluator failures and skipped domains become observable.
- The framework can produce advisory decisions without enabling automatic
purchases or irreversible actions.
- Cross-domain optimisation is deferred until reliable comparison policies
exist.
- Adding a second executable strategic domain will intentionally produce an
ambiguous result until a comparison policy is introduced.

This decision follows the incremental approach established by Decisions 0013–0015: contracts first, domain evaluators second, advisory selection next, and execution only later.

## Decision 0017

Strategic opportunities are compared using an abstaining lexicographic policy.

### Context

The first StrategicDecisionEngine can coordinate evaluators and select a
decision when exactly one executable opportunity exists.

When several executable opportunities exist, the engine currently returns an
ambiguous result.

The framework needs to resolve comparisons when sufficient compatible evidence
exists.

However, opportunities from different domains may expose unrelated impacts,
units and horizons.

A universal weighted score would therefore introduce arbitrary assumptions and
hide uncertainty.

### Decision

The StrategicDecisionEngine delegates multi-opportunity comparison to a
StrategicComparisonPolicy.

The first policy uses ordered lexicographic criteria:

1. strategic class;
2. alignment with the active strategic objective;
3. ETA reduction for the same objective or milestone;
4. compatible typed return-efficiency metrics.

A criterion is applied only when its values are present and semantically
compatible.

The first criterion that produces one unique candidate selects the winner.

When all applicable criteria leave several candidates tied, the policy returns
an ambiguous result.

The policy must never select a winner using:

- evaluator registration order;
- opportunity array order;
- identifier or title ordering;
- domain-specific hidden rules;
- an opaque weighted score;
- incompatible numeric metrics.

The policy remains advisory and performs no execution.

### Consequences

- Some multi-opportunity cycles can produce a justified strategic decision.
- Ambiguity remains an explicit and valid outcome.
- Comparison decisions become explainable and testable.
- Domain evaluators must expose typed comparison metadata.
- Unknown ETA and ROI values remain unknown.
- StrategicDecisionCycleResult preserves the full comparison result whenever
  comparison was invoked.
- The StrategicDecisionEngine stays independent from domain-specific logic.
- A future subsystem will be required to select the active strategic objective.

## Decision 0018

Strategic goal selection, objective resolution and opportunity comparison are
separate responsibilities.

### Context

The StrategicComparisonPolicy compares opportunities relative to an active
strategic objective.

The framework must therefore determine which objective currently guides
strategic decisions.

A long-term goal such as completing a BitNode may require several successive
objectives.

Combining goal selection, objective resolution and opportunity comparison in
one component would mix three different responsibilities.

### Decision

The strategic system distinguishes:

- StrategicGoal: the long-term desired outcome;
- StrategicObjective: the current milestone;
- StrategicOpportunity: an available action that may advance the objective.

A StrategicObjectiveResolver selects one objective from explicit
StrategicObjectiveCandidates.

The first resolver:

- receives an explicitly configured StrategicGoal;
- excludes blocked, completed and non-applicable candidates;
- prefers candidates by strategic necessity;
- respects explicit prerequisite relationships;
- may use declared run-state relevance;
- returns an ambiguous result when no unique objective can be justified;
- performs no opportunity evaluation or execution.

The initial resolver is exposed only through tests and diagnostic tools.

It is not called by the autopilot.

### Consequences

- Long-term intent becomes separate from immediate strategic milestones.
- Opportunity comparison receives an explicit objective.
- Goal progression can later be modelled as a sequence of milestones.
- Domain-specific objective detection remains outside the generic resolver.
- Ambiguous objective states remain observable.
- A later objective advisor can derive candidates from actual BitNode
  progression.
- Runtime behaviour remains unchanged.

## Decision 0019

BitNode progression objectives are proposed by a domain-specific advisor from
an immutable progression snapshot.

### Context

The StrategicObjectiveResolver can select an active objective from explicit
candidates.

Until now, those candidates are supplied manually by tests or diagnostic
tools.

The framework needs a first real source of candidates based on current game
progression.

Placing BitNode progression detection inside the generic resolver would couple
shared strategy logic to Bitburner-specific rules.

Letting the advisor select the final objective would duplicate the resolver's
responsibility.

### Decision

A BitNodeProgressionObjectiveAdvisor is introduced as the first concrete
StrategicObjectiveCandidateSource.

It receives:

- an explicit StrategicGoal;
- an immutable BitNodeProgressionSnapshot.

It produces StrategicObjectiveCandidates representing observable progression
milestones.

The initial advisor may produce candidates for:

- increasing hacking level;
- acquiring a required faction invitation;
- increasing faction reputation;
- acquiring progression augmentations;
- preparing an augmentation reset;
- reaching WorldDaemon;
- destroying WorldDaemon.

The advisor:

- reports candidate status, necessity, prerequisites and relevant RunStates;
- attaches factual evidence and explanations;
- preserves blocked and completed candidates for diagnostics;
- represents inaccessible information as unknown;
- produces deterministic results for identical snapshots;
- does not resolve the active objective;
- does not produce StrategicOpportunities;
- performs no execution.

The first version supports only milestones that can be evaluated reliably from
the available snapshot.

In v1, the default milestone set covers the generic WorldDaemon path.
Additional faction, reputation, augmentation and reset milestones are
available only when explicit milestone definitions provide the required target
facts.

The WorldDaemon hacking threshold is treated as an observed snapshot fact,
because BitNode multipliers can change it.

WorldDaemon reachability and the hacking level required for the final
backdoor action are separate conditions.
The destruction milestone depends on both conditions.
It does not treat `backdoored=false` as a blocker, because installing the
WorldDaemon backdoor is the final action for the hacking completion path.

Unknown required observations are reported as blocked candidates with evidence.
Candidate order follows declared milestone order and is diagnostic only.

It is exposed only through tests and diagnostic tools.

It is not called by the autopilot.

### Consequences

- Strategic objective candidates can be derived from real game progression.
- Bitburner-specific milestone knowledge remains outside the generic resolver.
- The resolver can be tested with both synthetic and real candidate sets.
- Progression observations become explicit and reusable.
- Unsupported progression states remain visible rather than guessed.
- The first end-to-end advisory objective flow becomes possible.
- Additional candidate advisors may later be introduced without changing the
  resolver.
- Runtime behaviour remains unchanged.

## Decision 0020

Objective candidate production and objective resolution are coordinated by an
advisory Strategic Objective Cycle.

### Context

The framework can now:

- observe BitNode progression;
- produce StrategicObjectiveCandidates;
- resolve one active StrategicObjective;
- create a resolved StrategicEvaluationContext.

These steps are currently assembled directly by diagnostic tools.

Without a dedicated cycle coordinator, each future tool or runtime integration
could duplicate:

- source invocation;
- error handling;
- diagnostic preservation;
- resolver invocation;
- resolved-context construction.

However, the coordinator must not become a new decision component.

### Decision

A StrategicObjectiveCycle coordinates one complete advisory objective cycle.

It:

- receives an explicit StrategicGoal;
- receives one immutable domain snapshot;
- invokes one configured StrategicObjectiveCandidateSource;
- passes generated candidates to the StrategicObjectiveResolver;
- creates a new immutable StrategicEvaluationContext after successful
  resolution;
- returns a StrategicObjectiveCycleResult containing all intermediate
  diagnostics;
- performs no opportunity evaluation;
- performs no execution.

The first implementation supports one candidate source per cycle.

Multi-source candidate aggregation is deferred until at least two real
candidate sources exist.

The cycle is exposed only through isolated tests and diagnostic tools.

It is not called by the autopilot.

### Consequences

- Objective-cycle orchestration becomes reusable and testable.
- Diagnostic tools no longer need to assemble advisor and resolver behavior
  independently.
- Advisor and resolver responsibilities remain unchanged.
- Resolved strategic contexts are created consistently.
- Source and resolution failures remain observable.
- A later strategic decision cycle can consume the resolved context.
- Multi-source aggregation is not over-engineered before it is needed.
- Runtime behavior remains unchanged.

## Decision 0021

Strategic decision selection and strategic execution readiness are separate
responsibilities.

### Context

The framework can now:

- resolve an active StrategicObjective;
- evaluate domain StrategicOpportunities;
- compare executable opportunities;
- select one advisory StrategicDecision.

A selected decision identifies the currently preferred opportunity.

It does not prove that the decision is still safe and appropriate to execute
at a later instant.

Relevant facts may change between selection and execution, including:

- available money;
- configured financial reserve;
- active StrategicGoal or StrategicObjective;
- current RunState;
- cooldowns or waiting conditions;
- domain-specific blockers;
- decision freshness.

Placing these checks inside the StrategicDecisionEngine would mix opportunity
selection with execution timing.

Placing them only inside a domain executor would make the strategic approval
boundary implicit and difficult to diagnose.

### Decision

A StrategicExecutionReadinessEvaluator is introduced after the
StrategicDecisionEngine.

It receives:

- one complete StrategicDecisionCycleResult containing one selected decision;
- one fresh immutable StrategicExecutionReadinessSnapshot;
- explicit readiness options such as maximum decision age.

It returns one StrategicExecutionReadinessResult with one of these statuses:

- `ready`;
- `waiting`;
- `blocked`;
- `stale`;
- `invalid`.

The first evaluator validates only explicit shared facts:

- selected-cycle validity;
- decision-to-opportunity traceability;
- decision identity;
- StrategicGoal and StrategicObjective consistency;
- decision freshness;
- current affordability after preserving the configured reserve;
- explicit readiness conditions.

Status precedence is deterministic:

```text
invalid
> stale
> blocked
> waiting
> ready
```

Unknown required conditions are treated conservatively as blocking while
remaining separately visible in diagnostics.

The evaluator:

- does not compare opportunities;
- does not select another decision;
- does not alter the selected opportunity or domain plan;
- does not query repositories;
- does not invoke planners, managers, engines or executors;
- performs no side effects.

A `ready` result is advisory only.

It does not authorize execution by itself and does not replace the final plan
validation performed by a domain executor immediately before mutation.

The first version is exposed only through isolated tests and a diagnostic tool.

It is not called by the autopilot.

### Consequences

- Strategic selection remains focused on choosing the preferred opportunity.
- Execution timing becomes explicit, deterministic and diagnosable.
- Changed goals, objectives, budgets and stale decisions are detected before a
  future execution handoff.
- Waiting and blocking states remain distinct.
- Unknown readiness facts are never silently accepted.
- Domain-specific readiness observations can be added later without coupling
  them to the generic evaluator.
- Domain executors retain responsibility for immediate pre-mutation validation.
- Automatic strategic execution remains deferred.
- Runtime behavior remains unchanged.

## Decision 0022

The complete advisory strategic flow is coordinated by a diagnostic Strategic
Advisory Cycle.

### Context

The framework now contains three reusable advisory stages:

- StrategicObjectiveCycle;
- StrategicDecisionEngine;
- StrategicExecutionReadinessEvaluator.

Diagnostic tools can invoke those stages individually.

Without one coordinator, every future end-to-end diagnostic tool or later
runtime integration would need to duplicate:

- stage ordering;
- input handoff;
- short-circuit behavior;
- error preservation;
- readiness invocation conditions;
- final diagnostic assembly.

That duplication could create inconsistent interpretations of valid objective,
decision and readiness results.

However, a coordinator must not become a new strategic decision authority.

### Decision

A StrategicAdvisoryCycle coordinates one complete advisory strategic pass.

It:

- receives an explicit StrategicGoal and immutable stage inputs;
- invokes the StrategicObjectiveCycle first;
- invokes the StrategicDecisionEngine only when an objective was selected and
  a resolved StrategicEvaluationContext is available;
- invokes the StrategicExecutionReadinessEvaluator only when the decision cycle
  selected exactly one decision and a readiness snapshot is supplied;
- short-circuits deterministically when a stage cannot produce the required
  next-stage input;
- returns a StrategicAdvisoryCycleResult preserving every nested result;
- reports the stopping stage and a summary status;
- performs no strategic reasoning of its own;
- performs no execution.

The summary result may distinguish:

- unresolved objective;
- unavailable decision;
- readiness not evaluated;
- ready;
- not ready;
- cycle failure.

The summary must not replace, flatten or reinterpret the detailed status of a
nested stage.

The first implementation receives snapshots explicitly and does not collect
game state.

It is exposed only through isolated tests and one end-to-end diagnostic tool.

It is not called by the autopilot.

### Consequences

- The complete advisory strategic flow becomes reusable and testable.
- Diagnostic tools no longer duplicate stage assembly.
- Objective, decision and readiness responsibilities remain unchanged.
- Failure and ambiguity remain visible at their original stage.
- A missing readiness snapshot remains distinct from a blocked or waiting
  readiness result.
- Future approval or execution integration can consume one coherent advisory
  result without coupling directly to every internal stage.
- Automatic execution remains deferred.
- Runtime behavior remains unchanged.

## Decision 0023

Strategic execution approval and domain execution handoff are explicit and
separate from readiness and execution.

### Context

A ready advisory decision is not automatically approved for execution.

### Decision

A StrategicExecutionGateway validates an explicit manual approval and produces
an immutable StrategicExecutionHandoff. The gateway performs no domain
execution and remains isolated from the autopilot.

### Consequences

- Readiness and approval remain separate facts.
- Handoffs are traceable and immutable.
- Domain execution remains a downstream responsibility.
- Runtime behavior remains unchanged.

## Decision 0024

The first strategic execution integration is a domain-specific infrastructure
adapter and all adapters return a shared StrategicExecutionResult envelope.

### Context

The generic strategic pipeline can now select a decision, evaluate readiness,
validate approval and create a handoff.

The framework already contains a real operational subsystem for purchased
servers:

- InfrastructureOpportunityEvaluator;
- PurchasedServerPlanner;
- PurchasedServerExecutor;
- PurchasedServerExecutionResult.

Connecting the generic gateway directly to PurchasedServerExecutor would make
the strategy package depend on infrastructure details. Creating a generic
executor registry before a second domain exists would be premature.

The framework also needs a common post-execution representation, but domain
execution results must retain their typed detail.

### Decision

An InfrastructureStrategicExecutionAdapter is introduced inside
`framework/infrastructure`.

It:

- accepts an approved infrastructure StrategicExecutionHandoff;
- resolves the exact immutable PurchasedServerPlan referenced by the selected
  opportunity;
- validates handoff, opportunity and plan traceability;
- invokes PurchasedServerExecutor with explicit options;
- maps PurchasedServerExecutionResult to StrategicExecutionResult;
- preserves the complete typed PurchasedServerExecutionResult.

A shared StrategicExecutionResult contract is introduced in
`framework/strategy` as a generic immutable execution envelope.

Its supported summary statuses are:

```text
completed
partially-completed
failed
cancelled
stale
invalid
dry-run
```

The adapter must not:

- call InfrastructureOpportunityEvaluator;
- call PurchasedServerPlanner;
- recalculate or modify plans;
- choose another decision or executor;
- infer readiness or approval;
- know about other strategic domains.

The first version is manually invoked through an isolated tool and is not
called by the autopilot.

### Consequences

- The strategic architecture is validated against a real operational domain.
- Generic strategy remains independent from infrastructure execution details.
- Existing purchased-server executor safety remains authoritative.
- Future adapters can reuse StrategicExecutionResult without sharing domain
  execution logic.
- Typed domain results remain available for complete diagnostics.
- No generic adapter registry, queue or retry engine is introduced yet.
- Automatic infrastructure execution and autopilot integration remain
  deferred.

## Decision 0025

Augmentation observation is introduced before augmentation planning or
execution.

### Context

Infrastructure has validated the complete strategic architecture through one
real domain, including planning, opportunity evaluation and a manual execution
adapter.

The next objective is to verify that the strategic architecture can be reused
for augmentations without coupling the generic strategy package to
augmentation-specific rules.

Augmentations introduce domain characteristics that differ from purchased
servers:

- offers are distributed across factions;
- availability depends on faction membership and reputation;
- augmentations may have prerequisite relationships;
- ownership has installed and purchased-but-not-installed states;
- NeuroFlux Governor and future repeatable cases require multiplicity or level
  preservation;
- some observations depend on Singularity capabilities;
- purchasing, installation and reset are separate irreversible concerns.

Starting directly with a purchase planner would mix factual acquisition with
policy and would make unavailable game information difficult to diagnose.

### Decision

The augmentation domain begins with a dedicated observation increment.

It introduces:

- a read-only AugmentationRepository boundary;
- immutable AugmentationObservation models;
- an immutable AugmentationSnapshot;
- an AugmentationObserver;
- an AugmentationObservationResult with `complete`, `partial`, `unavailable`
  and `failed` statuses;
- isolated tests and a diagnostic tool.

The repository reads directly observable augmentation facts and reports
unavailable capabilities explicitly.

The observer assembles and normalizes those facts, preserves unknown values,
preserves repeatable ownership multiplicity and applies deterministic ordering.

The observer performs no purchase planning, strategic evaluation or execution.

The first implementation is not called by the Autopilot and is not registered
as a StrategicOpportunityEvaluator.

Purchasing, installation and reset remain separate future architectural
concerns.

### Consequences

- Augmentation planning will consume a stable, explicit factual snapshot.
- Missing Singularity access and partial observations remain diagnosable.
- Repeatable augmentations are represented without lossy boolean ownership.
- The augmentation domain can evolve incrementally without changing generic
  strategy contracts.
- Purchase policy remains independently testable from game-state acquisition.
- No generic cross-domain observation abstraction is introduced before a second
  domain demonstrates a genuine need for one.
- Runtime and Autopilot behavior remain unchanged.

## Decision 0026

Augmentation Observation v1 preserves capability state and supports trustworthy
partial snapshots.

### Context

The augmentation architecture already separates factual observation from
purchase planning.

The implementation still needs deterministic rules for:

- distinguishing an observed empty value from unavailable data;
- handling partial Singularity capability;
- deriving purchased-but-not-installed ownership;
- combining offers from several factions;
- deciding whether a snapshot is complete, partial, unavailable or failed.

Without explicit rules, repository implementations could silently convert
missing facts into empty collections or zero values. The observer could then
produce a plausible but incorrect snapshot and later planners would treat
unknown facts as real facts.

### Decision

Every logical augmentation repository read preserves three outcomes:

- available with an observed value;
- unavailable;
- failed.

The observer may produce a partial immutable snapshot from reliable facts.

It calculates purchased-but-not-installed ownership only as the multiset
difference between:

- all owned augmentations including purchases;
- installed augmentations.

The calculation is performed only when both observations are available.
Negative differences are invalid and are reported as failures.

Faction offers, prerequisites and other factual collections are normalized by
augmentation name and sorted deterministically. Normalization may merge
duplicate factual records, but it must preserve:

- every offering faction;
- ownership multiplicity;
- explicit unknown metadata;
- warnings and failures.

Observation status is aggregated as follows:

```text
all supported facts observed successfully
→ complete

trustworthy snapshot produced with unavailable or non-fatal failed facts
→ partial

required observation capability unavailable and no meaningful snapshot
→ unavailable

unexpected or structurally invalid state prevents a trustworthy snapshot
→ failed
```

A successful empty observation is never equivalent to an unavailable
observation.

The implementation remains domain-specific. No generic observation framework
is introduced.

### Consequences

- Future purchase planning can distinguish facts from missing information.
- Partial Singularity access remains useful and diagnosable.
- Repeatable augmentations are represented without losing multiplicity.
- Repository and observer behavior become deterministic and independently
  testable.
- Invalid ownership observations cannot be hidden by normalization.
- The implementation adds no purchase policy and does not alter runtime or
  Autopilot behavior.

## Decision 0027

Augmentation purchase planning consumes explicit targets and remains separate
from strategic target selection.

### Context

Augmentation Observation now provides a deterministic factual snapshot.

The next increment must determine whether a known desired augmentation set can
be purchased and in which order.

Augmentation planning differs from purchased-server planning because:

- augmentations form prerequisite graphs;
- the same augmentation may be offered by several factions;
- faction membership and reputation affect current eligibility;
- already purchased but not installed augmentations satisfy ownership;
- repeatable augmentations require multiplicity;
- each purchase changes the projected price of later purchases.

Allowing the planner to decide which augmentations are desirable would combine
strategic policy with dependency and budget calculation.

Ignoring sequential price escalation would produce plans that are not
financially valid.

### Decision

AugmentationPurchasePlanner receives:

- one immutable AugmentationSnapshot;
- one explicit AugmentationPurchasePlanningRequest;
- explicit desired augmentation targets;
- available money and financial reserve;
- an explicit AugmentationPricingModel or equivalent visible pricing
  configuration.

The planner:

- validates targets and multiplicity;
- removes already satisfied ownership;
- expands the prerequisite closure;
- rejects prerequisite cycles;
- identifies joined factions observed to offer each required augmentation;
- validates observed reputation eligibility;
- constructs a deterministic dependency-respecting purchase sequence;
- projects sequentially escalated prices;
- evaluates the complete plan against the spendable budget;
- returns an immutable AugmentationPurchasePlanningResult.

The planner may return:

```text
planned
nothing-to-plan
blocked
unaffordable
partial
invalid
failed
```

The planner does not select the strategic target portfolio.

It does not plan reputation work, purchase augmentations, install
augmentations, trigger resets, create StrategicOpportunities or integrate with
the Autopilot.

When several equivalent eligible factions can supply an augmentation, a stable
documented tie-break may be used only to make the plan reproducible.

No generic dependency-planning framework is introduced in v1.

### Consequences

- Purchase feasibility and ordering become deterministic and independently
  testable.
- Strategic target selection remains available to the later Augmentation
  Strategic Opportunity Evaluator.
- Unknown faction reputation or prerequisite data cannot be treated as
  satisfied.
- Purchased-but-not-installed augmentations prevent duplicate purchases.
- Repeatable augmentations preserve explicit target multiplicity.
- Plans account for the financial effect of purchase ordering.
- No irreversible action is introduced.
- Runtime and Autopilot behavior remain unchanged.

## Decision 0028

The first Augmentation Strategic Opportunity Evaluator adapts one explicit
target portfolio and does not discover or rank portfolios.

### Context

Augmentation Observation and Purchase Planning are complete.

The strategic layer needs an augmentation evaluator, but allowing it to inspect
all visible augmentations and invent a preferred portfolio would introduce
ranking, progression policy and hidden scoring in one step.

### Decision

The first evaluator receives exactly one explicit immutable
AugmentationTargetPortfolio per evaluation.

The portfolio declares targets, multiplicities, supported StrategicGoals,
aligned StrategicObjectives, StrategicClass and optional explicit typed
comparison evidence.

The evaluator validates applicability, builds a planning request from the
current context money and reserve, delegates planning to
AugmentationPurchasePlanner, maps `planned` to one executable opportunity, and
may map a complete `unaffordable` plan to one theoretical opportunity.

It returns no opportunity for `nothing-to-plan`, `blocked` or `partial`, and
preserves `invalid` and `failed` as evaluation failures.

Opportunity cost is the plan total projected cost. StrategicClass and alignment
come only from the portfolio.

The evaluator must not invent portfolios, rankings, ETA, ROI, expected-value
scores or implicit `required` classification. It performs no execution and
remains isolated from the Autopilot.

### Consequences

- Augmentations become a second complete advisory strategic domain.
- Target intent remains explicit and testable.
- The planner remains the sole authority for purchase feasibility.
- Cross-domain comparison remains in StrategicComparisonPolicy.
- Unsupported metrics remain absent rather than guessed.
- Portfolio discovery and multi-portfolio selection remain future work.
- Purchase, installation, reset and execution integration remain deferred.
- The next major milestone is Early BitNode Bootstrap runtime.

## Decision 0029

A dedicated Early BitNode Bootstrap Runtime performs a deterministic one-way handoff to the full Autopilot.

### Context

Infrastructure and Augmentations now provide two complete advisory strategic domains. A fresh BitNode may still lack enough Home RAM to launch the complete framework. Embedding startup branches in the Autopilot would mix deployment concerns with its normal control loop.

### Decision

Introduce a temporary Early BitNode Bootstrap Runtime using a low-cost immutable observation, explicit declarative stages, deterministic stage resolution, single-cycle RAM-bounded plans, bootstrap-safe operations, explicit handoff readiness and an immutable handoff.

Bootstrap preserves a configured Home reserve and reuses existing execution components where affordable. Lightweight bootstrap-specific components are permitted only when measured RAM constraints require them.

The first version may support discovery, rooting through available programs, lightweight worker deployment and lightweight execution. It does not invoke the strategic pipeline.

The final one-way transition requires fresh validation of the Autopilot script and dependencies, sufficient free Home RAM after reserve, valid bootstrap state and cleanup of incompatible bootstrap-managed processes. The full Autopilot contains no bootstrap stage logic, and fallback is outside v1.

### Consequences

- Fresh BitNode startup can be automated without weakening the full architecture.
- Deployment constraints remain separate from strategic decisions.
- Early behavior is deterministic, observable and testable.
- Existing components remain reusable where RAM permits.
- Handoff is explicit rather than implicit.
- Strategic runtime integration remains the next milestone.
- No new strategic domain is started.

## Decision 0030

The first strategic runtime integration invokes the existing advisory cycle on
an explicit cadence and records results without readiness or execution.

### Context

Early BitNode Bootstrap can now hand control to the full Autopilot. The
strategic architecture already contains objective resolution, domain
evaluation, comparison, readiness, approval and one infrastructure adapter.
Integrating all stages at once would combine observation, selection, readiness,
approval and mutation. Strategic reasoning also evolves more slowly than the
tactical loop.

### Decision

Introduce a StrategicRuntimeCoordinator invoked by the full Autopilot. It
delegates due-cycle evaluation to StrategicRuntimeScheduler, immutable input
assembly to StrategicRuntimeInputAssembler, and reasoning to the existing
StrategicAdvisoryCycle.

The first version supplies no automatic readiness snapshot by default and
records the complete advisory result in one immutable
StrategicRuntimeCycleRecord.

Cadence, freshness and retry behavior are explicit. Autopilot contains
orchestration only. Scheduling, input or advisory failures are recorded and do
not terminate the tactical loop.

The first version creates no approval, invokes no gateway or domain adapter,
mutates no ExecutionPolicy and executes no strategic action.

### Consequences

- Strategic reasoning becomes observable in live runtime conditions.
- Existing strategic contracts are reused unchanged.
- Tactical execution continues when strategy fails or abstains.
- Cadence and input freshness become explicit and testable.
- Automatic readiness remains the next independent increment.
- Approval and execution remain deferred.

## Decision 0031

Strategic runtime history is bounded, observational and never reused as current strategic truth.

### Context

The full Autopilot now invokes the advisory strategic cycle on explicit cadence
and produces StrategicRuntimeCycleRecords. A latest record alone is insufficient
to diagnose objective changes, opportunity changes, ambiguity, failures and
recovery over a long run. Unbounded or feedback-driven history would introduce
stale hidden state and increasing resource cost.

### Decision

Introduce one StrategicRuntimeHistoryStore in the runtime-integration boundary.
It appends immutable StrategicRuntimeCycleRecords, assigns monotonic sequence
numbers and applies an explicit bounded StrategicRuntimeHistoryPolicy.

The store returns immutable snapshots preserving original nested results, stable
order, retained/dropped counts and integrity diagnostics. A pure analyzer may
derive factual transitions and aggregate diagnostics.

History never influences scheduling, current observations, objective resolution,
decision selection, readiness, approval, ExecutionPolicy or execution.

Persistence remains lightweight and local. No event bus, database or generic
telemetry framework is introduced. Corruption and persistence failures remain
explicit and isolated from the tactical loop.

### Consequences

- Strategic runtime behavior becomes inspectable across cycles.
- Objective, opportunity, ambiguity and failure transitions become visible.
- Retention remains bounded and predictable.
- Fresh observations remain the only source of current strategic truth.
- Automatic readiness remains the next milestone.
- Approval and execution remain deferred.

## Decision 0032

Runtime readiness is assembled automatically from fresh shared observations but
does not imply approval or execution.

### Context

The Autopilot now runs advisory strategy and retains bounded history, but a
selected decision still ends at `readiness-not-evaluated`. The generic readiness
evaluator already exists and requires one fresh explicit snapshot.

### Decision

Introduce StrategicRuntimeReadinessInputAssembler and
StrategicRuntimeReadinessCoordinator in runtime-integration.

The assembler builds an immutable snapshot containing selected decision
identity, active goal/objective, current money, reserve, RunState, explicit
conditions, timestamp and diagnostics.

The coordinator runs only after exactly one selected decision and delegates to
the existing StrategicExecutionReadinessEvaluator. It returns one immutable
StrategicRuntimeReadinessRecord.

Unavailable, partial, stale or inconsistent facts cannot produce `ready`.
A `ready` result remains advisory. No approval is created, no gateway is called
and no domain adapter executes. Failures remain isolated from the tactical loop
and are retained in bounded history.

### Consequences

- Live runtime can distinguish ready, waiting, blocked, stale and invalid.
- Freshness, affordability and alignment are checked under live conditions.
- The generic readiness evaluator remains authoritative.
- Approval and execution remain separate and deferred.
- Controlled approval and execution integration becomes the next milestone.

## Decision 0033

The first automatic strategic execution path is Infrastructure-only, explicitly
approved by policy, dry-run by default and non-retrying.

### Context

Runtime now produces advisory decisions, bounded history and fresh readiness
results.

One selected Infrastructure decision may become `ready`, but readiness is not
approval and does not authorize mutation.

The generic StrategicExecutionGateway, InfrastructureStrategicExecutionAdapter
and PurchasedServerExecutor already exist and have been validated manually.

Integrating every strategic domain through a generic executor registry would be
premature because Infrastructure is the only domain with a complete execution
adapter.

Automatic retry after a partial mutation could also repeat purchases or
replacement actions without a fresh strategic cycle.

### Decision

Introduce one StrategicRuntimeApprovalPolicy and one
StrategicRuntimeExecutionCoordinator.

The first policy may approve Infrastructure opportunities only.

It uses explicit safeguards:

- allowed opportunity kinds;
- absolute and relative cost limits;
- financial reserve preservation;
- optional minimum measurable impact;
- readiness and approval freshness;
- execution cooldown;
- maximum attempt count;
- dry-run or explicitly enabled live mode.

The policy creates one explicit StrategicExecutionApproval only when all
configured safeguards are satisfied.

The coordinator then reuses:

- StrategicExecutionGateway;
- InfrastructureStrategicExecutionAdapter;
- PurchasedServerExecutor.

It does not recalculate plans or bypass final executor validation.

The default mode is dry-run.

Live execution requires explicit configuration.

The runtime prevents duplicate attempts for the same decision and opportunity.

Failed or partially completed execution is recorded but not retried
automatically in v1.

Approval rejection, gateway rejection and execution failure are non-fatal to
the tactical loop.

Augmentation execution and a generic executor registry remain outside this
milestone.

### Consequences

- BAF gains its first complete controlled strategic mutation path.
- Readiness, approval, handoff and execution remain separate and observable.
- Existing Infrastructure safety boundaries remain authoritative.
- Automatic execution begins with the only domain that has a validated adapter.
- Dry-run remains the safe default.
- Duplicate and automatic retry risks are constrained.
- Sustained runtime validation is required before expanding to another domain.

## Decision 0034

Early Game Runtime Progression is a full-Autopilot tactical maturity phase and
must not expand Bootstrap into a second Autopilot.

### Context

Bootstrap can start from a fresh BitNode and hand control to the full Autopilot.

In practice, the current post-reset behavior remains too weak:

- one lightweight loop may be deployed only on one host;
- `n00dles` may remain the effective hard-coded target;
- rooted external RAM is not fully exploited;
- manual script launches are still required to make meaningful progress.

Adding richer target, allocation and redeployment behavior directly to
Bootstrap would turn it into a second tactical runtime.

Proceeding immediately to more strategic execution would leave the primary
fresh-BitNode autonomy gap unresolved.

### Decision

Introduce Early Game Runtime Progression as an explicit tactical maturity phase
inside the full Autopilot lifecycle.

The phase begins after Bootstrap handoff and ends when one explicit
`normal-runtime` profile is reached.

It introduces:

- an immutable EarlyGameCapabilityObservation;
- declarative EarlyGameRuntimeProfiles;
- a deterministic profile resolver;
- an explicit XP, money or balanced target policy;
- one-cycle distributed deployment plans;
- an EarlyGameRuntimeCoordinator invoked by Autopilot.

The phase reuses existing TargetManager, RuntimeManager, RootEngine,
ThreadScheduler, ExecutionEngine, managers and workers whenever their measured
RAM cost permits.

It deploys workers across all eligible rooted hosts while preserving Home
reserve.

Target changes require explicit invalidity or measurable improvement.

The phase performs no strategic purchase and does not buy TOR, programs,
servers, Home upgrades or augmentations.

It does not modify Bootstrap stage logic and introduces no second Autopilot.

### Consequences

- Fresh-BitNode progression can continue without manual worker launches.
- Bootstrap remains small and focused on handoff.
- The full tactical architecture is exercised earlier in the run.
- External rooted RAM becomes useful immediately.
- Target and deployment behavior become deterministic and diagnosable.
- Early Program Acquisition may later be introduced as a separate strategic
  domain.
- Augmentation execution remains deferred until early-game autonomy is stable.

## Decision 0035

Functional gameplay autonomy takes precedence over further architectural
expansion, and milestone completion requires a demonstrated end-to-end run.

### Context

The framework contains extensive tactical, strategic, readiness, approval,
execution and diagnostic architecture.

A real BN5 run nevertheless required manual intervention for:

- TOR acquisition;
- port-opening program acquisition;
- faction work;
- augmentation purchases;
- effective tactical script launches.

The Autopilot continued running a lightweight loop on `foodnstuff` despite
substantial available RAM and existing Prepare, Money, XP and batch
capabilities.

It also reported Daedalus as the money bottleneck while the practical current
progression need was to accumulate augmentations, reset and repeat.

This demonstrates that implemented architecture and isolated tests do not by
themselves prove usable autonomy.

Proceeding with passive end-to-end validation or another domain would measure
or extend a functionally incomplete system.

### Decision

Suspend passive Fresh BitNode Autonomous Runtime Validation and further domain
expansion.

Promote Autopilot Functional Recovery v1 as the sole active milestone.

The milestone must reconnect and minimally extend existing components to
deliver one complete augmentation progression cycle:

```text
productive tactical execution
→ access capability acquisition
→ faction progression
→ explicit augmentation portfolio purchase
→ reset assessment
→ guarded installation and restart
→ productive post-reset execution
```

Target selection and execution-mode selection become one coordinated tactical
decision.

Lightweight loops are fallback-only and must yield to preparation and richer
engines as soon as measured capabilities permit.

The active operational objective follows an explicit repeatable progression
cycle. Daedalus and WorldDaemon remain long-term milestones and cannot override
unsatisfied earlier augmentation-cycle objectives.

When WorldDaemon becomes visible in the network graph, that observation marks
the final BitNode execution window. The tactical runtime may then prioritize
hacking XP for the final backdoor requirement.

Completion requires evidence from one real run with no hidden manual actions.
Tests, tools and documentation remain necessary but are not sufficient.

The implementation must prefer correction and activation of existing
components over new generic layers.

No FunctionalRecoveryCoordinator, generic workflow engine, new strategic
engine or telemetry platform is introduced.

All retained tools must be discoverable through one documented index.

### Consequences

- The roadmap is driven again by the product goal of autonomous BitNode
  progression.
- Existing abstractions must demonstrate operational value.
- Early-game, tactical and strategic transitions are reviewed together.
- TOR, programs, faction work, augmentation purchase and reset become immediate
  functional priorities.
- Passive validation is deferred until the runtime performs the correct
  gameplay journey.
- Future milestones require real-run evidence, not only architectural
  completeness.

## Decision 0036

Autopilot Functional Recovery is delivered through four ordered vertical slices,
and BitNode-specific domains remain deferred unless they block the generic
recovery loop.

### Context

Decision 0035 made Functional Recovery the sole active milestone because a real
BN5 run exposed a gap between implemented architecture and gameplay autonomy.

The milestone includes several dependent outcomes: productive tactical
execution, access capability acquisition, faction progression, augmentation
purchase, reset and productive restart.

Attempting all outcomes in one undifferentiated implementation step would make
failures difficult to isolate and could encourage another generic orchestration
layer.

The current run now takes place in BN2, which exposes Gang as a potentially
valuable BitNode-specific mechanic. Opening a Gang domain immediately would,
however, resume architectural expansion before the generic Autopilot loop has
demonstrated productive execution.

### Decision

Autopilot Functional Recovery v1 remains one end-to-end milestone and one final
acceptance gate.

Its implementation and live validation are ordered into four vertical slices:

1. Productive Tactical Runtime;
2. Access and Root Expansion;
3. Faction and Augmentation Cycle;
4. Reset and Productive Recovery.

Each slice must produce observable gameplay value in a real run before the next
slice begins.

The slices:

- reuse existing architecture;
- do not create new runtime layers;
- do not create a FunctionalRecoveryCoordinator;
- do not create a workflow engine, step registry or second Autopilot;
- do not weaken the complete end-to-end milestone gate.

The current BitNode is treated as a validation environment.

A BitNode-specific mechanic may become a new domain before Functional Recovery
completes only when real evidence demonstrates that the mechanic directly
blocks one required generic recovery outcome and an explicit architectural
decision approves the exception.

For the current BN2 run, Gang is classified initially as non-blocking domain
debt and a possible next-domain candidate. Gang-specific logic must not be
inserted into generic tactical, progression, faction or augmentation components.

Manual Gang activity must be recorded separately. It does not count as
Functional Recovery automation, but it does not invalidate the milestone unless
it conceals manual intervention inside the milestone scope.

Manual TOR or program acquisition, worker launch, faction work, augmentation
purchase, installation or restart remains a failure of the relevant recovery
gate.

### Consequences

- The first implementation focus is Productive Tactical Runtime.
- Runtime capability activation, target/mode coordination, preparation and
  richer engines are validated before progression mutations.
- Later failures can be attributed to a specific functional boundary without
  adding another orchestration abstraction.
- BN2 provides real-run evidence while Gang remains deferred.
- Gang may be selected as the next domain only after Functional Recovery, based
  on measured value and blockers.
- The roadmap remains focused on one product outcome: autonomous progression.
