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
- contains every strategic choice

## Dependency rule

Allowed:

Autopilot -> Decision -> Managers -> Engines -> Scheduler

Forbidden:

Engine -> Decision
Repository -> Engine
Manager -> Repository mutation

## Testing

Every major component must have an isolated test script.
