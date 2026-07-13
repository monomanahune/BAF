import type { NS } from "@ns";
import { AugmentationObserver } from "../augmentations/augmentation-observer";
import { AugmentationPurchasePlanner } from "../augmentations/augmentation-purchase-planner";
import type {
  AugmentationPlanningIssue,
  AugmentationPurchaseTarget,
} from "../augmentations/augmentation-purchase-planning";
import {
  BITBURNER_3_0_1_PRICING_DEFAULTS,
  getBitburner301StandardPurchaseMultiplier,
} from "../augmentations/augmentation-pricing-model";
import { AugmentationRepository } from "../augmentations/augmentation-repository";

export async function main(ns: NS): Promise<void> {
  const parsedTargets = parseTargets(ns.args[0]);

  if (parsedTargets.status === "invalid") {
    ns.tprint(`[AUG][PLAN][INVALID-ARGUMENT] ${parsedTargets.message}`);
    printUsage(ns);
    return;
  }

  const reserve = parseNonNegativeNumber(ns.args[1]) ?? 0;
  const availableMoney = parseNonNegativeNumber(ns.args[2]) ?? ns.getServerMoneyAvailable("home");
  const sourceFile11Level = ns.getResetInfo().ownedSF.get(11) ?? 0;
  const standardPurchaseMultiplier = parsePositiveNumber(ns.args[3])
    ?? getBitburner301StandardPurchaseMultiplier(sourceFile11Level);
  const observation = new AugmentationObserver(new AugmentationRepository(ns)).observe();

  ns.tprint(`[AUG][PLAN] observationStatus=${observation.status} observedAt=${observation.observedAt}`);
  if (!observation.snapshot) {
    ns.tprint(`[AUG][PLAN] ${observation.explanation}`);
    for (const error of observation.errors) {
      ns.tprint(`[AUG][PLAN][OBSERVATION-ERROR] ${error.message}`);
    }
    return;
  }

  const snapshot = observation.snapshot;
  const pricing = Object.freeze({
    ...BITBURNER_3_0_1_PRICING_DEFAULTS,
    standardPurchaseMultiplier,
  });
  const result = new AugmentationPurchasePlanner().plan(snapshot, Object.freeze({
    snapshotObservedAt: snapshot.observedAt,
    targets: parsedTargets.targets,
    availableMoney,
    financialReserve: reserve,
    pricing,
  }));

  ns.tprint(`[AUG][PLAN] status=${result.status}`);
  ns.tprint(`[AUG][PLAN] snapshot=${snapshot.observedAt}`);
  ns.tprint(`[AUG][PLAN] targets=${formatTargets(parsedTargets.targets)}`);
  ns.tprint(`[AUG][PLAN] pricing=Bitburner-3.0.1 standard=${pricing.standardPurchaseMultiplier} neuroFlux=${pricing.neuroFluxLevelMultiplier} soaMoney=${pricing.shadowsOfAnarchyPurchaseMultiplier} soaRep=${pricing.shadowsOfAnarchyReputationMultiplier}`);
  ns.tprint(`[AUG][PLAN] ${result.explanation}`);

  if (!result.plan) {
    printIssues(ns, "WARNING", result.warnings);
    printIssues(ns, "ERROR", result.errors);
    return;
  }

  const plan = result.plan;
  ns.tprint(`[AUG][PLAN] planId=${plan.planId} complete=${plan.complete}`);
  ns.tprint(`[AUG][PLAN][BUDGET] available=${formatMoney(plan.availableMoney)} reserve=${formatMoney(plan.financialReserve)} spendable=${formatMoney(plan.spendableBudget)} total=${formatMoney(plan.totalProjectedCost)} remaining=${formatMoney(plan.projectedRemainingBudget)}`);

  ns.tprint("[AUG][PLAN][ALREADY-SATISFIED]");
  for (const target of plan.targetsAlreadySatisfied) {
    ns.tprint(`  ${target.targetId} ${target.name}: owned=${target.ownedBeforePlanning} desired=${target.desiredFinalCount}`);
  }

  ns.tprint("[AUG][PLAN][PREREQUISITE-CLOSURE]");
  for (const entry of plan.prerequisiteClosure) {
    ns.tprint(
      `  depth=${entry.dependencyDepth ?? "unknown"} ${entry.name} relation=${entry.relationship} ` +
      `desired=${entry.desiredFinalCount} owned=${entry.ownedBeforePlanning} buy=${entry.copiesToPurchase} ` +
      `prerequisites=${entry.prerequisites?.join(", ") || (entry.prerequisites ? "none" : "unknown")} ` +
      `targets=${entry.requiredByTargetIds.join(", ")}`
    );
  }

  ns.tprint("[AUG][PLAN][PROJECTED-PURCHASES]");
  for (const purchase of plan.purchases) {
    ns.tprint(
      `  ${String(purchase.sequenceIndex).padStart(2, "0")}. ${purchase.augmentationName} ` +
      `faction=${purchase.selectedFaction} factionRep=${purchase.factionReputation} ` +
      `base=${formatMoney(purchase.baseObservedPrice)} projected=${formatMoney(purchase.projectedPrice)} ` +
      `priceMultiplier=${purchase.priceMultiplier} repRequired=${purchase.reputationRequired} ` +
      `ownership=${purchase.ownershipBefore}->${purchase.ownershipAfter} relation=${purchase.relationship} ` +
      `targets=${purchase.targetIds.join(", ")} | ${purchase.explanation}`
    );
  }

  ns.tprint("[AUG][PLAN][SATISFIED-BY-PLAN]");
  for (const target of plan.targetsSatisfiedByPlan) {
    ns.tprint(`  ${target.targetId} ${target.name}: ${target.ownedBeforePlanning}->${target.projectedFinalCount}/${target.desiredFinalCount}`);
  }

  ns.tprint("[AUG][PLAN][BLOCKED-TARGETS]");
  for (const target of plan.blockedTargets) {
    ns.tprint(`  ${target.targetId} ${target.name}: ${target.explanation}`);
    printIssues(ns, "BLOCKER", target.issues);
  }

  printIssues(ns, "UNKNOWN", plan.unknownFacts);
  printIssues(ns, "WARNING", result.warnings);
  printIssues(ns, "ERROR", result.errors);
  ns.tprint(`[AUG][PLAN][EXPLANATION] ${plan.explanation}`);
}

