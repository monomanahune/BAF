# 06 - Autopilot

## Responsibility

The Autopilot is the single orchestration loop of the framework.

It never performs business logic directly.

It coordinates the following pipeline:

1. Refresh GameContext
2. Determine RunState
3. Analyse Bottleneck
4. Build ExecutionPolicy
5. Invoke Managers
6. Measure progress

## Rules

- Never call ns.exec() directly.
- Never contain game-specific heuristics.
- Delegate every responsibility.
- Keep the one-thread `autopilot-v2.js` RAM cost at or below 32 GB, including
  all transitive static imports.

## Control Loop

```text
while(true)
    refresh context
    analyse
    build policy
    managers
    sleep
```

The loop must remain deterministic.

## Bootstrap relationship

```text
Fresh BitNode
    ↓
Early BitNode Bootstrap Runtime
    ↓
Explicit BootstrapHandoff
    ↓
Full Autopilot
```

Bootstrap exists before and outside the normal Autopilot loop. It may launch the full Autopilot only when handoff readiness is `ready`. The Autopilot contains no bootstrap stage logic. The first version has no fallback to Bootstrap, and the Autopilot entry point remains independently launchable.

## Strategic advisory integration

After Bootstrap handoff, the full Autopilot may invoke one dedicated
StrategicRuntimeCoordinator.

Conceptual loop:

```text
while(true)
    refresh tactical context
    analyse tactical state
    build execution policy
    invoke managers
    measure tactical progress

    ask StrategicRuntimeCoordinator for a due advisory cycle
    record advisory result when produced

    sleep
```

Autopilot must not assemble strategic inputs, resolve objectives, invoke domain
evaluators directly, compare opportunities, construct readiness conditions,
approve or execute decisions, or alter tactical policy from an advisory result
in v1.

Strategic integration failure does not stop the tactical loop. The first
increment records advisory results only.

## Strategic diagnostic history

After a StrategicRuntimeCycleRecord is produced, Autopilot delegates retention
to one StrategicRuntimeHistoryStore. Autopilot does not interpret history,
choose a past decision, alter cadence from history content, or infer readiness
from repeated results. History-store failure must not terminate the tactical
loop.

## Strategic readiness integration

After a runtime advisory record selects exactly one decision, Autopilot may
invoke one StrategicRuntimeReadinessCoordinator and append its diagnostic
record to history.

Autopilot must not assemble readiness facts, interpret conditions, convert
`ready` into approval, call the gateway, invoke an executor or alter tactical
policy. Readiness failure remains non-fatal.

## Controlled Infrastructure strategic execution

After one runtime readiness record is `evaluated-ready`, the Autopilot may
invoke one StrategicRuntimeExecutionCoordinator.

Conceptual flow:

```text
strategicRecord =
    strategicRuntimeCoordinator.runIfDue(...)

readinessRecord =
    strategicRuntimeReadinessCoordinator.evaluateIfApplicable(strategicRecord)

executionRecord =
    strategicRuntimeExecutionCoordinator.executeIfApproved(
        strategicRecord,
        readinessRecord
    )

append all diagnostics to bounded history
```

The Autopilot must not:

- evaluate approval rules;
- construct StrategicExecutionApproval;
- call StrategicExecutionGateway directly;
- resolve Infrastructure plans;
- invoke PurchasedServerExecutor directly;
- retry failed execution automatically;
- alter tactical policy from execution results.

The tactical loop continues after approval rejection, dry-run, completion,
partial completion or failure.

## Early-game runtime progression

After Bootstrap handoff, the full Autopilot first delegates runtime maturity
handling to one EarlyGameRuntimeCoordinator.

Conceptual loop:

```text
while(true)
    refresh tactical context

    earlyGameResult =
        earlyGameRuntimeCoordinator.runIfEarlyGame(...)

    if earlyGameResult.profile != normal-runtime:
        record early-game diagnostics
        continue normal loop timing

    run normal tactical pipeline
    run strategic runtime integration
    sleep
```

