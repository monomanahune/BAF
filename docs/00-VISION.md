# Vision

## Goal

Create an autonomous Bitburner player capable of completing BitNodes with
minimal human intervention.

## Philosophy

The framework is **decision-driven**, not script-driven.

Traditional approach:

```
Choose script -> Run -> Repeat
```

BAF approach:

```
Observe
    ↓
Analyse
    ↓
Detect bottleneck
    ↓
Choose policy
    ↓
Execute
    ↓
Measure
    ↓
Repeat
```

## Principles

- Decisions are based on observations.
- Execution never makes strategic decisions.
- Components have a single responsibility.
- Every subsystem must be independently testable.
- Every optimisation should be generic rather than BitNode-specific.
- The framework must start from the minimum practical runtime footprint and progressively activate existing capabilities.
- Runtime deployment constraints must not alter logical decision boundaries.
- Strategic reasoning enters runtime incrementally and remains observable before any automatic execution is enabled.
- Runtime strategic decisions must remain inspectable across cycles through bounded deterministic history.
- Automatic strategic readiness must be assembled from fresh explicit observations and remain separate from approval and execution.
- Automatic strategic execution must require an explicit approval policy, fresh readiness, domain-specific routing and final executor validation.
- Fresh-BitNode autonomy requires an explicit early-game runtime phase that rapidly converts limited resources into normal tactical capability without turning Bootstrap into a second Autopilot.
- Architectural completion requires demonstrated gameplay autonomy, not only implemented contracts, tests or diagnostic tools.
- The active strategic objective must reflect the current profitable progression cycle rather than only the final BitNode destination.
- BitNode-specific mechanics must not pre-empt recovery of the generic autonomous progression loop; they become dedicated domains only after evidence shows that the generic loop is operational and the mechanic is the next material blocker.
- Lightweight fallback execution must yield to preparation and higher-throughput money or XP engines as soon as measured runtime capability permits.
