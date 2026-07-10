import type { NS } from "@ns";

export function hasSingularityAccess(ns: NS): boolean {
  const singularity = (ns as any).singularity;

  return Boolean(
    singularity &&
      typeof singularity.checkFactionInvitations === "function" &&
      typeof singularity.joinFaction === "function" &&
      typeof singularity.workForFaction === "function" &&
      typeof singularity.getOwnedAugmentations === "function" &&
      typeof singularity.getAugmentationsFromFaction === "function" &&
      typeof singularity.getFactionRep === "function"
  );
}
