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
* Controlled Strategic Approval and Infrastructure Execution Integration v1
* Early Game Runtime Progression v1 implementation

## In Progress

### Autopilot Functional Recovery v1

Purpose:

Restore the primary product outcome before adding more architecture:

```text
From an Autopilot-capable run state, progress autonomously through one complete
augmentation cycle and resume productive execution after reset.
```

The milestone remains one end-to-end acceptance gate, but implementation and
validation proceed through four ordered vertical slices.

#### Slice 1 — Productive Tactical Runtime — IMPLEMENTED AND LIVE-VALIDATED

Observable outcome:

```text
The Autopilot leaves lightweight fallback as soon as a richer measured engine
is affordable, prepares targets when required and exploits all eligible rooted
RAM productively.
```

Completion criteria:

* base and optional runtime RAM costs are measured;
* RuntimeCapabilitySet reflects currently affordable capabilities;
* target and execution mode are selected together;
* `loop.js` or equivalent remains fallback-only;
* PrepareEngine runs when the selected target requires preparation;
* MoneyEngine or XPEngine activates after preparation when affordable;
* batch execution activates only when its complete atomic allocation fits;
* every eligible rooted host is considered while preserving Home reserve;
* planned versus actual RAM, host count, thread count and throughput are visible;
* target changes follow explicit validity or measurable-improvement rules;
* one real BN2 run demonstrates fallback-to-prepare and prepare-to-richer-engine transitions without manual worker launch.

Corrective saturation extension — IMPLEMENTED, LIVE VALIDATION PENDING:

* a prepared target keeps its independent 30 percent safe simultaneous-hack cap;
* residual money RAM spills deterministically to additional prepared targets ranked by expected money per GB-second;
* all selected target batches share one atomic distributed allocation plan;
* residual capacity may prepare one secondary target for a later portfolio;
* final safe per-host fragments are recycled into XP and reclaimed at the next money cycle boundary;
* active one-shot money workers are not interrupted by transient post-hack target observations;
* portfolio budget, targets, groups, expected throughput and residual RAM are explicit diagnostics.

#### Slice 2 — Access and Root Expansion — IMPLEMENTED AND FUNCTIONALLY LIVE-VALIDATED

Observable outcome:

```text
The Autopilot acquires required access capabilities safely and automatically
turns newly rootable servers into usable distributed capacity.
```

Completion criteria:

* TOR and missing required port-opening programs are observed and planned;
* purchase order, cost, budget and reserve are explicit;
* mutation validates the exact plan immediately before purchase;
* RootEngine re-runs after capability acquisition;
* newly rootable servers are incorporated automatically;
* distributed deployment expands without consuming Home reserve;
* purchase or root failures remain traceable and non-fatal to tactical execution.

Implemented scope:

* TOR, program ownership, Dark Web prices, Home money and network root impact are observed explicitly;
* one immutable acquisition plan selects at most one useful item with deterministic RAM/server/cost/canonical comparison;
* a 250,000 reserve, observation cadence, attempt cooldown, plan age and optional maximum cost are centralised configuration;
* exact ownership, price, money, reserve, capability and network impact are revalidated immediately before mutation;
* successful ownership is verified, RootEngine is rerun and a complete post-root observation is produced;
* the existing RuntimeManager and ThreadScheduler incorporate new rooted hosts on the following normal tactical allocation;
* failures and budget waiting do not terminate productive tactical execution;
* when `access-runtime.js` cannot fit on any rooted host, a smaller supervised prerequisite runtime plans, revalidates and buys exactly one minimum-fit purchased server through the existing PurchasedServerExecutor while tactical work continues;
* the capacity prerequisite preserves the same financial reserve and Home RAM reserve, performs no implicit deletion or upgrade, and exposes its waiting, validation, purchase and verification diagnostics;
* fast pending-access supervision reclaims only BAF-managed tactical RAM on one suitable host before considering another capacity purchase;
* a running access runtime terminates the capacity prerequisite even when no second free runtime-sized slice remains;
* a bounded current-run evidence snapshot records access/capacity transitions and distributed capacity before/after without influencing runtime decisions;
* the existing read-only access diagnostic exposes current state, runtime capacity, validation/purchase/root results, new-host integration and live-evidence readiness;
* local typecheck and 68 deterministic Slice 2 cases pass; the expanded 71-script Bitburner suite remains part of the live preflight.

The BN2 functional run demonstrated an automatically planned, validated and
verified `SQLInject.exe` purchase, complete RootEngine expansion, rooted hosts
increasing from 41 to 70, usable hosts increasing from 33 to 44, 784 GB of new
usable RAM and normal tactical work on every newly usable host. The TOR
ownership correction was hot-deployed during that run, so a clean replay
remains required in the final end-to-end recovery regression but no longer
blocks Slice 3 implementation.

#### Slice 3 — Hacking Training, Faction and Augmentation Cycle

Observable outcome:

