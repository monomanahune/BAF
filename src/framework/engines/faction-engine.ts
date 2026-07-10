import type { FactionName, NS } from "@ns";

export function joinFactionInvitations(ns: NS): void {
  for (const faction of ns.singularity.checkFactionInvitations() as FactionName[]) {
    ns.singularity.joinFaction(faction);
    ns.print(`[FACTION] Joined ${faction}`);
  }
}

export function workForHackingFaction(ns: NS, faction: FactionName): boolean {
  return ns.singularity.workForFaction(faction, "hacking", false);
}
