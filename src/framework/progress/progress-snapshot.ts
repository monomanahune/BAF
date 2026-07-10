import type { FactionName, NS } from "@ns";
import { hasSingularityAccess } from "../common/singularity";

export interface ProgressSnapshot {
  timestamp: number;
  hackingLevel: number;
  hackingXp: number;
  money: number;
  daedalusRep: number;
}

export function createProgressSnapshot(ns: NS): ProgressSnapshot {
  return {
    timestamp: Date.now(),
    hackingLevel: ns.getHackingLevel(),
    hackingXp: ns.getPlayer().exp.hacking,
    money: ns.getServerMoneyAvailable("home"),
    daedalusRep: getFactionRepSafe(ns, "Daedalus"),
  };
}

function getFactionRepSafe(ns: NS, faction: FactionName): number {
  try {
    if (!hasSingularityAccess(ns)) return 0;
    if (!ns.getPlayer().factions.includes(faction)) return 0;
    return ns.singularity.getFactionRep(faction as any);
  } catch {
    return 0;
  }
}
