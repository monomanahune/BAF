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

export const FUNCTIONAL_RECOVERY_TACTICAL_SCRIPTS = Object.freeze([
  "loop.js",
  "farm.js",
  "farm-xp.js",
  "share-ram-loop.js",
  "hack-once.js",
  "grow-once.js",
  "weaken-once.js",
  "batch-manager.js",
  "prepare.js",
]);

export interface AccessAcquisitionConfiguration {
  readonly automaticPurchaseEnabled: boolean;
  readonly financialReserve: number;
  readonly observationIntervalMs: number;
  readonly attemptCooldownMs: number;
  readonly maximumPlanAgeMs: number;
  readonly maximumPurchaseCost: number | null;
}

export const FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION: AccessAcquisitionConfiguration = Object.freeze({
  automaticPurchaseEnabled: true,
  financialReserve: 250_000,
  observationIntervalMs: 30_000,
  attemptCooldownMs: 60_000,
  maximumPlanAgeMs: 5_000,
  maximumPurchaseCost: null,
});

export interface AccessRuntimeCapacityConfiguration {
  readonly automaticPurchaseEnabled: boolean;
  readonly financialReserve: number;
  readonly observationIntervalMs: number;
  readonly attemptCooldownMs: number;
  readonly maximumPlanAgeMs: number;
  readonly maximumPurchaseCost: number | null;
  readonly hostnamePrefix: string;
  readonly homeReservedRam: number;
}

export const FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION: AccessRuntimeCapacityConfiguration = Object.freeze({
  automaticPurchaseEnabled: true,
  financialReserve: FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION.financialReserve,
  observationIntervalMs: 30_000,
  attemptCooldownMs: 60_000,
  maximumPlanAgeMs: 5_000,
  maximumPurchaseCost: null,
  hostnamePrefix: "baf-access",
  homeReservedRam: 32,
});

function target(name: string, acceptableFactions: readonly string[]): AugmentationPurchaseTarget {
  return Object.freeze({
    name,
    desiredFinalCount: 1,
    includePrerequisites: true,
    acceptableFactions: Object.freeze([...acceptableFactions]),
    targetId: `functional-recovery:${name}`,
  });
}
