import type { NS } from "@ns";
import { createRamBudget, getRamBudgetTotal, type RamBudget } from "../scheduler/ram-allocator";
import { runMoneyLoopEngineDetailed } from "../engines/money-loop-engine";
import { runBatchEngineDetailed } from "../engines/batch-engine";
import {
  runMoneyPortfolioEngine,
  type MoneyPortfolioAllocation,
} from "../engines/money-portfolio-engine";
import { isPreparedForBatch, runPrepareEngineDetailed } from "../engines/prepare-engine";
import { runMoneyEngine, type MoneyEngineResult } from "../engines/money-engine";
import { planMoneyTargetPortfolio } from "../decision/money-target-portfolio";
import type {
  TacticalExecutionMode,
  TargetExecutionCandidate,
} from "../decision/target-execution-decision";

const MONEY_BATCH_HACK_RATIO = 0.03;
const MONEY_BATCH_TOTAL_HACK_CAP = 0.30;
const MONEY_BATCH_SPACING_MS = 500;
const MONEY_PORTFOLIO_MAX_TARGETS = Number.POSITIVE_INFINITY;

export interface MoneyManagerOptions {
  target: string;
  ramBudget: RamBudget;
  homeReservedRam: number;
  executionMode?: Extract<TacticalExecutionMode, "lightweight-fallback" | "prepare" | "money-engine" | "batch">;
  targetCandidates?: readonly TargetExecutionCandidate[];
}

export interface MoneyManagerResult {
  readonly mode: TacticalExecutionMode;
  readonly status: string;
  readonly plannedRam: number;
  readonly launchedRam: number;
  readonly plannedThreads: number;
  readonly launchedThreads: number;
  readonly plannedHosts: readonly string[];
  readonly activeHosts: readonly string[];
  readonly failedHosts: readonly { readonly host: string; readonly reason: string }[];
  readonly targetAllocations: readonly MoneyPortfolioAllocation[];
  readonly preparationTarget: string | null;
  readonly residualBudget: RamBudget;
  readonly residualRam: number;
  readonly expectedMoneyPerSecond: number;
  readonly explanation: string;
}

export async function runMoneyManager(
  ns: NS,
  options: MoneyManagerOptions
): Promise<MoneyManagerResult> {
  const mode = options.executionMode ?? (shouldUseBatch(ns, options) ? "batch" : "money-engine");

  if (mode === "lightweight-fallback") {
    const launched = await runMoneyLoopEngineDetailed(ns, options.target, options.ramBudget, options.homeReservedRam);
    return result(
      "lightweight-fallback",
      launched.launchedThreads > 0 ? launched.success ? "launched" : "partial" : "failed",
      launched.plannedRam,
      launched.launchedRam,
      launched.plannedThreads,
      launched.launchedThreads,
      launched.plannedHosts,
      launched.launchedHosts,
      launched.failedHosts,
      `Fallback ${launched.launchedThreads}/${launched.requestedThreads} thread(s) launched.`
    );
  }

  if (mode === "prepare" || !isPreparedForBatch(ns, options.target, 0.95, 1)) {
    const preparation = await runPrepareEngineDetailed(ns, {
      target: options.target,
      ramBudget: options.ramBudget,
      homeReservedRam: options.homeReservedRam,
      moneyThreshold: 0.95,
      securityThreshold: 1,
    });
    return result(
      "prepare",
      preparation.status,
      preparation.plannedRam,
      preparation.launchedRam,
      preparation.plannedThreads,
      preparation.launchedThreads,
      preparation.plannedHosts,
      preparation.activeHosts,
      preparation.failedHosts,
      preparation.explanation
    );
  }

  if (mode === "batch") {
    if (options.targetCandidates && options.targetCandidates.length > 0) {
      const portfolioResult = await runPortfolio(ns, options);
      if (portfolioResult) return portfolioResult;
    }
    const batch = await runBatchEngineDetailed(ns, {
      target: options.target,
      ramBudget: options.ramBudget,
      homeReservedRam: options.homeReservedRam,
      requestedHackRatio: MONEY_BATCH_HACK_RATIO,
      spacingMs: MONEY_BATCH_SPACING_MS,
      maxTotalHackRatio: MONEY_BATCH_TOTAL_HACK_CAP,
    });

    if (batch.success) {
      return result(
        "batch",
        "launched",
        batch.plannedRam,
        batch.launchedRam,
        batch.requestedThreads,
        batch.launchedThreads,
        batch.plannedHosts,
        batch.activeHosts,
        batch.failedHosts,
        batch.explanation
      );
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
    plannedHosts: engine.plannedHosts,
    activeHosts: engine.activeHosts,
    failedHosts: engine.failedHosts,
    targetAllocations: Object.freeze([]),
    preparationTarget: null,
    residualBudget: createRamBudget([]),
    residualRam: 0,
    expectedMoneyPerSecond: 0,
    explanation: engine.explanation,
  });
}

