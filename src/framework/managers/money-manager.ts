import type { NS } from "@ns";
import type { RamBudget } from "../scheduler/ram-allocator";
import { getRamBudgetTotal } from "../scheduler/ram-allocator";
import { runMoneyLoopEngine } from "../engines/money-loop-engine";
import { runBatchEngine } from "../engines/batch-engine";
import { isPreparedForBatch, runPrepareEngine } from "../engines/prepare-engine";

export interface MoneyManagerOptions {
  target: string;
  ramBudget: RamBudget;
  homeReservedRam: number;
}

export async function runMoneyManager(
  ns: NS,
  options: MoneyManagerOptions
): Promise<void> {
  if (shouldUseBatch(ns, options)) {
    if (!isPreparedForBatch(ns, options.target, 0.95, 1)) {
      await runPrepareEngine(ns, {
        target: options.target,
        ramBudget: options.ramBudget,
        homeReservedRam: options.homeReservedRam,
        moneyThreshold: 0.95,
        securityThreshold: 1,
      });

      return;
    }

    const ok = await runBatchEngine(ns, {
      target: options.target,
      ramBudget: options.ramBudget,
      homeReservedRam: options.homeReservedRam,
      requestedHackRatio: 0.03,
      spacingMs: 500,
    });

    if (ok) return;

    ns.print("[MONEY] Batch failed, falling back to loop.");
  }

  await runMoneyLoopEngine(
    ns,
    options.target,
    options.ramBudget,
    options.homeReservedRam
  );
}

export function isMoneyTargetPrepared(
  ns: NS,
  target: string,
  moneyThreshold = 0.95,
  securityThreshold = 1
): boolean {
  return isPreparedForBatch(ns, target, moneyThreshold, securityThreshold);
}

function shouldUseBatch(ns: NS, options: MoneyManagerOptions): boolean {
  const hacking = ns.getHackingLevel();
  const maxMoney = ns.getServerMaxMoney(options.target);
  const requiredHack = ns.getServerRequiredHackingLevel(options.target);
  const hackChance = ns.hackAnalyzeChance(options.target);

  return (
    hacking >= 600 &&
    hacking >= requiredHack &&
    hackChance >= 0.85 &&
    maxMoney >= 1_000_000_000 &&
    getRamBudgetTotal(options.ramBudget) >= 1024
  );
}
