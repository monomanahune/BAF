import type { NS } from "@ns";
import type { GameContext } from "../context/game-context";
import { analyzeBottleneck } from "../decision/bottleneck-analyzer";
import { Bottleneck } from "../decision/bottleneck";

export async function main(ns: NS): Promise<void> {
  runBottleneckAnalyzerRegressionTest();
  ns.tprint("Bottleneck analyzer regression test passed.");
}

function runBottleneckAnalyzerRegressionTest(): void {
  const ctx = {} as GameContext;

  const missingPrograms = analyzeBottleneck(
    createBottleneckNs({
      hasPrograms: false,
      money: 0,
      hacking: 1,
      factions: [],
    }),
    ctx
  );

  if (missingPrograms.bottleneck !== Bottleneck.Programs) {
    throw new Error(`Expected programs bottleneck, got ${missingPrograms.bottleneck}.`);
  }

  const needMoney = analyzeBottleneck(
    createBottleneckNs({
      hasPrograms: true,
      money: 10_000,
      hacking: 3_000,
      factions: [],
    }),
    ctx
  );

  if (needMoney.bottleneck !== Bottleneck.Money) {
    throw new Error(`Expected money bottleneck, got ${needMoney.bottleneck}.`);
  }

  const needHacking = analyzeBottleneck(
    createBottleneckNs({
      hasPrograms: true,
      money: 200_000_000_000,
      hacking: 100,
      factions: [],
    }),
    ctx
  );

  if (needHacking.bottleneck !== Bottleneck.HackingLevel) {
    throw new Error(`Expected hacking bottleneck, got ${needHacking.bottleneck}.`);
  }

  const finishBitNode = analyzeBottleneck(
    createBottleneckNs({
      hasPrograms: true,
      money: 200_000_000_000,
      hacking: 3_500,
      factions: ["Daedalus"],
      hasSingularity: true,
    }),
    {
      augmentations: {
        getAvailable: () => [],
      },
    } as unknown as GameContext
  );

  if (finishBitNode.bottleneck !== Bottleneck.FinishBitNode) {
    throw new Error(`Expected finish-bitnode bottleneck, got ${finishBitNode.bottleneck}.`);
  }

  if (finishBitNode.policy.xpRatio !== 0.95 || finishBitNode.policy.shareRatio !== 0) {
    throw new Error("Expected finish-bitnode policy to prioritize XP without share.");
  }
}

function createBottleneckNs(options: {
  hasPrograms: boolean;
  money: number;
  hacking: number;
  factions: string[];
  hasSingularity?: boolean;
}): NS {
  const singularity = options.hasSingularity
    ? {
        checkFactionInvitations: () => [],
        joinFaction: () => true,
        workForFaction: () => true,
        getOwnedAugmentations: () => [],
        getAugmentationsFromFaction: () => [],
        getFactionRep: () => 0,
      }
    : undefined;

  return {
    getHackingLevel: () => options.hacking,
    getServerMoneyAvailable: () => options.money,
    getPlayer: () => ({ factions: options.factions }),
    fileExists: () => options.hasPrograms,
    singularity,
    format: {
      number: (value: number) => String(value),
    },
  } as unknown as NS;
}
