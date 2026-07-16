import type { NS } from "@ns";

export type AugmentationResetStatus =
  | "continue-current-run"
  | "prepare-reset"
  | "ready-to-install"
  | "blocked"
  | "invalid";

export interface AugmentationResetAssessmentOptions {
  readonly minimumPurchasedCount: number;
  readonly mandatoryPortfolioSatisfied: boolean;
  readonly reputationWorkStillProfitable: boolean;
  readonly affordableTargetsRemaining: boolean;
  readonly productiveMoneyPerSecond: number;
  readonly productiveXpPerSecond: number;
  readonly minimumRunAgeMs: number;
  readonly runAgeMs: number;
  readonly bootstrapReady: boolean;
  readonly restartScript: string;
  readonly incompatibleOperationActive: boolean;
}

export interface AugmentationResetAssessment {
  readonly status: AugmentationResetStatus;
  readonly purchasedCount: number;
  readonly blockers: readonly string[];
  readonly explanation: string;
}

export interface AugmentationInstallationResult {
  readonly status: "dry-run" | "installing" | "blocked" | "invalid" | "failed";
  readonly restartScript: string;
  readonly purchasedAugmentations: readonly string[];
  readonly explanation: string;
}

export function assessAugmentationReset(
  purchasedCount: number,
  options: AugmentationResetAssessmentOptions
): AugmentationResetAssessment {
  const blockers: string[] = [];
  if (!options.restartScript.trim()) blockers.push("Restart script is not configured.");
  if (!options.bootstrapReady) blockers.push("Post-reset Bootstrap is not ready.");
  if (options.incompatibleOperationActive) blockers.push("An incompatible Singularity operation is active.");

  if (purchasedCount <= 0) {
    return assessment("continue-current-run", purchasedCount, blockers, "No purchased augmentation is queued.");
  }
  if (!options.mandatoryPortfolioSatisfied || purchasedCount < options.minimumPurchasedCount) {
    return assessment("prepare-reset", purchasedCount, blockers, "Minimum explicit portfolio is not yet satisfied.");
  }
  if (options.reputationWorkStillProfitable || options.affordableTargetsRemaining) {
    return assessment("continue-current-run", purchasedCount, blockers, "Profitable near-term augmentation progression remains.");
  }
  if (options.runAgeMs < options.minimumRunAgeMs && options.productiveMoneyPerSecond + options.productiveXpPerSecond > 0) {
    return assessment("prepare-reset", purchasedCount, blockers, "Run age threshold is not met while productive execution continues.");
  }
  if (blockers.length > 0) {
    return assessment("blocked", purchasedCount, blockers, blockers.join(" "));
  }
  return assessment("ready-to-install", purchasedCount, [], "Explicit portfolio, reset value and post-reset readiness are satisfied.");
}

export function installAugmentations(
  ns: NS,
  assessment: AugmentationResetAssessment,
  restartScript: string,
  liveEnabled: boolean
): AugmentationInstallationResult {
  const installed = ns.singularity.getOwnedAugmentations(false);
  const allOwned = ns.singularity.getOwnedAugmentations(true);
  const queued = multisetDifference(allOwned, installed);

  if (assessment.status !== "ready-to-install" || queued.length === 0) {
    return installation("blocked", restartScript, queued, "Assessment is not ready-to-install or no queued augmentations exist.");
  }
  if (!restartScript.trim() || !ns.fileExists(restartScript, "home")) {
    return installation("invalid", restartScript, queued, "Configured restart script does not exist on home.");
  }
  if (!liveEnabled) {
    return installation("dry-run", restartScript, queued, "Installation validated; live mutation is disabled.");
  }

  try {
    ns.singularity.installAugmentations(restartScript);
    return installation("installing", restartScript, queued, "installAugmentations invoked with the explicit restart script.");
  } catch (error) {
    return installation(
      "failed",
      restartScript,
      queued,
      error instanceof Error ? error.message : String(error)
    );
  }
}

function assessment(
  status: AugmentationResetStatus,
  purchasedCount: number,
  blockers: readonly string[],
  explanation: string
): AugmentationResetAssessment {
  return Object.freeze({
    status,
    purchasedCount,
    blockers: Object.freeze([...blockers]),
    explanation,
  });
}

function installation(
  status: AugmentationInstallationResult["status"],
  restartScript: string,
  purchasedAugmentations: readonly string[],
  explanation: string
): AugmentationInstallationResult {
  return Object.freeze({
    status,
    restartScript,
    purchasedAugmentations: Object.freeze([...purchasedAugmentations]),
    explanation,
  });
}

function multisetDifference(all: readonly string[], installed: readonly string[]): string[] {
  const remaining = new Map<string, number>();
  for (const name of installed) remaining.set(name, (remaining.get(name) ?? 0) + 1);
  const result: string[] = [];
  for (const name of all) {
    const count = remaining.get(name) ?? 0;
    if (count > 0) remaining.set(name, count - 1);
    else result.push(name);
  }
  return result.sort((a, b) => a.localeCompare(b));
}
