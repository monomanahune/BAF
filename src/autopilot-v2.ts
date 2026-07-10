import type { NS } from "@ns";

// Current framework entry point.
import { allocateRam, createRamBudget } from "./framework/scheduler/ram-allocator";
import { stopScriptsEverywhere } from "./framework/core/execution-engine";
import { runInfrastructureManager } from "./framework/managers/infrastructure-manager";
import { selectAutopilotTargets } from "./framework/managers/target-manager";
import { isMoneyTargetPrepared, runMoneyManager } from "./framework/managers/money-manager";
import { runXpManager } from "./framework/managers/xp-manager";
import { runShareManager } from "./framework/managers/share-manager";
import { manageFaction } from "./framework/managers/faction-manager";
import { determineRunState } from "./framework/state/run-state-machine";
import { GameContext } from "./framework/context/game-context"; 
import { analyzeBottleneck } from "./framework/decision/bottleneck-analyzer"

const MANAGED_SCRIPTS = [
  "loop.js",
  "farm-xp.js",
  "share-ram-loop.js",
  "hack-once.js",
  "grow-once.js",
  "weaken-once.js",
  "batch-manager.js",
  "bootstrap.js",
  "prepare.js",
  "farm.js",
]; 

export async function main(ns: NS): Promise<void> {

  let lastSignature = "";

  while (true) {
    runInfrastructureManager(ns);

    const ctx = new GameContext(ns);
    const state = determineRunState(ns, ctx);
    const bottleneck = analyzeBottleneck(ns, ctx);

    ns.tprint(
      `[BOTTLENECK] ${bottleneck.bottleneck} | ${bottleneck.reason}`
    );

    const policy = {
      moneyRatio: bottleneck.policy.moneyRatio,
      xpRatio: bottleneck.policy.xpRatio,
      shareRatio: bottleneck.policy.shareRatio,
      homeReservedRam: 32,
    };

    await manageFaction(ns, {
      preferredFaction: bottleneck.policy.preferredFaction,
    });

    ns.tprint(`[STATE] ${state.phase} | ${state.reason}`);
    ns.tprint(`[BOTTLENECK] ${bottleneck.bottleneck} | ${bottleneck.reason}`);

    const allocation = allocateRam(ns, policy, MANAGED_SCRIPTS); 

    const { moneyTarget, xpTarget } = selectAutopilotTargets(ns);

    const moneyRam = sumRam(allocation.money);
    const xpRam = sumRam(allocation.xp);
    const shareRam = sumRam(allocation.share);
    const moneyBudget = createRamBudget(allocation.money);
    const xpBudget = createRamBudget(allocation.xp);
    const shareBudget = createRamBudget(allocation.share);

    ns.tprint(
      `[AUTO] money=${moneyTarget} xp=${xpTarget} ` +
      `ram=${moneyRam.toFixed(1)}/${xpRam.toFixed(1)}/${shareRam.toFixed(1)}`
    );

    const prepared = isMoneyTargetPrepared(ns, moneyTarget, 0.95, 1);

    const signature = JSON.stringify({ 
      moneyTarget,
      xpTarget,
      prepared,
      moneyRam: bucket(moneyRam),
      xpRam: bucket(xpRam),
      shareRam: bucket(shareRam),
    });

    if (signature !== lastSignature) {
      ns.tprint(`[AUTO] Reconfiguration detected.`); 

      stopScriptsEverywhere(ns, MANAGED_SCRIPTS);

      if (moneyRam > 1) {
        await runMoneyManager(ns, {
          target: moneyTarget,
          ramBudget: moneyBudget,
          homeReservedRam: policy.homeReservedRam,
        });
      }

      if (xpRam > 1) {
        await runXpManager(ns, {
          target: xpTarget,
          ramBudget: xpBudget,
          homeReservedRam: policy.homeReservedRam,
        });
      }

      if (shareRam > 1) {
        await runShareManager(ns, {
          ramBudget: shareBudget,
          homeReservedRam: policy.homeReservedRam,
        });
      }

      lastSignature = signature;
    } else {
      ns.print(`[AUTO] No change, keeping current deployment.`);
    }

    await ns.sleep(60_000);
  }
}

function sumRam(slices: { ram: number }[]): number {
  return slices.reduce((sum, slice) => sum + slice.ram, 0);
}

function bucket(value: number): number {
  return Math.floor(value / 128) * 128;
}