The exact integration may allow shared tactical steps in both phases, but the
Autopilot must call one coordinator rather than contain profile rules itself.

The EarlyGameRuntimeCoordinator must not:

- hard-code `n00dles`;
- launch `loop.js` directly;
- enumerate execution hosts itself;
- decide XP versus money from hidden thresholds;
- buy TOR, programs, servers or augmentations;
- contain profile-transition rules.

Early-game failures remain non-fatal to the control loop.

## Functional recovery behavior

Until Autopilot Functional Recovery v1 is validated, the normal loop must make
capability activation and current progression phase visible.

Conceptual loop:

```text
while(true)
    refresh observations
    resolve affordable RuntimeCapabilitySet
    resolve current RunProgressionCycle
    select target and execution mode together
    invoke the corresponding existing manager or engine
    invoke due progression actions through explicit domain boundaries
    measure actual RAM use, XP rate and money rate
    record concise operational diagnostics
    sleep
```

The Autopilot must not import every optional subsystem eagerly when that import
prevents useful earlier execution.

Optional expensive capabilities must be invoked through boundaries that keep
the base control loop launchable at the minimum practical RAM.

For Functional Recovery, that requirement is exact: `mem autopilot-v2.js` for
one thread must never exceed 32 GB. Singularity-backed progression imports are
isolated in supervised optional runtimes whenever importing them into the base
entry would violate that ceiling.

Operational diagnostics must state at least:

- current progression phase;
- current tactical purpose;
- selected target;
- selected execution mode;
- whether preparation is required;
- allocated and actually used RAM;
- active threads and hosts;
- next progression action;
- reason an action is blocked.

The Autopilot must not repeatedly report Daedalus as the immediate bottleneck
while an earlier augmentation progression cycle is active.

When `w0r1d_d43m0n` is visible in the network graph, the Autopilot treats the
run as final BitNode execution and may apply an XP-heavy tactical RAM policy
for the final hacking requirement.

## Functional recovery slice activation

Autopilot Functional Recovery is integrated incrementally without changing the
single-loop responsibility.

During Slice 1, the Autopilot must first prove this transition:

```text
lightweight-fallback
    ↓ richer capability becomes affordable
prepare, when target state requires it
    ↓ target prepared
money-engine | xp-engine | batch
```

An already running fallback worker is not evidence that fallback remains the
correct mode. Capability, target state and expected throughput are recomputed.

Autopilot diagnostics must make the slice gate visible by reporting:

- active recovery slice;
- resolved RuntimeCapabilitySet;
- candidate target/mode pairs and exclusions;
- selected TargetExecutionDecision;
- required and completed preparation;
- planned and actual RAM;
- active hosts and threads;
- measured money or XP throughput;
- reason the runtime cannot leave fallback mode.

When one prepared money target reaches its independent safe batch saturation,
unused money RAM is not abandoned. MoneyManager requests one immutable
multi-target portfolio from the tactical decision layer. Prepared targets are
ordered explicitly by expected money per GB-second, then expected money per
second, smaller complete-batch RAM and stable hostname. Each target retains its
own 30 percent simultaneous hack cap. One combined execution plan is allocated
atomically through the existing ThreadScheduler and ExecutionEngine.

The portfolio fills the best target to its safe cap, then the next target,
until no complete batch fits. Remaining money RAM may prepare one deterministic
secondary target for a later cycle. Any final per-host fragment still free
after batch and preparation planning is merged into the XP budget for that
cycle. Overflow XP workers are stopped and recreated only when the next money
batch cycle needs to reclaim its budget. Running one-shot money workers retain
the current decision until they finish, so temporary post-hack target state
cannot kill the corresponding grow/weaken recovery workers. XP always keeps at
least its explicit policy share.

Diagnostics expose every portfolio target, group count, planned RAM, expected
money rate and expected money per GB-second, together with aggregate money
budget, planned RAM and residual RAM.

