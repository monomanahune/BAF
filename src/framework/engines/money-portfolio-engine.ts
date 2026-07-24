import type { NS } from "@ns";
import { createBatchExecutionRequests } from "../common/batch-planning";
import {
  executeExecutionPlan,
  planExecutionRequests,
  type ExecutionPlan,
  type ExecutionResult,
} from "../core/execution-engine";
import type { ExecutionRequest } from "../core/execution-request";
import type { MoneyTargetPortfolioPlan } from "../decision/money-target-portfolio";
import {
  createRamBudget,
  getRamBudgetTotal,
  type RamBudget,
} from "../scheduler/ram-allocator";

export interface MoneyPortfolioAllocation {
  readonly target: string;
  readonly batchGroups: number;
  readonly plannedRam: number;
  readonly expectedMoneyPerSecond: number;
  readonly expectedMoneyPerGbSecond: number;
}

export interface MoneyPortfolioExecutionResult {
  readonly success: boolean;
  readonly execution: ExecutionResult;
  readonly allocations: readonly MoneyPortfolioAllocation[];
  readonly residualBudget: RamBudget;
  readonly residualRam: number;
  readonly expectedMoneyPerSecond: number;
  readonly explanation: string;
}

export interface MoneyPortfolioEngineOptions {
  readonly ramBudget: RamBudget;
  readonly homeReservedRam: number;
  readonly spacingMs: number;
}

export async function runMoneyPortfolioEngine(
  ns: NS,
  portfolio: MoneyTargetPortfolioPlan,
  options: MoneyPortfolioEngineOptions
): Promise<MoneyPortfolioExecutionResult> {
  let acceptedRequests: ExecutionRequest[] = [];
  let acceptedPlan: ExecutionPlan | null = null;
  const allocations: MoneyPortfolioAllocation[] = [];

  for (const entry of portfolio.entries) {
    let groups = 0;
    for (let group = 0; group < entry.capacity.maximumGroups; group++) {
      const groupRequests = createBatchExecutionRequests(
        ns,
        entry.capacity,
        1,
        options.spacingMs,
        group
      );
      const tentativeRequests = [...acceptedRequests, ...groupRequests];
      const tentativePlan = planExecutionRequests(ns, tentativeRequests, {
        homeReservedRam: options.homeReservedRam,
        ramBudget: options.ramBudget,
      });
      if (!tentativePlan) break;
      acceptedRequests = tentativeRequests;
      acceptedPlan = tentativePlan;
      groups++;
    }
    if (groups > 0) {
      allocations.push(Object.freeze({
        target: entry.target,
        batchGroups: groups,
        plannedRam: groups * entry.capacity.singleBatchRam,
        expectedMoneyPerSecond: groups * entry.expectedMoneyPerSecondPerGroup,
        expectedMoneyPerGbSecond: entry.expectedMoneyPerGbSecond,
      }));
    }
  }

  if (!acceptedPlan) {
    return emptyResult(options.ramBudget, "No complete multi-target batch group fits the allocated money RAM.");
  }

  const residualBudget = subtractExecutionPlan(ns, options.ramBudget, acceptedPlan);
  const execution = await executeExecutionPlan(ns, acceptedPlan);
  const expectedMoneyPerSecond = allocations.reduce(
    (total, allocation) => total + allocation.expectedMoneyPerSecond,
    0
  );
  return Object.freeze({
    success: execution.success,
    execution,
    allocations: Object.freeze(allocations),
    residualBudget,
    residualRam: getRamBudgetTotal(residualBudget),
    expectedMoneyPerSecond,
    explanation: execution.success
      ? `Launched ${allocations.reduce((total, allocation) => total + allocation.batchGroups, 0)} batch group(s) across ${allocations.length} target(s).`
      : "Atomic multi-target batch launch failed.",
  });
}

function subtractExecutionPlan(ns: NS, budget: RamBudget, plan: ExecutionPlan): RamBudget {
  const remaining = createRamBudget(budget.slices);
  const byHost = new Map(remaining.slices.map((slice) => [slice.host, slice]));

  for (const item of plan.requests) {
    const scriptRam = ns.getScriptRam(item.request.script, "home");
    for (const allocation of item.allocations) {
      const slice = byHost.get(allocation.host);
      if (slice) slice.ram = Math.max(0, slice.ram - allocation.threads * scriptRam);
    }
  }

  return remaining;
}

function emptyResult(budget: RamBudget, explanation: string): MoneyPortfolioExecutionResult {
  return Object.freeze({
    success: false,
    execution: Object.freeze({
      requestedThreads: 0,
      plannedThreads: 0,
      launchedThreads: 0,
      plannedRam: 0,
      launchedRam: 0,
      plannedHosts: Object.freeze([]),
      launchedHosts: Object.freeze([]),
      failedHosts: Object.freeze([]),
      success: false,
    }),
    allocations: Object.freeze([]),
    residualBudget: createRamBudget(budget.slices),
    residualRam: getRamBudgetTotal(budget),
    expectedMoneyPerSecond: 0,
    explanation,
  });
}
