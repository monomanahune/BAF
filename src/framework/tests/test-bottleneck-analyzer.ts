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
}

function createBottleneckNs(options: {
  hasPrograms: boolean;
  money: number;
  hacking: number;
  factions: string[];
}): NS {
  return {
    getHackingLevel: () => options.hacking,
    getServerMoneyAvailable: () => options.money,
    getPlayer: () => ({ factions: options.factions }),
    fileExists: () => options.hasPrograms,
  } as unknown as NS;
}
