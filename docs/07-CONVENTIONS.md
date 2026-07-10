# 07 - Conventions

## Architectural rules

Managers
- orchestrate
- never execute

Engines
- execute
- never decide

Repositories
- read state
- no business logic

Scheduler
- allocates RAM and threads only

Decision layer
- contains tactical choices for the current cycle

Strategy layer
- models long-term choices
- exposes evaluator contracts
- does not execute actions
- is not called from runtime until explicitly integrated

## Dependency rule

Allowed:

Autopilot -> Decision -> Managers -> Engines -> Scheduler

Future strategic path:

Strategy -> Planner -> Executor

Forbidden:

Engine -> Decision
Repository -> Engine
Manager -> Repository mutation
Strategy -> Engine

## Investment Planning

Investment planners must:

- produce deterministic results
- never spend more than the configured budget
- account for resource limits and existing infrastructure
- report net gains rather than only target values
- maximise total net gain under the configured constraints
- order actions by target RAM descending, then hostname
- remain advisory until invoked by a dedicated executor
- support an optional financial reserve

Planner output must be reproducible for the same game state and configuration.

## Infrastructure Execution Safety

Infrastructure executors must:

- validate the plan immediately before execution
- support dry-run mode
- avoid hidden purchases
- never exceed the plan budget
- never violate the configured financial reserve
- report every completed, skipped or failed action
- use deterministic server names
- stop running scripts before replacing a server
- avoid deleting a server unless its replacement can be purchased
- tolerate partial execution and report it explicitly

Executors must not optimise or alter the plan.

## Strategic Opportunity Evaluators

Strategic opportunity evaluators must:

- implement the shared evaluator contract
- remain domain-specific
- return deterministic results for identical inputs
- expose measurable costs and impacts
- preserve the configured financial reserve
- never execute actions
- never modify an existing plan
- never invent unsupported ETA or ROI values
- explain why an opportunity is or is not available
- pass the spendable budget to domain planners;
- treat the configured reserve as unavailable money;
- never mark a plan as executable when its cost exceeds the spendable budget;
- avoid producing only an unaffordable plan when a smaller affordable plan
  exists;
- distinguish executable opportunities from theoretical opportunities.

Evaluators adapt domain-specific analysis to the shared strategic model.

They do not select the globally best opportunity.

## Testing

Every major component must have an isolated test script.
