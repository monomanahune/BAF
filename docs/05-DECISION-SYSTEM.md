# 05 - Decision System

The framework makes decisions at two different levels.

## Tactical decisions

Tactical decisions optimise the current execution cycle.

They live in `framework/decision`.

Pipeline:

Observation
→ RunState
→ Bottleneck Analysis
→ Execution Policy
→ Managers
→ Engines

Examples:

- allocate RAM
- select XP target
- run share
- execute batches

Tactical decisions are short-lived and continuously recomputed.

---

## Strategic decisions

Strategic decisions optimise long-term progression.

Their shared model and future engine contracts live in `framework/strategy`.

They typically involve investments or irreversible actions.

Examples:

- purchase infrastructure
- buy augmentations
- install augmentations
- purchase TOR or programs
- invest in Hacknet
- join factions
- trigger BitNode completion

Strategic decisions should be based on estimated return on investment (ROI)
rather than immediate bottlenecks.

The current codebase only defines strategic models and evaluator interfaces.
No StrategicDecisionEngine is implemented or called by the autopilot yet.

---

## Decision hierarchy

Strategic decisions constrain tactical decisions.

Example:

Goal:
Reach WorldDaemon as quickly as possible.

↓

Strategic decision:
Invest in infrastructure.

↓

Tactical decision:
Allocate 100% RAM to XP farming.
