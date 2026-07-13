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

## In Progress

### Augmentation Purchase Planner v1

Definition of completion:

* consumes immutable AugmentationSnapshot instances only;
* receives an explicit target augmentation set and does not select strategic
  targets;
* subtracts already owned installed and purchased-but-not-installed
  multiplicity;
* expands and validates the complete prerequisite closure;
* rejects prerequisite cycles and structurally incomplete observations;
* assigns every projected purchase to one joined eligible offering faction;
* treats unknown reputation and unknown metadata conservatively;
* projects sequential purchase price escalation through an explicit pricing
  model;
* preserves the configured financial reserve;
* produces deterministic immutable plans and complete diagnostics;
* distinguishes planned, nothing-to-plan, blocked, unaffordable, partial,
  invalid and failed outcomes;
* includes isolated tests and a read-only diagnostic tool;
* introduces no purchase execution, installation, reset, StrategicOpportunity
  or Autopilot integration.

Completion gate:

* implementation summary reviewed;
* all dedicated and existing tests passing;
* diagnostic plans manually inspected against live Bitburner observations;
* architecture review confirms that the planner contains no target-selection
  or strategic-value policy.

Only after this gate is satisfied may the Augmentation Strategic Opportunity
Evaluator v1 become the active milestone.


## Next Milestone

Complete the first reusable strategic domain after Infrastructure.

1. Augmentation Strategic Opportunity Evaluator v1

At this point, the strategic architecture will have two complete advisory domains:

* Infrastructure
* Augmentations

No execution integration is introduced yet.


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
