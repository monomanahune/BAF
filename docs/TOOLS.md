# BAF operator tools

Commands below are entered in the Bitburner terminal. Unless `--execute`,
`--live-policy` or `--live-install` is explicitly present, diagnostic tools are
read-only or dry-run.

## Normal runtime entries

| Script | Exact command | Risk | Purpose and expected output |
|---|---|---|---|
| `bootstrap.js` | `run bootstrap.js` | mutating | Starts the low-RAM Bootstrap and hands off to the full Autopilot when ready. |
| `autopilot-v2.js` | `run autopilot-v2.js` | mutating | Starts the normal orchestration loop, tactical execution and optional runtimes. |
| `access-capacity-runtime.js` | `run access-capacity-runtime.js [homeReserve=32]` | mutating | Runs the one-server access-runtime capacity prerequisite directly. Normal evidence must use the Autopilot-supervised instance instead. |
| `access-runtime.js` | `run access-runtime.js` | mutating | Runs the specialised access cadence directly. Normal evidence must use the Autopilot-supervised instance instead. |
| `progression-runtime.js` | `run progression-runtime.js` | mutating, install dry-run | Runs TOR/program, faction, portfolio and reset progression; installation is only validated. |
| `progression-runtime.js` | `run progression-runtime.js --live-install` | destructive | Same progression cycle with explicit authorization to install augmentations and restart through `bootstrap.js`. |
| `strategic-runtime.js` | `run strategic-runtime.js` | dry-run by default | Runs the optional advisory/readiness/Infrastructure runtime outside the base Autopilot import graph. |

## Functional-recovery diagnostics

| Script | Exact command and arguments | Risk | Expected output |
|---|---|---|---|
| `framework/tools/functional-recovery-status.js` | `run framework/tools/functional-recovery-status.js [homeReserve=32]` | read-only | Base/optional RAM cost, every `RuntimeCapability`, eligible/used hosts, actual RAM and threads, coordinated Money/XP target and mode. |
| `framework/tools/access-expansion.js` | `run framework/tools/access-expansion.js [reserve=250000] [--history=12] [--watch=5000]` | read-only | Consolidated Slice 2 status from lightweight current observations and the bounded current-run evidence snapshot: owned/missing access, last exact plan and age, current budget, validation/purchase/root, optional runtime capacity, distributed capacity before/after, new-host integration, blockers and live-evidence readiness. `--watch` refreshes the log without mutating game state. |
| `framework/tools/early-game-runtime.js` | `run framework/tools/early-game-runtime.js --scenario=real` | dry-run | Current early-game observation, selected profile/target and distributed deployment plan. Add `--execute` to mutate workers. Synthetic scenarios: `8gb-home`, `16gb-home`, `no-external`, `multi-rooted`, `new-openers`, `normal-runtime`. |
| `framework/tools/bootstrap-diagnostic.js` | `run framework/tools/bootstrap-diagnostic.js [homeRam] [reserve=2] [scenario] [usedRam=0]` | read-only | Bootstrap observation, stage, plan and handoff diagnostics. |
| `framework/tools/augmentation-observation.js` | `run framework/tools/augmentation-observation.js` | read-only | Singularity capability status, ownership, faction offers and augmentation metadata. |
| `framework/tools/augmentation-purchase-plan.js` | `run framework/tools/augmentation-purchase-plan.js "BitWire=1,Synaptic Enhancement Implant=1" [reserve=0] [money=current] [priceMultiplier=game]` | read-only | Exact prerequisite-aware `AugmentationPurchasePlan`. JSON target arrays are also accepted. |
| `framework/tools/augmentation-strategic-opportunity.js` | `run framework/tools/augmentation-strategic-opportunity.js "BitWire=1" complete-bitnode acquire-augmentations progression [reserve=0] [money=current] [multiplier=game] [portfolioId] [requiredJustification]` | read-only | Portfolio applicability, plan and advisory opportunity traceability. |
| `framework/tools/bitnode-progression-objectives.js` | `run framework/tools/bitnode-progression-objectives.js [goal=complete-bitnode] [scenario=""]` | read-only | Progression candidates and resolved objective. |

