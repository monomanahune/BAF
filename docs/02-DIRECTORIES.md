# 02 - Directory Structure

## Purpose
Organize the framework by responsibility.

### context
Read-only game context.

### decision
Strategic reasoning (RunState, Bottleneck, ExecutionPolicy).

### managers
Orchestrate engines. Never execute scripts directly.

### engines
Concrete implementations (batch, XP, share, prepare).

### scheduler
Transforms budgets into thread allocations.

### repositories
Read game state only.

### augmentations
Augmentation models, planners, analyzers and repositories.

### progress
Snapshots, metrics, ETA prediction.

### tests
One isolated entry point per subsystem.
