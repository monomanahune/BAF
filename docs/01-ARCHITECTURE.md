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
└── PurchasedServerExecutor (future)
```

Current implementation:

- `RootEngine` still performs rooting.
- `InfrastructureUpgradeAnalyzer` reports capacity and compares advisory
  upgrade options.
- `PurchasedServerPlanner` computes advisory purchased server investment plans
  from a budget and analyzer output.
- No infrastructure purchase executor is active yet.

### Runtime Manager
Builds role-specific RAM budgets and stops managed runtime scripts.

### Run State
Describes where the run currently is
(Early, Daedalus Rush, BitNode Rush...).

### Bottleneck Analyzer
Determines what currently limits progression.

### Execution Policy
Transforms the bottleneck into RAM allocation and execution priorities.

### Managers
Orchestrate engines. Never execute scripts directly.

### Engines
Perform concrete work (batch, XP, share, prepare, root, faction work...).

### Scheduler
Transforms budgets into thread allocations.

### Target Manager
Selects runtime targets using common targeting utilities.
