# 08 - Roadmap

## Completed

* Execution Engine
* Thread Scheduler
* XP Engine
* Share Engine
* Prepare Engine
* Money Manager
* XP Manager
* Share Manager
* Infrastructure Manager
* Runtime Manager
* Target Manager
* Faction Manager / Faction Engine split
* Infrastructure upgrade analysis
* Bottleneck Analyzer
* Progress subsystem
* Purchased Server Planner
* Purchased Server Plan Validation
* Purchased Server Executor
* Strategic Decision Models
* Infrastructure Strategic Opportunity Evaluator
* Strategic Decision Engine v1
* Strategic Comparison Policy v1
* Strategic Objective Resolver v1
* BitNode Progression Objective Advisor v1
* Strategic Objective Cycle v1
* Strategic Execution Readiness v1
* Strategic Advisory Cycle v1
* Strategic Execution Gateway v1
* Infrastructure Strategic Execution Adapter v1
* Augmentation Observation architecture v1
* Augmentation Observation implementation v1
* Augmentation Purchase Planner v1

## In Progress

### Augmentation Strategic Opportunity Evaluator v1

Definition of completion:

* remains domain-specific and implements the shared evaluator contract;
* consumes one immutable AugmentationSnapshot and one explicit target
  portfolio;
* validates explicit StrategicGoal and StrategicObjective applicability;
* delegates purchase feasibility, prerequisites, faction, pricing and budget
  rules to AugmentationPurchasePlanner;
* maps `planned` to at most one executable opportunity;
* maps a complete `unaffordable` plan to at most one theoretical opportunity;
* maps nothing-to-plan, blocked and partial to explicit no-opportunity
  diagnostics;
* preserves invalid and failed planner diagnostics as evaluation failures;
* preserves complete portfolio, snapshot, request and plan traceability;
* exposes only explicit strategic class, alignment and supported typed metrics;
* introduces no portfolio discovery, ranking, execution, installation, reset or
  Autopilot integration;
* includes isolated tests and one read-only end-to-end diagnostic tool.

Completion gate:

* implementation summary reviewed;
* all dedicated and existing tests passing;
* one diagnostic cycle inspected with Infrastructure and Augmentation
  evaluators;
* architecture review confirms that no unsupported ROI, ETA or portfolio
  selection policy was introduced.

When this gate is satisfied, the first complete advisory Augmentation domain is
finished and the next major milestone becomes Early BitNode Bootstrap runtime.


## Next Milestone

Complete the first reusable strategic domain after Infrastructure by finishing
the active Augmentation Strategic Opportunity Evaluator v1.

At completion, the strategic architecture will have two complete advisory
domains:

* Infrastructure
* Augmentations

No Augmentation execution integration is introduced.


## Next Major Milestone

Make the framework capable of autonomously starting a new BitNode.

Objectives:

* introduce an Early BitNode Bootstrap runtime;
* support execution on the initial Home RAM;
* progressively unlock existing framework capabilities;
* perform a deterministic handoff to the full Autopilot when enough RAM becomes available.

The objective is to validate the deployment architecture without modifying the strategic architecture.


## Following Milestone

Integrate the existing strategic pipeline into the runtime.

Incremental integration:

1. Advisory Strategic Cycle
2. Diagnostic reporting
3. Automatic readiness evaluation
4. Controlled execution integration

The first integration remains conservative and observable.


## Future Strategic Domains

Only after the previous milestones are completed:

1. Hacknet
2. Sleeves
3. Gang
4. Corporation
5. Bladeburner

Each new domain follows the established pattern:

```text
Observation
        ↓
Planner
        ↓
Strategic Opportunity Evaluator
        ↓
Execution Adapter
```

## Future Improvements

* ETA-based investment optimisation
* Automatic infrastructure upgrades
* Dynamic portfolio allocation
* Adaptive XP target selection
* Multi-objective optimisation

## Backlog

Potential future ideas:

* Stock Market integration
* Coding Contracts solver
* Stanek Manager
* Sleeve specialisation strategies
* Crime optimisation
* Custom goals

## Long Term

A fully autonomous BitNode player capable of completing BitNodes from a fresh start to WorldDaemon destruction without manual intervention.
