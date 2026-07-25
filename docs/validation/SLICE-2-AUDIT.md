# Slice 2 compliance audit

Audit date: 2026-07-24

Final implementation status:

```text
IMPLEMENTED, LIVE VALIDATION PENDING
```

`Conforme` means that source and deterministic tests cover the criterion.
It does not mean that the BN2 live gate has passed.

## Observation

| Criterion | Implementation location | Current status | Evidence | Gap found | Required correction |
|---|---|---|---|---|---|
| TOR owned or absent | `access-capability-repository.ts` | Conforme après correction réelle | authoritative `hasTorRouter()`, explicit `torStatus` | `scan("home")` could remain stale immediately after a successful purchase and report a false verification failure | Replaced topology inference with the dedicated ownership API and added a stale-topology regression test |
| Programs owned or missing | same repository | Conforme | canonical `ACCESS_PROGRAMS` + `fileExists` | None | None |
| Dark Web prices | same repository | Conforme | inventory and exact cost APIs with owned/observed/unavailable/failed | None | None |
| Available money | same repository | Conforme | validated Home money observation | None | None |
| Financial reserve | `functional-recovery-config.ts`, planner | Conforme | central 250,000 reserve and spendable budget | None | None |
| Port-opening capability | `AccessCapabilitySnapshot` | Conforme | immutable owned-program count | None | None |
| Currently rooted servers | `AccessServerObservation` | Conforme | `hasRootAccess` for every scanned server | None | None |
| Projected rootable servers | `evaluateAccessExpansionCandidate` | Conforme | before/after port threshold difference | None | None |
| Total and new usable RAM | access observation + runtime evidence | Conforme après correction | per-host RAM, projected gain and distributed aggregate | Aggregate absent from old tool | Added current/before/after distributed aggregate |
| Singularity availability | access repository | Conforme | SF4 entitlement and exact API availability | None | None |
| Partial/error observation | repository and planner | Conforme | complete/partial/unavailable/failed, warnings/errors | None | None |

## Planning

| Criterion | Implementation location | Current status | Evidence | Gap found | Required correction |
|---|---|---|---|---|---|
| Maximum one item | `AccessProgramPlan.acquisition` | Conforme | one object; compatibility purchase list length 0 or 1 | None | None |
| Immutable plan | `freezeAcquisitionPlan` | Conforme | frozen plan and collections | None | None |
| Deterministic plan | planner and tests | Conforme | stable normalized inputs and equality test | None | None |
| Explicit order | candidate comparator | Conforme | RAM, server count, bridge impact, cost, canonical order | None | None |
| Explicit cost | acquisition plan | Conforme | observed exact cost | None | None |
| Explicit reason | candidate and plan | Conforme | reason, policy and explanation | None | None |
| Capabilities before | plan | Conforme | immutable snapshot | None | None |
| Capabilities after | plan | Conforme | immutable projection | None | None |
| Newly rootable servers | plan | Conforme | stable hostname list | None | None |
| RAM gain | plan | Conforme | immediate, free and bridge RAM | None | None |
| Useful or justified bridge | planner | Conforme | bridge only toward nearest measurable RAM threshold | None | None |
| Abstain without useful gain | planner | Conforme | `no-measurable-root-expansion` | None | None |
| Preserve reserve | planner | Conforme | affordability uses spendable money | None | None |
| Optional maximum cost | planner/configuration | Conforme | explicit nullable limit | None | None |

## Immediate validation

| Criterion | Implementation location | Current status | Evidence | Gap found | Required correction |
|---|---|---|---|---|---|
| Plan freshness | `validateAccessAcquisitionPlan` | Conforme | maximum age check | None | None |
| Item still absent | same validator | Conforme | exact ownership check | None | None |
| Price unchanged | same validator | Conforme | exact current/planned comparison | None | None |
| Money sufficient after reserve | same validator | Conforme | current money minus cost | None | None |
| Capability snapshot unchanged | same validator | Conforme | TOR and canonical owned-program equality | None | None |
| Network fingerprint unchanged | same validator | Conforme | rooted/ports/RAM/usage fingerprint | None | None |
| Impact still applicable | same validator | Conforme | exact planned impact re-evaluation | None | None |
| Singularity available | same validator | Conforme | capability and item API check | None | None |
| No substituted item | `AccessAcquisitionEngine` | Conforme | exact `plan.item` only | None | None |
| No executor replanning | same engine | Conforme | validation only; no planner call | None | None |

## Mutation

| Criterion | Implementation location | Current status | Evidence | Gap found | Required correction |
|---|---|---|---|---|---|
| One purchase call | acquisition engine | Conforme | exclusive TOR/program call and counter test | None | None |
| No in-cycle retry | engine/manager | Conforme | immediate result after the one call | None | None |
| Explicit result | engine models | Conforme | distinct purchase/validation/verification statuses | None | None |
| Ownership verified | engine | Conforme | immediate post-purchase observation | None | None |
| Traceable failure | engine/manager | Conforme | typed status, errors and explanation | None | None |
| Cooldown after attempt | manager | Conforme | attempt timestamp set before mutation | None | None |
| New observation before next decision | manager/runtime | Conforme | every cycle starts with a complete observation attempt | None | None |

