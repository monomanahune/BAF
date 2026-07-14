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
* Strategic Runtime Integration — Advisory Cycle v1
* Strategic Runtime Diagnostics and History v1
* Strategic Runtime Readiness Integration v1

## In Progress

### Controlled Strategic Approval and Infrastructure Execution Integration v1

Definition of completion:

* execution is considered only after runtime readiness is exactly
  `evaluated-ready`;
* one explicit immutable approval policy supports Infrastructure only;
* policy safeguards include domain, opportunity kind, cost, spendable-budget
  ratio, reserve, freshness, cooldown, attempt count and dry-run mode;
* approval creates one traceable StrategicExecutionApproval;
* the existing StrategicExecutionGateway is reused unchanged;
* the existing InfrastructureStrategicExecutionAdapter is reused unchanged;
* PurchasedServerExecutor final validation remains authoritative;
* duplicate execution attempts for one decision and opportunity are prevented;
* dry-run is the default;
* live execution requires explicit configuration;
* failed or partially completed mutations are not retried automatically;
* all nested approval, handoff and execution results enter bounded history;
* rejection and execution failures do not stop the tactical loop;
* no Augmentation execution and no generic executor registry are introduced;
* isolated tests and one diagnostic/manual execution tool are included.

Completion gate:

* all existing and dedicated tests passing;
* dry-run path validated in live runtime;
* one explicitly enabled live Infrastructure execution validated under safe
  conditions;
* duplicate prevention and cooldown inspected;
* RAM and execution overhead measured;
* architecture review confirms that planning, readiness, approval, gateway and
  execution remain separate.


## Next Milestone

Complete Controlled Strategic Approval and Infrastructure Execution Integration
v1.

## Next Major Milestone

Validate one complete autonomous Infrastructure strategic loop in sustained
runtime before expanding execution to another strategic domain.

## Following Milestone

After sustained validation, decide between:

1. Augmentation purchase execution architecture;
2. Augmentation installation and reset architecture;
3. the next strategic domain.

No parallel execution milestone should start before this one is stable.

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
