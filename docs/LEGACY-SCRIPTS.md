# Legacy Scripts Inventory

This inventory covers top-level scripts and older entry points that existed in
or around `src/`. No script was deleted during this cleanup.

Status values:

- `active-runtime`: current framework entry point.
- `worker`: script executed by managers/engines or managed as a runtime worker.
- `tool`: manual or diagnostic script.
- `legacy-still-referenced`: older runtime script still referenced by existing code.
- `legacy-unreferenced`: preserved legacy script with no current code reference.

| Script | Old path | New path | Status | Still referenced by | Modern replacement | Future recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| autopilot-v2 | `src/autopilot-v2.ts` | unchanged | active-runtime | current README entry point | none | Keep as current framework entry point. |
| hack-once | `src/hack-once.ts` | unchanged | worker | `BatchEngine`, tests, managed script list | none | Keep until worker paths are centralized. |
| grow-once | `src/grow-once.ts` | unchanged | worker | `BatchEngine`, `PrepareEngine`, tests, managed script list | none | Keep until worker paths are centralized. |
| weaken-once | `src/weaken-once.ts` | unchanged | worker | `BatchEngine`, `PrepareEngine`, tests, managed script list | none | Keep until worker paths are centralized. |
| farm-xp | `src/farm-xp.ts` | unchanged | worker | `XpEngine`, legacy XP manager, managed script list, XP profiler | `XpEngine`/`XpManager` | Keep as XP worker. |
| share-ram-loop | `src/share-ram-loop.ts` | unchanged | worker | `ShareEngine`, managed script list | `ShareEngine`/`ShareManager` | Keep as share worker. |
| loop | `src/loop.ts` | unchanged | worker | `MoneyLoopEngine`, `autopilot-v2` managed script list, legacy scripts | `MoneyLoopEngine` | Keep while money loop engine depends on `loop.js`. |
| farm | `src/farm.ts` | unchanged | worker | `autopilot-v2` managed script list, legacy deploy code | modern money engines | Keep until legacy deploy flow is retired. |
| batch-manager | `src/batch-manager.ts` | unchanged | legacy-still-referenced | `autopilot-v2` managed script list, legacy managers, BN4 legacy autopilot | `BatchEngine` | Keep in place until all string references are removed. |
| bootstrap | `src/bootstrap.ts` | unchanged | legacy-still-referenced | `autopilot-v2` managed script list, BN4 legacy autopilot, legacy managers | `autopilot-v2` pipeline | Keep in place until bootstrap flow is replaced. |
| deploy-all | `src/deploy-all.ts` | unchanged | legacy-still-referenced | `bootstrap`, `prepare-cycle`, legacy managers | `ExecutionEngine`/scheduler | Keep in place until legacy preparation/deploy scripts are retired. |
| prepare | `src/prepare.ts` | unchanged | legacy-still-referenced | `bootstrap`, `autopilot-v2` managed script list, legacy managers | `PrepareEngine` | Keep in place until all `prepare.js` string references are removed. |
| analyze-target | `src/analyze-target.ts` | `src/tools/analyze-target.ts` | tool | none | framework target/progress tools | Keep as manual diagnostic or fold into framework tools later. |
| augmentation-planner | `src/augmentation-planner.ts` | `src/tools/augmentation-planner.ts` | tool | none | `framework/augmentations/*` and framework tests | Keep as manual comparison tool, then retire after parity. |
| debug-target | `src/debug-target.ts` | `src/tools/debug-target.ts` | tool | none | `TargetManager`/common targeting | Keep as manual diagnostic. |
| find-best-target | `src/find-best-target.ts` | `src/tools/find-best-target.ts` | tool | none | `TargetManager` | Keep as manual target inspection command. |
| find-path | `src/find-path.ts` | `src/tools/find-path.ts` | tool | none | common network helper | Keep as manual navigation helper. |
| root-all | `src/root-all.ts` | `src/tools/root-all.ts` | tool | none | `InfrastructureManager`/`RootEngine` | Keep as manual recovery command. |
| snapshot | `src/snapshot.ts` | `src/tools/snapshot.ts` | tool | none | progress/context subsystems | Keep as manual export tool. |
| targets | `src/targets.ts` | `src/tools/targets.ts` | tool | none | common network/context repositories later | Keep as manual server listing tool. |
| autopilot-bn4 | `src/autopilot-bn4.ts` | `src/legacy/autopilot-bn4.ts` | legacy-unreferenced | none | `autopilot-v2` | Preserve as BN4 experiment; delete only after explicit approval. |
| deploy-farm | `src/deploy-farm.ts` | `src/legacy/deploy-farm.ts` | legacy-unreferenced | none | `MoneyManager`/`ExecutionEngine` | Preserve for reference; retire after legacy deploy audit. |
| prepare-cycle | `src/prepare-cycle.ts` | `src/legacy/prepare-cycle.ts` | legacy-unreferenced | none | `PrepareEngine` | Preserve for reference; retire after `deploy-all.js` dependency is gone. |
| share-ram-all | `src/share-ram-all.ts` | `src/legacy/share-ram-all.ts` | legacy-unreferenced | none | `ShareManager`/`ShareEngine` | Preserve for reference; retire after share engine is stable. |
| template | `src/template.ts` | `src/legacy/template.ts` | legacy-unreferenced | none | none | Preserve as old scaffold; remove only after explicit approval. |
