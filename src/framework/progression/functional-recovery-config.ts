import type { AugmentationPurchaseTarget } from "../augmentations/augmentation-purchase-planning";

export interface FunctionalRecoveryPortfolio {
  readonly id: string;
  readonly title: string;
  readonly targets: readonly AugmentationPurchaseTarget[];
  readonly explanation: string;
}

export const FUNCTIONAL_RECOVERY_PORTFOLIO: FunctionalRecoveryPortfolio = Object.freeze({
  id: "early-hacking-v1",
  title: "Early hacking reset portfolio",
  targets: Object.freeze([
    target("BitWire", ["CyberSec"]),
    target("Neurotrainer I", ["CyberSec"]),
    target("Synaptic Enhancement Implant", ["CyberSec"]),
  ]),
  explanation: "One explicit, small hacking portfolio used to demonstrate a complete repeatable augmentation cycle.",
});

export const FUNCTIONAL_RECOVERY_FINANCIAL_RESERVE = 25_000_000;
export const FUNCTIONAL_RECOVERY_RESTART_SCRIPT = "bootstrap.js";

function target(name: string, acceptableFactions: readonly string[]): AugmentationPurchaseTarget {
  return Object.freeze({
    name,
    desiredFinalCount: 1,
    includePrerequisites: true,
    acceptableFactions: Object.freeze([...acceptableFactions]),
    targetId: `functional-recovery:${name}`,
  });
}
