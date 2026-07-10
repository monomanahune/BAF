import type { NS, FactionName } from "@ns";
import {
  joinFactionInvitations,
  workForHackingFaction,
} from "../engines/faction-engine";
import { hasSingularityAccess } from "../common/singularity";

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
  if (!hasSingularityAccess(ns)) return;

  joinFactionInvitations(ns);

  const faction =
    normalizeFaction(ns, options.preferredFaction) ?? chooseFaction(ns);

  if (!faction) return;

  const ok = workForHackingFaction(ns, faction);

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
