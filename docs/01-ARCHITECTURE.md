# Architecture

```
                Autopilot
                    │
                    ▼
        Infrastructure / Runtime
                    │
                    ▼
            Run State Machine
                    │
                    ▼
         Bottleneck Analyzer
                    │
                    ▼
           Execution Policy
                    │
      ┌─────────────┼─────────────┐
      ▼             ▼             ▼
 MoneyManager   XPManager   ShareManager
      │             │             │
      ├────── FactionManager ─────┤
      │             │             │
      └─────────────┼─────────────┘
                    ▼
            Execution Engine
                    ▼
            Thread Scheduler
                    ▼
               Bitburner NS
```

## Responsibilities

### Autopilot
Coordinates one control loop.

It delegates infrastructure, target selection, RAM allocation, script cleanup
and execution to managers.

## Infrastructure Manager

The Infrastructure Manager is responsible for maintaining and expanding the framework's execution capacity.

Its responsibilities are divided into two independent concerns:

- **Connectivity**
  - Discover new servers.
  - Obtain root access whenever possible.
  - Keep the available network up to date.

- **Compute Capacity**
  - Analyse the current infrastructure.
  - Evaluate possible infrastructure upgrades.
  - Recommend the most efficient investment.
  - Report infrastructure metrics to the decision layer.

The Infrastructure Manager orchestrates specialised components and does not perform purchases directly.

Typical architecture:
```
InfrastructureManager
├── RootEngine
├── InfrastructureUpgradeAnalyzer
├── PurchasedServerPlanner
└── PurchasedServerExecutor
```

Current implementation:

- `RootEngine` performs rooting and network expansion.
- `InfrastructureUpgradeAnalyzer` analyses the current infrastructure and produces advisory upgrade recommendations.
- `PurchasedServerPlanner` computes complete investment plans within a given budget.
- `PurchasedServerExecutor` applies a previously generated plan without recalculating or optimising it.

The executor is responsible for:

- validating a plan immediately before execution;
- applying purchase and replacement actions;
- enforcing financial safety constraints;
- producing a detailed execution report.

Planning and execution are intentionally separated:

- the analyzer evaluates upgrade opportunities;
- the planner computes an investment strategy;
- the executor applies the selected strategy.

The executor does not make strategic decisions and must never generate or modify a plan.

### Runtime Manager
Builds role-specific RAM budgets and stops managed runtime scripts.

### Run State
Describes where the run currently is
(Early, Daedalus Rush, BitNode Rush...).

### Bottleneck Analyzer
Determines what currently limits progression.

### Execution Policy
Transforms the bottleneck into RAM allocation and execution priorities.

### Tactical Decision Layer
The `framework/decision` package contains short-lived decisions for the
current control loop: run state, bottleneck analysis and execution policy.

These decisions are recomputed frequently and should not perform long-term
investment planning.

### Strategic Layer
The `framework/strategy` package defines the model and interfaces for future
long-term decisions.

Strategic decisions represent investments or progression choices such as
infrastructure purchases, augmentations, Hacknet growth or BitNode completion.

The current implementation only defines contracts and model helpers. No
StrategicDecisionEngine is active, and the autopilot does not call this layer.

### Managers
Orchestrate engines. Never execute scripts directly.

### Engines
Perform concrete work (batch, XP, share, prepare, root, faction work...).

### Scheduler
Transforms budgets into thread allocations.

### Target Manager
Selects runtime targets using common targeting utilities.