type ParsedTargets =
  | Readonly<{ status: "valid"; targets: readonly AugmentationPurchaseTarget[] }>
  | Readonly<{ status: "invalid"; message: string }>;

function parseTargets(value: string | number | boolean | undefined): ParsedTargets {
  if (typeof value !== "string" || !value.trim()) {
    return { status: "invalid", message: "The first argument must contain explicit targets." };
  }

  const source = value.trim();
  if (source.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(source);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        return { status: "invalid", message: "JSON target input must be a non-empty array." };
      }

      const targets: AugmentationPurchaseTarget[] = [];
      for (const entry of parsed) {
        const target = parseJsonTarget(entry);
        if (!target) {
          return { status: "invalid", message: "Each JSON target requires name, positive integer desiredFinalCount and boolean includePrerequisites." };
        }
        targets.push(target);
      }
      return { status: "valid", targets: Object.freeze(targets) };
    } catch (error) {
      return { status: "invalid", message: `Target JSON could not be parsed: ${error instanceof Error ? error.message : String(error)}` };
    }
  }

  const targets = source.split(",").map((entry): AugmentationPurchaseTarget | null => {
    const separator = entry.lastIndexOf("=");
    const name = (separator >= 0 ? entry.slice(0, separator) : entry).trim();
    const count = separator >= 0 ? Number(entry.slice(separator + 1).trim()) : 1;
    if (!name || !Number.isInteger(count) || count <= 0) return null;
    return Object.freeze({
      name,
      desiredFinalCount: count,
      includePrerequisites: true,
    });
  });

  if (targets.some((target) => target === null)) {
    return { status: "invalid", message: "Compact targets must use Name or Name=positiveFinalCount." };
  }

  return { status: "valid", targets: Object.freeze(targets.filter((target): target is AugmentationPurchaseTarget => target !== null)) };
}

function parseJsonTarget(value: unknown): AugmentationPurchaseTarget | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.name !== "string" || !record.name.trim()) return null;
  if (!Number.isInteger(record.desiredFinalCount) || (record.desiredFinalCount as number) <= 0) return null;
  if (typeof record.includePrerequisites !== "boolean") return null;
  if (record.targetId !== undefined && typeof record.targetId !== "string") return null;
  if (record.acceptableFactions !== undefined && (
    !Array.isArray(record.acceptableFactions) ||
    !record.acceptableFactions.every((faction) => typeof faction === "string")
  )) return null;

  return Object.freeze({
    name: record.name,
    desiredFinalCount: record.desiredFinalCount as number,
    includePrerequisites: record.includePrerequisites,
    acceptableFactions: record.acceptableFactions
      ? Object.freeze([...(record.acceptableFactions as string[])])
      : undefined,
    targetId: record.targetId as string | undefined,
  });
}

function printIssues(ns: NS, label: string, issues: readonly AugmentationPlanningIssue[]): void {
  for (const issue of issues) {
    ns.tprint(
      `[AUG][PLAN][${label}] ${issue.code}` +
      `${issue.augmentationName ? ` augmentation=${issue.augmentationName}` : ""}` +
      `${issue.faction ? ` faction=${issue.faction}` : ""}` +
      `${issue.targetIds.length > 0 ? ` targets=${issue.targetIds.join(",")}` : ""} | ${issue.message}`
    );
  }
}

function formatTargets(targets: readonly AugmentationPurchaseTarget[]): string {
  return targets.map((target) =>
    `${target.name}=>${target.desiredFinalCount}${target.includePrerequisites ? "+prerequisites" : ""}`
  ).join("; ");
}

function parseNonNegativeNumber(value: string | number | boolean | undefined): number | null {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function parsePositiveNumber(value: string | number | boolean | undefined): number | null {
  const parsed = parseNonNegativeNumber(value);
  return parsed !== null && parsed > 0 ? parsed : null;
}

function formatMoney(value: number): string {
  if (Math.abs(value) >= 1_000_000_000_000) return `$${(value / 1_000_000_000_000).toFixed(3)}t`;
  if (Math.abs(value) >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(3)}b`;
  if (Math.abs(value) >= 1_000_000) return `$${(value / 1_000_000).toFixed(3)}m`;
  return `$${value.toFixed(2)}`;
}

function printUsage(ns: NS): void {
  ns.tprint("Usage: run framework/tools/augmentation-purchase-plan.js TARGETS [reserve] [availableMoney] [standardMultiplier]");
  ns.tprint("Compact TARGETS: 'The Red Pill,NeuroFlux Governor=8'");
  ns.tprint("JSON TARGETS: '[{\"name\":\"The Red Pill\",\"desiredFinalCount\":1,\"includePrerequisites\":true,\"acceptableFactions\":[\"Daedalus\"],\"targetId\":\"red-pill\"}]'");
}
