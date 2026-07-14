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
* Early BitNode Bootstrap Runtime v1

## In Progress

### Strategic Runtime Integration — Advisory Cycle v1

Definition of completion:

* the full Autopilot invokes one dedicated StrategicRuntimeCoordinator;
* explicit scheduling controls strategic cadence;
* immutable goal, progression, context and evaluator inputs are assembled;
* missing, partial and stale inputs remain explicit;
* the existing StrategicAdvisoryCycle is invoked without duplicating rules;
* the complete nested result is preserved in StrategicRuntimeCycleRecord;
* deterministic runtime diagnostics expose the latest result;
* a selected decision remains `readiness-not-evaluated` by default;
* strategic failures do not stop the tactical loop;
* no approval, gateway, execution or tactical policy mutation is introduced;
* isolated tests and one runtime-equivalent diagnostic tool are included.

Completion gate:

* all existing and dedicated tests passing;
* cadence and runtime/RAM overhead measured;
* live Autopilot demonstrates tactical continuation during success, ambiguity,
  no-opportunity and failure;
* architecture review confirms Autopilot contains orchestration only.


## Next Milestone

Complete Strategic Runtime Integration — Advisory Cycle v1.

## Next Major Milestone

Continue strategic runtime integration incrementally.

Remaining increments:

1. Runtime diagnostic reporting and history;
2. Automatic readiness snapshot assembly and evaluation;
3. Controlled approval and execution integration.

## Following Milestone

Begin the next increment only after advisory runtime integration is stable.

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
