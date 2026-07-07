import type { ProgressSnapshot } from "./progress-snapshot";

export interface ProgressRates {
  elapsedMs: number;
  hackingXpPerSecond: number;
  hackingLevelsPerSecond: number;
  moneyPerSecond: number;
  daedalusRepPerSecond: number;
}

export function analyzeProgress(
  from: ProgressSnapshot,
  to: ProgressSnapshot
): ProgressRates {
  const elapsedMs = Math.max(1, to.timestamp - from.timestamp);
  const elapsedSeconds = elapsedMs / 1000;

  return {
    elapsedMs,
    hackingXpPerSecond: (to.hackingXp - from.hackingXp) / elapsedSeconds,
    hackingLevelsPerSecond:
      (to.hackingLevel - from.hackingLevel) / elapsedSeconds,
    moneyPerSecond: (to.money - from.money) / elapsedSeconds,
    daedalusRepPerSecond:
      (to.daedalusRep - from.daedalusRep) / elapsedSeconds,
  };
}