import type { NS, FactionName } from "@ns";
import { AugmentationName } from "../framework/types/game-types"

interface AugCandidate {
  name: AugmentationName;
  factions: FactionName[];
  basePrice: number;
  repReq: number;
  prereqs: AugmentationName[];
}

interface PlannedAug {
  name: AugmentationName;
  faction: FactionName;
  basePrice: number;
  paidPrice: number;
  repReq: number;
}

const PRICE_MULTIPLIER = 1.9;

export async function main(ns: NS): Promise<void> {
  const includeNeuroFlux = Boolean(ns.args[0] ?? false);

  const player = ns.getPlayer();
  const factions = player.factions as FactionName[];

  const owned = new Set(
    ns.singularity.getOwnedAugmentations(true) as AugmentationName[]
  );

  const candidates = collectCandidates(ns, factions, owned, includeNeuroFlux);
  const plan = buildPlan(ns, candidates);

  printPlan(ns, plan);
}

function collectCandidates(
  ns: NS,
  factions: FactionName[],
  owned: Set<AugmentationName>,
  includeNeuroFlux: boolean
): AugCandidate[] {
  const byName = new Map<AugmentationName, AugCandidate>();

  for (const faction of factions) {
    const augs = ns.singularity.getAugmentationsFromFaction(
      faction
    ) as AugmentationName[];

    for (const aug of augs) {
      if (!includeNeuroFlux && aug === "NeuroFlux Governor") continue;
      if (owned.has(aug)) continue;

      const basePrice = ns.singularity.getAugmentationPrice(aug);
      const repReq = ns.singularity.getAugmentationRepReq(aug);
      const prereqs = ns.singularity.getAugmentationPrereq(
        aug
      ) as AugmentationName[];

      const existing = byName.get(aug);

      if (existing) {
        existing.factions.push(faction);
      } else {
        byName.set(aug, {
          name: aug,
          factions: [faction],
          basePrice,
          repReq,
          prereqs,
        });
      }
    }
  }

  return [...byName.values()];
}

function buildPlan(ns: NS, candidates: AugCandidate[]): PlannedAug[] {
  const byName = new Map(candidates.map((c) => [c.name, c]));
  const planned = new Set<AugmentationName>();
  const result: PlannedAug[] = [];

  while (planned.size < candidates.length) {
    const available = candidates.filter((c) => {
      if (planned.has(c.name)) return false;

      return c.prereqs.every((p) => !byName.has(p) || planned.has(p));
    });

    if (available.length === 0) {
      ns.tprint("[ERROR] Impossible de résoudre les prérequis.");
      break;
    }

    available.sort((a, b) => b.basePrice - a.basePrice);

    const chosen = available[0];
    const faction = chooseFaction(ns, chosen);

    const multiplier = Math.pow(PRICE_MULTIPLIER, result.length);
    const paidPrice = chosen.basePrice * multiplier;

    result.push({
      name: chosen.name,
      faction,
      basePrice: chosen.basePrice,
      paidPrice,
      repReq: chosen.repReq,
    });

    planned.add(chosen.name);
  }

  return result;
}

function chooseFaction(ns: NS, candidate: AugCandidate): FactionName {
  const factionsByRep = [...candidate.factions].sort((a, b) => {
    const repA = ns.singularity.getFactionRep(a);
    const repB = ns.singularity.getFactionRep(b);
    return repB - repA;
  });

  return factionsByRep[0];
}

function printPlan(ns: NS, plan: PlannedAug[]): void {
  let total = 0;

  ns.tprint("=== AUGMENTATION PLAN ===");

  for (let i = 0; i < plan.length; i++) {
    const item = plan[i];
    total += item.paidPrice;

    ns.tprint(
      `${String(i + 1).padStart(2, "0")}. ${item.name} | ${item.faction} | ` +
        `base=${ns.format.number(item.basePrice)} | ` +
        `paid=${ns.format.number(item.paidPrice)} | ` +
        `rep=${ns.format.number(item.repReq)}`
    );
  }

  ns.tprint("=========================");
  ns.tprint(`Total estimated cost: ${ns.format.number(total)}`);
}
