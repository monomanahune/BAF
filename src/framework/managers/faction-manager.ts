import type { NS, FactionName } from "@ns";

const FACTION_PRIORITY: FactionName[] = [
  "Daedalus",
  "BitRunners",
  "The Black Hand",
  "NiteSec",
  "CyberSec",
];

export interface FactionManagerOptions {
  preferredFaction?: string;
}

export async function manageFaction(
  ns: NS,
  options: FactionManagerOptions = {}
): Promise<void> {
  joinInvitations(ns);

  const faction =
    normalizeFaction(ns, options.preferredFaction) ?? chooseFaction(ns);

  if (!faction) return;

  const ok = ns.singularity.workForFaction(faction, "hacking", false);

  if (ok) {
    ns.print(`[FACTION] Working for ${faction}`);
  }
}

function normalizeFaction(ns: NS, faction?: string): FactionName | null {
  if (!faction) return null;

  const joined = ns.getPlayer().factions as FactionName[];

  if (!joined.includes(faction as FactionName)) {
    return null;
  }

  return faction as FactionName;
}

function joinInvitations(ns: NS): void {
  for (const faction of ns.singularity.checkFactionInvitations() as FactionName[]) {
    ns.singularity.joinFaction(faction);
    ns.print(`[FACTION] Joined ${faction}`);
  }
}

function chooseFaction(ns: NS): FactionName | null {
  const joined = ns.getPlayer().factions as FactionName[];

  for (const faction of FACTION_PRIORITY) {
    if (!joined.includes(faction)) continue;
    if (!hasUsefulAugmentations(ns, faction)) continue;

    return faction;
  }

  return null;
}

function hasUsefulAugmentations(ns: NS, faction: FactionName): boolean {
  const owned = new Set(ns.singularity.getOwnedAugmentations(true));
  const augs = ns.singularity.getAugmentationsFromFaction(faction);

  return augs.some((aug) => aug !== "NeuroFlux Governor" && !owned.has(aug));
}