```text
The Autopilot supplements distributed XP with safe university training when
an explicit hacking prerequisite blocks progression, hands off to the required
faction action at the exact threshold and purchases one explicit augmentation
portfolio.
```

Completion criteria:

* the one-thread `mem autopilot-v2.js` cost remains at or below 32 GB, including transitive imports;
* Singularity-heavy training, faction and augmentation logic is isolated behind a supervised optional runtime when required by that ceiling;
* RunProgressionCycle prevents premature Daedalus or WorldDaemon priority;
* RunProgressionCycle orders `hacking-training → faction-access → faction-reputation → augmentation-acquisition`;
* the training target is an explicit faction, coordinated money-target or configured milestone requirement, never a fixed universal level or opaque score;
* current hacking level, target source, player work, city, university capability, course, money, reserve and tactical throughput are observed explicitly;
* one immutable HackingTrainingPlan selects at most one of travel, course start, course continuation, owned-course stop or distributed-XP fallback;
* the exact plan is revalidated immediately before mutation and travel never chains directly into course start without a new observation;
* university cost and configured runway cannot consume the financial reserve;
* tactical money and distributed XP execution continue while the player studies;
* unrelated player work is never stopped; only a verified BAF-owned course may be stopped;
* reaching the exact target level stops BAF-owned study and enables the next faction phase;
* unavailable Singularity, insufficient money, runtime-capacity failure or player-action conflict remains explicit and falls back without stopping tactical production;
* a relevant faction invitation is accepted safely when applicable;
* one supported faction work action starts and stops from explicit conditions;
* one explicit AugmentationTargetPortfolio is configured;
* AugmentationPurchasePlanner remains the sole planning authority;
* purchase execution follows the exact immutable plan;
* reserve and final affordability are validated;
* completed, skipped and failed purchases are preserved;
* no hidden retry or portfolio discovery is introduced.

The Slice 3 live scenario must demonstrate a low-hacking start or
post-augmentation state progressing through:

```text
productive tactical XP/money
→ automatic university training toward an explicit threshold
→ tactical workers remaining active
→ exact threshold reached
→ automatic study stop
→ faction invitation or faction work
→ exact augmentation portfolio purchase
```

If university capability is unavailable in the validation environment, the
fallback path must be demonstrated but cannot by itself validate the
university mutation path.

#### Slice 4 — Reset and Productive Recovery

Observable outcome:

```text
The Autopilot evaluates reset value, installs safely, restarts through Bootstrap
and resumes productive execution without manual script launches.
```

Completion criteria:

* AugmentationResetAssessment distinguishes continue, prepare and ready states;
* installation requires explicit valid restart configuration;
* mutation is guarded and traceable;
* Bootstrap restarts after installation;
* full Autopilot handoff succeeds;
* productive target execution resumes and is measured after reset;
* no manual installation, restart or worker launch is hidden in the evidence.

#### Milestone completion gate

Autopilot Functional Recovery v1 is complete only when all four slices pass and
one real run demonstrates the complete journey:

```text
productive tactical execution
→ access capability acquisition
→ faction progression
→ explicit augmentation portfolio purchase
→ reset assessment
→ guarded installation and restart
→ productive post-reset execution
```

Additional requirements:

* all existing and dedicated tests pass;
* every retained tool is documented with exact command, arguments, prerequisites, mutation risk and expected output;
* actual throughput is compared with the previous persistent lightweight-loop behavior;
* every manual intervention inside the milestone scope is treated as a failed completion gate;
* architecture review confirms that existing components were activated or minimally extended rather than wrapped in new abstraction layers.

### BN2 validation scope

BN2 is the current real-run validation environment.

Gang automation is not part of Autopilot Functional Recovery v1 unless run
evidence demonstrates that it directly blocks a required generic recovery
outcome.

Until then:

* Gang remains documented BitNode-specific domain debt;
* Gang is a candidate for the next expansion after recovery;
* no Gang-specific heuristic is added to generic tactical, progression, faction or augmentation components;
* manual Gang activity, if any, is recorded separately and is not counted as recovery automation;
* manual TOR, program, faction, augmentation, reset or worker actions still fail the recovery gate.

## Next Milestone

Implement Slice 3 — Hacking Training, Faction and Augmentation Cycle while
preserving the 32 GB base Autopilot ceiling. The next complete recovery run
must also replay the corrected Slice 2 path from a clean start.

## Next Major Milestone

Complete Autopilot Functional Recovery v1 through the live Slice 2 gate, then
Slices 3 and 4.

## Following Milestone

Run sustained autonomous validation only after the complete functional recovery
gate is satisfied.

Then choose exactly one next expansion from evidence gathered during the
recovered BN2 run:

1. Gang domain, if BN2 evidence identifies it as the highest material blocker;
2. broader augmentation portfolio strategy;
3. additional reset optimization;
4. another strategic domain.

No new strategic domain or passive validation layer starts before Functional
Recovery is complete.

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
