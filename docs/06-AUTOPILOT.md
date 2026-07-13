# 06 - Autopilot

## Responsibility

The Autopilot is the single orchestration loop of the framework.

It never performs business logic directly.

It coordinates the following pipeline:

1. Refresh GameContext
2. Determine RunState
3. Analyse Bottleneck
4. Build ExecutionPolicy
5. Invoke Managers
6. Measure progress

## Rules

- Never call ns.exec() directly.
- Never contain game-specific heuristics.
- Delegate every responsibility.

## Control Loop

```text
while(true)
    refresh context
    analyse
    build policy
    managers
    sleep
```

The loop must remain deterministic.

## Bootstrap relationship

```text
Fresh BitNode
    ↓
Early BitNode Bootstrap Runtime
    ↓
Explicit BootstrapHandoff
    ↓
Full Autopilot
```

Bootstrap exists before and outside the normal Autopilot loop. It may launch the full Autopilot only when handoff readiness is `ready`. The Autopilot contains no bootstrap stage logic. The first version has no fallback to Bootstrap, and the Autopilot entry point remains independently launchable.
