import type { NS } from "@ns";
import { manageFaction } from "../managers/faction-manager";

export async function main(ns: NS): Promise<void> {
  await runFactionManagerRegressionTest();
  ns.tprint("Faction manager regression test passed.");
}

async function runFactionManagerRegressionTest(): Promise<void> {
  const noPreferenceNs = createFactionNs();

  await manageFaction(noPreferenceNs);

  if (noPreferenceNs.workCalls.length !== 0) {
    throw new Error("Faction manager should not choose faction work without a preference.");
  }

  const preferredNs = createFactionNs();

  await manageFaction(preferredNs, {
    preferredFaction: "The Black Hand",
  });

  if (preferredNs.workCalls[0] !== "The Black Hand") {
    throw new Error("Faction manager should work for the preferred joined faction.");
  }
}

interface FactionFakeNs extends NS {
  workCalls: string[];
}

function createFactionNs(): FactionFakeNs {
  const workCalls: string[] = [];

  return {
    workCalls,
    getPlayer: () => ({
      factions: ["The Black Hand", "Sector-12"],
    }),
    print: () => undefined,
    singularity: {
      checkFactionInvitations: () => [],
      joinFaction: () => true,
      workForFaction: (faction: string) => {
        workCalls.push(faction);
        return true;
      },
      getOwnedAugmentations: () => [],
      getAugmentationsFromFaction: () => [],
      getFactionRep: () => 0,
    },
  } as unknown as FactionFakeNs;
}
