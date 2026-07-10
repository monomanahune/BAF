# Bitburner Autonomous Framework (BAF)

## Purpose

BAF is an architecture-driven framework whose objective is **not to automate
scripts**, but to automate **decisions**.

The framework continuously:

1. Observes the game state.
2. Determines the current run phase.
3. Identifies the current bottleneck.
4. Builds an execution policy.
5. Allocates resources.
6. Executes actions.
7. Measures the result.

The project is intentionally modular so that future systems
(Corporation, Sleeves, Hacknet, Bladeburner, Gangs...) can plug into the
same decision pipeline.

The current runtime uses tactical decisions only. Strategic decision models
exist as architecture groundwork, but no StrategicDecisionEngine is active yet.

See `docs/00-VISION.md` first.

## Current entry point

The current framework autopilot entry point is `src/autopilot-v2.ts`.

BitNode-specific or experimental autopilots belong under `src/legacy/`.