## Infrastructure and strategic tools

| Script | Exact command and arguments | Risk | Expected output |
|---|---|---|---|
| `framework/tools/infrastructure-report.js` | `run framework/tools/infrastructure-report.js` | read-only | Rooted/purchased/Home RAM and upgrade analysis. |
| `framework/tools/infrastructure-opportunities.js` | `run framework/tools/infrastructure-opportunities.js [--budget=N] [--reserve=N] [--horizon=N]` | read-only | Infrastructure strategic opportunities. |
| `framework/tools/purchased-server-plan.js` | `run framework/tools/purchased-server-plan.js [budget=current] [reserve=0]` | read-only | Deterministic purchased-server plan. |
| `framework/tools/purchased-server-execute.js` | `run framework/tools/purchased-server-execute.js [--budget=N] [--reserve=N] [--prefix=pserv] [--abort-on-first-failure]` | dry-run | Validates the current purchased-server plan. Add `--execute` for live purchases/replacements. |
| `framework/tools/infrastructure-strategic-execute.js` | `run framework/tools/infrastructure-strategic-execute.js [--budget=N] [--reserve=N] [--prefix=pserv] [--evaluated-at=N] [--max-handoff-age-ms=N] [--abort-on-first-failure]` | dry-run | Manual handoff through the Infrastructure adapter. Add `--execute` for mutation. |
| `framework/tools/strategic-runtime-advisory.js` | `run framework/tools/strategic-runtime-advisory.js [--goal=complete-bitnode] [--reserve=N] [--horizon=N] [--interval=N] [--retry=N] [--disabled]` | read-only | One scheduled runtime advisory cycle. |
| `framework/tools/strategic-runtime-readiness.js` | `run framework/tools/strategic-runtime-readiness.js [scenario=ready]` | read-only | Runtime readiness scenarios and diagnostics. |
| `framework/tools/strategic-runtime-execute-infrastructure.js` | `run framework/tools/strategic-runtime-execute-infrastructure.js [--scenario=approved] [--budget=N] [--reserve=N] [--prefix=baf-strategy] [--abort-on-first-failure]` | dry-run | Controlled approval/gateway/adapter diagnostic. Live mutation requires both `--execute --live-policy`. |
| `framework/tools/strategic-runtime-history.js` | `run framework/tools/strategic-runtime-history.js [--view=summary|latest|details|transitions|failures] [--limit=N] [--status=STATUS] [--max=N] [--retain-not-due] [--size] [--synthetic]` | read-only | Bounded process-local strategic history. `--clear=CONFIRM` clears only this store instance. |
| `framework/tools/strategic-advisory-cycle.js` | `run framework/tools/strategic-advisory-cycle.js [scenario=ready]` | read-only | End-to-end advisory scenario. |
| `framework/tools/strategic-readiness.js` | `run framework/tools/strategic-readiness.js [scenario=ready]` | read-only | Generic readiness evaluator scenario. |
| `framework/tools/strategic-execution-gateway.js` | `run framework/tools/strategic-execution-gateway.js [scenario=valid]` | read-only | Approval-to-handoff validation scenario. |

## Tactical and legacy diagnostics