## Root

| Criterion | Implementation location | Current status | Evidence | Gap found | Required correction |
|---|---|---|---|---|---|
| RootEngine rerun after purchase | `AccessAcquisitionManager` | Conforme | `runRootExpansion` after verified ownership | None | None |
| RootEngine is sole root authority | manager + `root-engine.ts` | Conforme | no root logic in purchase executor | None | None |
| New roots identified | `RootExpansionResult` | Conforme | host records, count and RAM | None | None |
| Partial root failure non-fatal | RootEngine | Conforme | per-host isolation and continued loop | None | None |
| Complete post-root observation | access manager | Conforme après correction | acquired now requires observation status `complete` | Old code could report acquired after failed/partial observation | Cycle now returns `root-partial`; regression test added |

## Runtime expansion

| Criterion | Implementation location | Current status | Evidence | Gap found | Required correction |
|---|---|---|---|---|---|
| New hosts visible to RuntimeManager | normal next-cycle observation | Conforme | fresh rooted scan | None | None |
| New hosts passed to ThreadScheduler | RuntimeManager → ExecutionEngine | Conforme structurel | refreshed RAM budget is consumed by existing scheduler | Live proof missing | Added before/after/current allocation evidence |
| Home reserve preserved | allocator and runtime snapshot | Conforme | 32 GB policy and explicit diagnostic result | None | None |
| No worker from access executor | engine + source test | Conforme | no `ns.exec` or tactical script reference | None | None |
| Normal allocation recalculated | Autopilot loop | Conforme | allocation rebuilt every tactical cycle | Persistent proof missing | Added bounded runtime snapshots |
| New host usable next cycle | manager test + diagnostic | Conforme, live pending | budget inclusion test and active/deferred host analysis | No consolidated live evidence | Added host integration status and reasons |
| Tactical work continues during wait/failure | manager tests | Conforme | existing process state remains unchanged | None | None |

## Optional runtime and capacity

| Criterion | Implementation location | Current status | Evidence | Gap found | Required correction |
|---|---|---|---|---|---|
| Access runtime supervised | Autopilot + OptionalRuntimeManager | Conforme | normal optional-runtime boundary | None | None |
| Capacity runtime only when required | Autopilot | Conforme | reclaim before capacity prerequisite | None | None |
| Exact server dimension | capacity planner | Conforme | smallest power of two; 84.55 → 128 GB | None | None |
| No repeat when runtime works | capacity repository/planner | Conforme | running host means capacity available | Follow-up test incomplete | Added following-cycle no-repeat test |
| Reclaim only selected host | Autopilot/RuntimeManager | Conforme | host-targeted process stop | None | None |
| Do not stop non-BAF processes | execution/runtime manager | Conforme | exact managed filename filter | Explicit test absent | Added preserved non-BAF process assertion |
| No implicit buy/upgrade with full slots | capacity planner | Conforme | blocked status; no replacement/deletion | None | None |

## Diagnostic and live proof

| Criterion | Implementation location | Current status | Evidence | Gap found | Required correction |
|---|---|---|---|---|---|
| Consolidated read-only diagnostic | `framework/tools/access-expansion.ts` | Conforme après correction | current lightweight facts + persisted access result | Old tool showed planning only | Extended existing tool |
| Explicit operator statuses | `access-recovery-diagnostic.ts` | Conforme après correction | disabled/unavailable/waiting/stale/failure/root/live-ready | Absent | Added pure status resolver |
| Bounded transition observation | `access-recovery-evidence.ts` | Conforme après correction | 32 transitions, deterministic compaction | Logs only | Added Slice-2-specific snapshot |
| Current-run isolation | evidence store | Conforme après correction | BitNode/reset identity | Old evidence could be misleading | Previous-run evidence is ignored |
| External-host persistence | evidence store | Conforme après correction | explicit synchronization to Home | Remote writes would be invisible | Added Home synchronization and test |
| Before/after capacity comparison | evidence entry | Conforme après correction | rooted/usable/active hosts, RAM and threads | Absent | Added before/after snapshots |
| New-host allocation explanation | diagnostic resolver | Conforme après correction | active, deferred or not usable with reason | Absent | Added deterministic reasons |
| Implementation/current/live distinction | diagnostic output | Conforme après correction | three separate lines and immutable `liveValidationAcquired=false` | Absent | Added explicit separation |
| Diagnostic/transition tests | two new test scripts | Conforme localement | 15 new deterministic cases | Absent | Added and registered |
| Reproducible BN2 scenario | `SLICE-2-BN2.md` | Conforme, execution pending | exact preconditions, commands and forbidden actions | Previous sequence incomplete | Added dedicated runbook |
| Validation report template | `SLICE-2-BN2.md` | Conforme | required fields and conclusions | Absent | Added template |

## Validation performed

```text
npx tsc --noEmit
```

Result: PASS.

The nine self-contained Slice 2 test scripts were also transpiled to a
temporary CommonJS directory and executed locally. Result: 67/67 deterministic
cases PASS.

The complete 71-script suite includes live-NS smoke tests and must still be run
inside Bitburner:

```text
run framework/tests/run-all.js
```

No BN2 live evidence was available during this implementation task. The live
status therefore remains pending.
