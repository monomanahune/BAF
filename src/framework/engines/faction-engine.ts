import type { FactionName, NS } from "@ns";
import { hasSingularityAccess } from "../common/singularity";

export function joinFactionInvitations(ns: NS): void {
  if (!hasSingularityAccess(ns)) return;

  for (const faction of ns.singularity.checkFactionInvitations() as FactionName[]) {
    ns.singularity.joinFaction(faction);
    ns.print(`[FACTION] Joined ${faction}`);
  }
}

export function workForHackingFaction(ns: NS, faction: FactionName): boolean {
  if (!hasSingularityAccess(ns)) return false;

  return ns.singularity.workForFaction(faction, "hacking", false);
}
