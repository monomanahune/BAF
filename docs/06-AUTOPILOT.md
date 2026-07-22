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

The Autopilot must not:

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

Slices 2 through 4 are enabled only after the previous slice has produced its
live acceptance evidence. This is configuration and delivery sequencing, not a
second runtime state machine.

The Autopilot must not contain BN2 Gang logic during Functional Recovery v1.
Gang activity may continue to be manual or absent while generic tactical,
access, faction, augmentation and reset behavior is validated. Such manual Gang
action must be reported separately and must not be counted as evidence that a
Functional Recovery action was automated.