async function runPortfolio(
  ns: NS,
  options: MoneyManagerOptions
): Promise<MoneyManagerResult | null> {
  const totalRam = getRamBudgetTotal(options.ramBudget);
  const portfolio = planMoneyTargetPortfolio(ns, {
    candidates: options.targetCandidates ?? [],
    availableRam: totalRam,
    requestedHackRatio: MONEY_BATCH_HACK_RATIO,
    maximumTotalHackRatio: MONEY_BATCH_TOTAL_HACK_CAP,
    maximumTargets: MONEY_PORTFOLIO_MAX_TARGETS,
  });
  const execution = await runMoneyPortfolioEngine(ns, portfolio, {
    ramBudget: options.ramBudget,
    homeReservedRam: options.homeReservedRam,
    spacingMs: MONEY_BATCH_SPACING_MS,
  });
  const preparation = portfolio.preparationCandidate && execution.residualRam > 0
    ? await runPrepareEngineDetailed(ns, {
        target: portfolio.preparationCandidate.target,
        ramBudget: execution.residualBudget,
        homeReservedRam: options.homeReservedRam,
        moneyThreshold: 0.95,
        securityThreshold: 1,
      })
    : null;

  if (execution.allocations.length === 0 && !preparation) return null;

  const activeHosts = new Set([
    ...execution.execution.launchedHosts,
    ...(preparation?.activeHosts ?? []),
  ]);
  const plannedHosts = new Set([
    ...execution.execution.plannedHosts,
    ...(preparation?.plannedHosts ?? []),
  ]);
  const failedHosts = [
    ...execution.execution.failedHosts,
    ...(preparation?.failedHosts ?? []),
  ];
  const plannedRam = execution.execution.plannedRam + (preparation?.plannedRam ?? 0);
  const launchedRam = execution.execution.launchedRam + (preparation?.launchedRam ?? 0);
  const plannedThreads = execution.execution.plannedThreads + (preparation?.plannedThreads ?? 0);
  const launchedThreads = execution.execution.launchedThreads + (preparation?.launchedThreads ?? 0);
  const batchSucceeded = execution.allocations.length === 0 || execution.success;
  const preparationSucceeded = !preparation ||
    preparation.status === "prepared" ||
    preparation.launchedThreads > 0;
  const residualBudget = constrainToCurrentlyFreeRam(
    ns,
    execution.residualBudget,
    options.homeReservedRam
  );
  return Object.freeze({
    mode: execution.allocations.length > 0 ? "batch" : "prepare",
    status: batchSucceeded && preparationSucceeded
      ? "launched"
      : launchedThreads > 0 ? "partial" : "failed",
    plannedRam,
    launchedRam,
    plannedThreads,
    launchedThreads,
    plannedHosts: Object.freeze([...plannedHosts].sort()),
    activeHosts: Object.freeze([...activeHosts].sort()),
    failedHosts: Object.freeze(failedHosts),
    targetAllocations: execution.allocations,
    preparationTarget: preparation ? portfolio.preparationCandidate?.target ?? null : null,
    residualBudget,
    residualRam: getRamBudgetTotal(residualBudget),
    expectedMoneyPerSecond: execution.expectedMoneyPerSecond,
    explanation: `${execution.explanation}${preparation
      ? ` Residual RAM prepares ${portfolio.preparationCandidate?.target}.`
      : ""}`,
  });
}

function result(
  mode: TacticalExecutionMode,
  status: string,
  plannedRam: number,
  launchedRam: number,
  plannedThreads: number,
  launchedThreads: number,
  plannedHosts: readonly string[],
  activeHosts: readonly string[],
  failedHosts: readonly { readonly host: string; readonly reason: string }[],
  explanation: string
): MoneyManagerResult {
  return Object.freeze({
    mode,
    status,
    plannedRam,
    launchedRam,
    plannedThreads,
    launchedThreads,
    plannedHosts: Object.freeze([...plannedHosts]),
    activeHosts: Object.freeze([...activeHosts]),
    failedHosts: Object.freeze([...failedHosts]),
    targetAllocations: Object.freeze([]),
    preparationTarget: null,
    residualBudget: createRamBudget([]),
    residualRam: 0,
    expectedMoneyPerSecond: 0,
    explanation,
  });
}

function constrainToCurrentlyFreeRam(
  ns: NS,
  budget: RamBudget,
  homeReservedRam: number
): RamBudget {
  return createRamBudget(budget.slices
    .map((slice) => ({
      host: slice.host,
      ram: Math.min(
        slice.ram,
        Math.max(
          0,
          ns.getServerMaxRam(slice.host) -
          ns.getServerUsedRam(slice.host) -
          (slice.host === "home" ? homeReservedRam : 0)
        )
      ),
    }))
    .filter((slice) => slice.ram > 0));
}
