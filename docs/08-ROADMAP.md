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
* Augmentation Strategic Opportunity Evaluator v1

## In Progress

### Early BitNode Bootstrap Runtime v1

Definition of completion:

* starts from the minimum practical fresh-BitNode Home RAM footprint;
* observes Home RAM, dependencies and basic network/root capability through a low-cost immutable snapshot;
* resolves one explicit declarative stage deterministically;
* builds one-cycle plans bounded by stage RAM and Home reserve;
* reuses existing components when they fit and adds lightweight bootstrap-specific components only for measured RAM constraints;
* progressively enables network discovery, rooting and lightweight execution;
* preserves blocked, skipped, ambiguous and failed diagnostics;
* evaluates full-Autopilot readiness from fresh facts;
* stops incompatible bootstrap-managed processes before handoff;
* performs one explicit one-way handoff;
* includes isolated tests, a read-only simulator and one production bootstrap entry point;
* introduces no strategic pipeline integration and no new strategic domain.

Completion gate:

* implementation summary and measured RAM footprint reviewed;
* all existing and dedicated tests passing;
* fresh-BitNode startup manually validated;
* stage progression and handoff diagnostics inspected;
* architecture review confirms Bootstrap is not a second Autopilot and duplicates no business rules.


## Next Milestone

Complete Early BitNode Bootstrap Runtime v1.

This milestone validates deployment/runtime architecture without modifying strategic architecture.

## Next Major Milestone

Integrate the existing strategic pipeline into the runtime after Bootstrap v1 is complete.

## Following Milestone

Continue strategic runtime integration incrementally.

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
