import type { NS } from "@ns";
import { analyzeProgress } from "../progress/progress-analyzer";

export async function main(ns: NS): Promise<void> {
  const rates = analyzeProgress({
    timestamp: 1_000,
    hackingLevel: 10,
    hackingXp: 100,
    money: 1_000,
    daedalusRep: 0,
  }, {
    timestamp: 3_000,
    hackingLevel: 11,
    hackingXp: 120,
    money: 1_100,
    daedalusRep: 0,
  });

  assertEqual(rates.moneyPerSecond, 50, "Observed money rate must use measured deltas.");
  assertEqual(rates.hackingXpPerSecond, 10, "Observed XP rate must use measured deltas.");
  ns.tprint("[TEST] progress-analyzer: 2/2 PASS.");
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
}