| Script | Exact command and arguments | Risk | Expected output |
|---|---|---|---|
| `framework/tools/progress-eta.js` | `run framework/tools/progress-eta.js [hack|money] [target=9000] [sampleSeconds=60]` | read-only, waits | Samples progress and prints ETA. |
| `framework/tools/progress-monitor.js` | `run framework/tools/progress-monitor.js [interval=60] [hackTarget=9000] [moneyTarget=0] [daedalusRepTarget=0]` | read-only, continuous | Periodic progress snapshots. |
| `framework/tools/xp-profiler.js` | `run framework/tools/xp-profiler.js` | read-only, waits | XP throughput profile. |
| `tools/analyze-target.js` | `run tools/analyze-target.js [target=n00dles]` | read-only | Detailed target timings and values. |
| `tools/debug-target.js` | `run tools/debug-target.js [money|xp|balanced]` | read-only | Target score diagnostics. |
| `tools/find-best-target.js` | `run tools/find-best-target.js [money|xp|balanced]` | read-only | Best target under the requested score. |
| `tools/targets.js` | `run tools/targets.js` | read-only | Target list. |
| `tools/find-path.js` | `run tools/find-path.js [target=CSEC]` | read-only | Deterministic connection path. |
| `tools/root-all.js` | `run tools/root-all.js` | mutating | Roots every currently rootable server. |
| `tools/snapshot.js` | `run tools/snapshot.js` | read-only | Current game snapshot. |
| `tools/augmentation-planner.js` | `run tools/augmentation-planner.js [includeNeuroFlux=false]` | read-only | Legacy augmentation analysis; normal runtime uses the typed observer/planner instead. |

## Tests

Run the Bitburner suite with:

```text
run framework/tests/run-all.js
```

The suite mutates only fake test state unless an individual test explicitly
documents otherwise. A launch failure usually means insufficient Home RAM or a
missing transpiled dependency.

## BN2 Functional Recovery Slice 2 validation sequence

The complete reproducible scenario, PASS rules and report template are in
`docs/validation/SLICE-2-BN2.md`. Do not run
`access-capacity-runtime.js` or `access-runtime.js` directly during the
evidence run.

```text
run framework/tests/run-all.js
run bootstrap.js
exec framework/tools/access-expansion.js baf-access-01 1 250000 --history=12
```

The final command is valid for the documented clean-BN2 capacity path, where
the exact-fit server is deterministically named `baf-access-01` and the
Autopilot has deployed the diagnostic with `access-runtime.js`. If existing
capacity lets the access runtime use another host, run the same read-only tool
on the host reported by `[ACCESS][RUNTIME]`.

The diagnostic records:

- implementation availability, current Slice 2 status and current-run identity;
- `[ACCESS][RUNTIME]` status, measured RAM and selected host;
- `[ACCESS][CAPACITY][RUNTIME]` host and lightweight runtime RAM while the full access runtime cannot fit;
- `[ACCESS][CAPACITY]` required RAM, minimum purchased-server RAM, exact cost, money, reserve, validation, one-attempt status and verified hostname;
- owned TOR and port-opening programs;
- next planned acquisition, observed price, available money and preserved reserve;
- the waiting-for-budget interval while money or XP workers remain productive;
- immediate validation and exact purchase status;
- RootEngine result, newly rooted host count and new usable RAM;
- eligible and active hosts before and after acquisition;
- the following distributed tactical allocation and preserved Home reserve;
- `[MONEY][PORTFOLIO]` aggregate money budget, planned RAM, residual RAM and expected rate;
- every `[MONEY][TARGET]` target, safe group count, planned RAM and expected money per GB-second;
- the transition from one saturated target to additional prepared targets without exceeding the per-target 30 percent cap;
- absence of a second capacity-server purchase when managed tactical RAM can be reclaimed for `access-runtime.js`;
- every bounded transition, including before/after rooted hosts, usable RAM,
  active hosts and active threads;
- readiness for live validation separately from the still-documentary live
  validation result.

While capacity is pending, inspect the host reported by
`[ACCESS][CAPACITY][RUNTIME]` with
`tail access-capacity-runtime.js <reported-host>`. After `[ACCESS][RUNTIME]`
reports its host, use `tail access-runtime.js <reported-host>`. A direct run of
either runtime, or `run progression-runtime.js`, cannot be used as evidence that
`autopilot-v2.js` autonomously integrated the behavior.

Gang commands or manual Gang actions are outside the current slice. They must
be recorded separately and must not conceal manual worker, access-program,
faction, augmentation or reset actions.
