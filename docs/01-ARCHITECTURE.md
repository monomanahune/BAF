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
├── PurchasedServerExecutor
└── InfrastructureOpportunityEvaluator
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

The Infrastructure Opportunity Evaluator does not purchase servers and does
not alter infrastructure plans.

It translates infrastructure analysis and plans into the shared strategic
opportunity model.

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

The current implementation defines shared contracts, model helpers and
domain-specific opportunity evaluators.

Evaluators translate domain analysis into comparable strategic opportunities.

For example, the infrastructure evaluator may convert a purchased server plan
into an opportunity containing:

- investment cost
- expected RAM gain
- expected strategic value
- affordability
- financial reserve requirements
- a human-readable explanation

The first StrategicDecisionEngine is advisory only.

It coordinates one strategic evaluation cycle by:

- invoking registered strategic opportunity evaluators;
- collecting their results;
- identifying executable opportunities;
- producing a selected StrategicDecision when selection is unambiguous;
- returning an explicit diagnostic result when no decision can be selected.

The engine does not execute strategic actions.

It is exposed only through isolated tools and tests in its first version.
The autopilot does not call the strategic layer.

### Strategic Decision Engine

The Strategic Decision Engine transforms domain opportunities into an advisory
strategic decision.

Typical flow:

```text
StrategicEvaluationContext
        ↓
Registered StrategicOpportunityEvaluators
        ↓
StrategicEvaluationResults
        ↓
StrategicDecisionEngine
        ↓
StrategicDecisionCycleResult
```

The engine depends only on shared strategy contracts.

It must not contain infrastructure, augmentation, Hacknet or other
domain-specific heuristics.

The first selection policy is intentionally conservative:

no executable opportunity produces no decision;
exactly one executable opportunity produces one advisory decision;
multiple executable opportunities produce an ambiguous result.

Cross-domain scoring is deferred until the framework has reliable comparable
metrics.


This preserves the existing rule that domain evaluators produce opportunities while a central component selects, but does not execute, them.

### Managers
Orchestrate engines. Never execute scripts directly.

### Engines
Perform concrete work (batch, XP, share, prepare, root, faction work...).

### Scheduler
Transforms budgets into thread allocations.

### Target Manager
Selects runtime targets using common targeting utilities.
