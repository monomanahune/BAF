import type { NS, FactionName } from "@ns";
import {
  joinFactionInvitations,
  workForHackingFaction,
} from "../engines/faction-engine";
import { hasSingularityAccess } from "../common/singularity";

export interface FactionManagerOptions {
  preferredFaction?: string;
}

export async function manageFaction(
  ns: NS,
  options: FactionManagerOptions = {}
): Promise<void> {
  if (!hasSingularityAccess(ns)) return;

  joinFactionInvitations(ns);

  const faction = normalizeFaction(ns, options.preferredFaction);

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
