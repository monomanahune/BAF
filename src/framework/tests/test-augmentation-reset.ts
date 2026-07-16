import type { NS } from "@ns";
import { assessAugmentationReset } from "../augmentations/augmentation-reset";

export async function main(ns: NS): Promise<void> {
  const base = {
    minimumPurchasedCount: 2,
    mandatoryPortfolioSatisfied: true,
    reputationWorkStillProfitable: false,
    affordableTargetsRemaining: false,
    productiveMoneyPerSecond: 1,
    productiveXpPerSecond: 1,
    minimumRunAgeMs: 0,
    runAgeMs: 1,
    bootstrapReady: true,
    restartScript: "bootstrap.js",
    incompatibleOperationActive: false,
  };
  assertEqual(assessAugmentationReset(0, base).status, "continue-current-run", "No purchases should continue.");
  assertEqual(assessAugmentationReset(1, base).status, "prepare-reset", "Minimum portfolio should be enforced.");
  assertEqual(assessAugmentationReset(2, base).status, "ready-to-install", "Satisfied explicit criteria should be ready.");
  assertEqual(
    assessAugmentationReset(2, { ...base, bootstrapReady: false }).status,
    "blocked",
    "Missing post-reset entry should block."
  );
  ns.tprint("[TEST] augmentation-reset: 4/4 PASS.");
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
}
