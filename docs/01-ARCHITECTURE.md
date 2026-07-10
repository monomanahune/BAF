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

### Infrastructure Manager
Roots available servers through the root engine.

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
