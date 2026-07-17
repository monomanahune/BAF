import type { NS } from "@ns";
import type { RamBudget } from "../scheduler/ram-allocator";
import { getRamBudgetTotal } from "../scheduler/ram-allocator";
import { runMoneyLoopEngine } from "../engines/money-loop-engine";
import { runBatchEngineDetailed } from "../engines/batch-engine";
import { isPreparedForBatch, runPrepareEngine } from "../engines/prepare-engine";
import { runMoneyEngine, type MoneyEngineResult } from "../engines/money-engine";
import type { TacticalExecutionMode } from "../decision/target-execution-decision";

export interface MoneyManagerOptions {
  target: string;
  ramBudget: RamBudget;
  homeReservedRam: number;
  executionMode?: Extract<TacticalExecutionMode, "lightweight-fallback" | "prepare" | "money-engine" | "batch">;
}

export interface MoneyManagerResult {
  readonly mode: TacticalExecutionMode;
  readonly status: string;
  readonly plannedRam: number;
  readonly launchedRam: number;
  readonly plannedThreads: number;
  readonly launchedThreads: number;
  readonly explanation: string;
}

export async function runMoneyManager(
  ns: NS,
  options: MoneyManagerOptions
): Promise<MoneyManagerResult> {
  const mode = options.executionMode ?? (shouldUseBatch(ns, options) ? "batch" : "money-engine");

  if (mode === "lightweight-fallback") {
    const launched = await runMoneyLoopEngine(ns, options.target, options.ramBudget, options.homeReservedRam);
    return result(
      "lightweight-fallback",
      launched ? "launched" : "failed",
      options,
      launched ? getRamBudgetTotal(options.ramBudget) : 0,
      0
    );
  }

  if (mode === "prepare" || !isPreparedForBatch(ns, options.target, 0.95, 1)) {
    const status = await runPrepareEngine(ns, {
      target: options.target,
      ramBudget: options.ramBudget,
      homeReservedRam: options.homeReservedRam,
      moneyThreshold: 0.95,
      securityThreshold: 1,
    });
    return result(mode === "prepare" ? mode : "prepare", status, options, 0, 0);
  }

  if (mode === "batch") {
    const batch = await runBatchEngineDetailed(ns, {
      target: options.target,
      ramBudget: options.ramBudget,
      homeReservedRam: options.homeReservedRam,
      requestedHackRatio: 0.03,
      spacingMs: 500,
    });

    if (batch.success) {
      return result("batch", "launched", options, batch.launchedRam, batch.launchedThreads);
    }

    ns.print(`[MONEY] Batch failed; retaining normal money execution. ${batch.explanation}`);
  }

  const normal = await runMoneyEngine(ns, options);
  return fromMoneyEngine(normal);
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

function fromMoneyEngine(engine: MoneyEngineResult): MoneyManagerResult {
  return Object.freeze({
    mode: "money-engine",
    status: engine.success ? "launched" : engine.launchedThreads > 0 ? "partial" : "failed",
    plannedRam: engine.plannedRam,
    launchedRam: engine.launchedRam,
    plannedThreads: engine.plannedThreads,
    launchedThreads: engine.launchedThreads,
    explanation: engine.explanation,
  });
}

function result(
  mode: TacticalExecutionMode,
  status: string,
  options: MoneyManagerOptions,
  launchedRam: number,
  launchedThreads: number
): MoneyManagerResult {
  return Object.freeze({
    mode,
    status,
    plannedRam: getRamBudgetTotal(options.ramBudget),
    launchedRam,
    plannedThreads: 0,
    launchedThreads,
    explanation: `${mode} returned ${status} for ${options.target}.`,
  });
}
