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
