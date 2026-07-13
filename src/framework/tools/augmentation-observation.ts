import type { NS } from "@ns";
import { AugmentationObserver } from "../augmentations/augmentation-observer";
import { AugmentationRepository } from "../augmentations/augmentation-repository";
import type {
  AugmentationObservation,
  AugmentationObservationIssue,
} from "../augmentations/augmentation-observation";

export async function main(ns: NS): Promise<void> {
  const result = new AugmentationObserver(
    new AugmentationRepository(ns)
  ).observe();

  ns.tprint(`[AUG][OBSERVE] status=${result.status}`);
  ns.tprint(`[AUG][OBSERVE] ${result.explanation}`);

  ns.tprint("[AUG][CAPABILITIES]");
  for (const capability of result.capabilities) {
    ns.tprint(`  ${capability.capability}: ${capability.status} | ${capability.explanation}`);
  }

  if (!result.snapshot) {
    printIssues(ns, "ERROR", result.errors);
    printIssues(ns, "WARNING", result.warnings);
    return;
  }

  const snapshot = result.snapshot;

  ns.tprint(`[AUG][SNAPSHOT] observedAt=${snapshot.observedAt}`);
  ns.tprint(`[AUG][FACTIONS] ${snapshot.joinedFactions.join(", ") || "none"}`);

  ns.tprint("[AUG][FACTION-REPUTATION]");
  for (const faction of snapshot.factionReputations) {
    ns.tprint(`  ${faction.faction}: ${formatUnknownNumber(faction.reputation)}`);
  }

  ns.tprint("[AUG][INSTALLED]");
  for (const entry of snapshot.installedAugmentations) {
    ns.tprint(`  ${entry.name} x${entry.count}`);
  }

  ns.tprint("[AUG][PURCHASED-NOT-INSTALLED]");
  for (const entry of snapshot.purchasedAugmentations) {
    ns.tprint(`  ${entry.name} x${entry.count}`);
  }

  ns.tprint("[AUG][OFFERS]");
  for (const offer of snapshot.factionOffers) {
    ns.tprint(`  ${offer.faction}: ${offer.augmentations.join(", ") || "none"}`);
  }

  ns.tprint("[AUG][AUGMENTATIONS]");
  for (const augmentation of snapshot.augmentations) {
    printAugmentation(ns, augmentation);
  }

  printIssues(ns, "WARNING", result.warnings);
  printIssues(ns, "ERROR", result.errors);
}

function printAugmentation(ns: NS, augmentation: AugmentationObservation): void {
  ns.tprint(
    `  ${augmentation.name} | factions=${augmentation.offeredByFactions.join(", ") || "none"} ` +
    `installed=${augmentation.installedCount} purchased=${augmentation.purchasedCount} ` +
    `repeatable=${formatUnknownBoolean(augmentation.repeatable)} level=${formatUnknownNumber(augmentation.observableLevel)}`
  );
  ns.tprint(
    `    price=${formatUnknownMoney(augmentation.price)} ` +
    `rep=${formatUnknownNumber(augmentation.reputationRequired)} ` +
    `prereq=${augmentation.prerequisites ? augmentation.prerequisites.join(", ") || "none" : "unknown"}`
  );

  if (augmentation.unavailableFacts.length > 0) {
    ns.tprint(`    unavailable=${augmentation.unavailableFacts.join(", ")}`);
  }

  printIssues(ns, "AUG-WARNING", augmentation.warnings);
}

function printIssues(
  ns: NS,
  label: string,
  issues: readonly AugmentationObservationIssue[]
): void {
  for (const issue of issues) {
    ns.tprint(
      `[AUG][${label}] ${issue.kind}` +
      `${issue.capability ? ` capability=${issue.capability}` : ""}` +
      `${issue.subject ? ` subject=${issue.subject}` : ""} | ${issue.message}`
    );
  }
}

function formatUnknownMoney(value: number | null): string {
  if (value === null) {
    return "unknown";
  }

  if (value >= 1_000_000_000_000) {
    return `$${(value / 1_000_000_000_000).toFixed(3)}t`;
  }

  if (value >= 1_000_000_000) {
    return `$${(value / 1_000_000_000).toFixed(3)}b`;
  }

  if (value >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(3)}m`;
  }

  return `$${value.toFixed(0)}`;
}

function formatUnknownNumber(value: number | null): string {
  return value === null ? "unknown" : String(value);
}

function formatUnknownBoolean(value: boolean | null): string {
  return value === null ? "unknown" : value ? "yes" : "no";
}