During Slice 2, the Autopilot supervises `access-runtime.js` through the
existing OptionalRuntimeManager and ExecutionEngine. This isolates the
Singularity RAM cost from the 32 GB-capable Autopilot import graph. The access
runtime is a specialised domain process, not a second Autopilot: it never
selects tactical targets and never launches workers.

If no rooted host can contain that monolithic runtime, the Autopilot supervises
the smaller `access-capacity-runtime.js` through the same boundary. That
specialised prerequisite process observes the exact access-runtime RAM,
selects the smallest valid power-of-two purchased server that can contain it,
waits without stopping tactical production, then delegates one exact purchase
to the existing PurchasedServerExecutor. It does not run the general
Infrastructure optimisation policy and exits as soon as capacity exists or
the planned server is verified. On the following supervision pass,
`access-runtime.js` is deployed normally on the new host.

The capacity purchase has its own immutable plan, immediate re-observation,
price/budget/reserve/slot/hostname validation, one-attempt limit and cooldown.
It never deletes or silently upgrades a server when purchased-server slots are
full. The default policy is centralised in
`FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION`: automatic purchase is
enabled, the shared 250,000 reserve and 32 GB Home reserve are preserved, both
cadence and failed-attempt cooldown are explicit, and there is no additional
maximum purchase cost. For the observed 84.55 GB access runtime, this means one
128 GB server rather than an arbitrary budget-maximising infrastructure plan.

While access remains unavailable, supervision runs on the fast tactical loop
rather than waiting for the normal 30 second steady-state cadence. Optional
runtime observation distinguishes immediately free RAM from RAM occupied only
by BAF-managed tactical workers. If one host becomes suitable after reclaim,
RuntimeManager stops managed workers only on that host and the normal optional
runtime pipeline launches `access-runtime.js` before tactical redeployment.
The capacity prerequisite also exits when it observes that the access runtime
is already running, even when that runtime consumes the host's remaining free
slice. These rules prevent tactical redeployment from causing repeated
capacity-server purchases.

Its explicit cycle is:

```text
complete access/network/Home observation
    ↓
immutable single-item acquisition plan
    ↓ immediate exact revalidation
at most one TOR or program purchase attempt
    ↓ ownership verification after success
RootEngine
    ↓ complete post-root observation
normal tactical re-observation and distributed allocation
```

The default access policy is centralised in
`FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION`:

- automatic acquisition enabled;
- 250,000 financial reserve;
- 30 second observation cadence;
- 60 second cooldown after an attempted mutation;
- 5 second maximum plan age;
- no additional maximum purchase cost.

The planner compares immediate program candidates lexicographically by:

1. newly usable RAM;
2. newly rootable server count;
3. lower observed cost;
4. canonical program order.

When no one-program gain exists, one cheaper program may be selected only as
an explicit bridge toward the nearest observed port threshold with measurable
RAM. TOR is handled in the same way as the required Dark Web prerequisite. If
no such current or bridged gain exists, the planner abstains.

The executor does not select or recalculate another acquisition. Immediately
before mutation it verifies ownership, exact current price, money after
reserve, plan age, capability availability, the capability snapshot and the
network impact fingerprint. A changed or failed fact invalidates the plan.
After any attempt, another decision requires a new complete observation and
the configured cooldown. There is no mutation retry inside a cycle.

Access-capacity diagnostics first report required and target RAM, the exact
server cost, available and spendable money, reserve, validation, attempt count
and verified hostname. Access diagnostics then report owned capabilities, next item, observed cost,
available and spendable money, reserve, newly rootable hosts, projected RAM,
validation, purchase, RootEngine result, newly rooted host count and new usable
RAM. An unavailable runtime host, observation error, unaffordable plan,
purchase failure or root failure remains non-fatal to productive tactical
execution.

Both specialised runtimes append their already-produced results to
`/data/baf-access-recovery-evidence.json`. This is a Slice 2 diagnostic
snapshot, not a new decision input or a generic history subsystem. It:

- retains at most 32 state transitions;
- compacts repeated equivalent states while retaining first/last observation
  timestamps and repeat count;
- records distributed capacity before and after each access or capacity cycle;
- records rooted, usable and active host/thread counts and Home reserve status;
- is scoped to the current BitNode and augmentation reset identity;
- is synchronized back to Home when the specialised runtime executes on an
  external host;
- is never read by acquisition, root, scheduling or tactical execution.

`framework/tools/access-expansion.js` reads that evidence and performs fresh
lightweight RAM, process, money, TOR and program-file observations. It does not
repeat the costly Singularity observation. It reports implementation
availability, current state, bounded transitions and live-validation
readiness separately. Even a complete technical transition is labelled only
as an operator-review evidence candidate; the tool never declares the live
gate passed.

`RootEngine` remains the single root authority. After it succeeds, the normal
RuntimeManager and ThreadScheduler see the refreshed rooted-host set. The
purchase executor does not deploy workers. Home reserve remains part of the
normal tactical and optional-runtime allocation constraints.

During Slice 3, the active RunProgressionCycle may select a
`hacking-training` phase before faction access, faction reputation or
augmentation acquisition. This phase is supplemental to the tactical runtime:
money and distributed `farm-xp.js` workers continue normally while the player
studies.

The target hacking level must be explicit and explainable. It is resolved from
the active progression prerequisite in this order:

1. the hacking requirement of the current relevant faction-access action;
2. the requirement of the coordinated economically relevant money target;
3. an explicitly configured progression milestone.

No universal level such as 50 and no opaque profitability score may be used.
If no exact threshold is available, university mutation abstains and the
existing distributed XP path remains the fallback.

The training cycle is:

```text
complete hacking/player-work/money/capability observation
    ↓
immutable HackingTrainingPlan with one next action
    ↓ immediate exact validation
travel | start course | continue course | stop owned course | fallback
    ↓ complete re-observation
RunProgressionCycle handoff when the target level is reached
```

Travel and course start are never chained from one stale plan. Each requires a
new observation, and at most one player-action mutation is attempted per
training cycle. University, course, focus policy, financial reserve, minimum
training runway, cadence, cooldown and plan age are centralised
configuration. Training cannot begin or continue when its observed cost would
consume the configured reserve.

The executor revalidates plan age, current level, exact target, city, money,
reserve, Singularity capability and current player work immediately before
mutation. It never substitutes another university, course or target. It stops
only a course that BAF previously started and can identify; unrelated player
work remains an explicit conflict rather than being silently replaced.

When the threshold is reached, the BAF-owned university action stops and the
next complete observation allows faction access or faction work to proceed.
Faction work and university study cannot run concurrently and are selected by
the current RunProgressionCycle, not by competing engines.

The Singularity-heavy observation and mutation graph must run behind the
existing optional-runtime supervision boundary if it does not fit inside the
base RAM ceiling. The specialised progression runtime is not a second
Autopilot, performs no tactical target selection and launches no workers. If
it cannot run, is unaffordable or lacks Singularity, tactical money/XP
execution continues and the condition is diagnosed.

Slice 3 diagnostics must report at least:

- current and target hacking level and threshold source;
- current player work and whether BAF owns it;
- selected training action and reason;
- university, course, city and focus policy;
- money, training cost/runway and preserved reserve;
- validation and mutation status;
- measured tactical XP and money throughput while studying;
- stop reason and faction-phase handoff;
- current `autopilot-v2.js` RAM cost and compliance with the 32 GB ceiling.

Slices 3 and 4 are enabled only after the previous slice has produced its
live acceptance evidence. This is configuration and delivery sequencing, not a
second runtime state machine.

The Autopilot must not contain BN2 Gang logic during Functional Recovery v1.
Gang activity may continue to be manual or absent while generic tactical,
access, faction, augmentation and reset behavior is validated. Such manual Gang
action must be reported separately and must not be counted as evidence that a
Functional Recovery action was automated.
