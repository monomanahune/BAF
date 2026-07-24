import type { NS } from "@ns";
import {
  planBatchTargetCapacity,
  type BatchTargetCapacityPlan,
} from "../common/batch-planning";
import type { TargetExecutionCandidate } from "./target-execution-decision";

export interface MoneyTargetPortfolioEntry {
  readonly target: string;
  readonly capacity: BatchTargetCapacityPlan;
  readonly expectedMoneyPerGbSecond: number;
  readonly expectedMoneyPerSecondPerGroup: number;
}

export interface MoneyPreparationCandidate {
  readonly target: string;
  readonly preparationRam: number;
  readonly expectedMoneyPerSecond: number;
  readonly efficiency: number;
}

export interface MoneyTargetPortfolioPlan {
  readonly entries: readonly MoneyTargetPortfolioEntry[];
  readonly preparationCandidate: MoneyPreparationCandidate | null;
  readonly exclusions: readonly { readonly target: string; readonly reason: string }[];
  readonly explanation: string;
}

export interface MoneyTargetPortfolioOptions {
  readonly candidates: readonly TargetExecutionCandidate[];
  readonly availableRam: number;
  readonly requestedHackRatio: number;
  readonly maximumTotalHackRatio: number;
  readonly maximumTargets: number;
}

export function planMoneyTargetPortfolio(
  ns: NS,
  options: MoneyTargetPortfolioOptions
): MoneyTargetPortfolioPlan {
  const entries: MoneyTargetPortfolioEntry[] = [];
  const exclusions: { target: string; reason: string }[] = [];

  for (const candidate of options.candidates) {
    if (!candidate.prepared || candidate.mode !== "batch") continue;
    const capacity = planBatchTargetCapacity(ns, candidate.target, {
      requestedHackRatio: options.requestedHackRatio,
      maximumTotalHackRatio: options.maximumTotalHackRatio,
      maximumSingleBatchRam: options.availableRam,
    });
    if (!capacity) {
      exclusions.push({
        target: candidate.target,
        reason: "No complete safe batch fits the current aggregate money budget.",
      });
      continue;
    }
    entries.push(Object.freeze({
      target: candidate.target,
      capacity,
      expectedMoneyPerGbSecond: capacity.expectedMoneyPerGbSecond,
      expectedMoneyPerSecondPerGroup: capacity.expectedMoneyPerSecondPerGroup,
    }));
  }

  entries.sort(compareEntries);
  const selectedEntries = entries.slice(0, Math.max(1, options.maximumTargets));
  const preparationCandidate = selectPreparationCandidate(options.candidates);

  return Object.freeze({
    entries: Object.freeze(selectedEntries),
    preparationCandidate,
    exclusions: Object.freeze(exclusions
      .sort((a, b) => a.target.localeCompare(b.target))
      .map((entry) => Object.freeze(entry))),
    explanation: selectedEntries.length > 0
      ? `Ranked ${selectedEntries.length} prepared batch target(s) by expected money per GB-second.`
      : preparationCandidate
        ? `No prepared batch target fits; ${preparationCandidate.target} is the next preparation candidate.`
        : "No prepared batch target or measurable preparation candidate is available.",
  });
}

function selectPreparationCandidate(
  candidates: readonly TargetExecutionCandidate[]
): MoneyPreparationCandidate | null {
  const options = candidates
    .filter((candidate) => !candidate.prepared && candidate.preparationRam > 0)
    .map((candidate) => Object.freeze({
      target: candidate.target,
      preparationRam: candidate.preparationRam,
      expectedMoneyPerSecond: candidate.expectedMoneyPerSecond,
      efficiency: candidate.expectedMoneyPerSecond / candidate.preparationRam,
    }))
    .sort((a, b) =>
      b.efficiency - a.efficiency ||
      b.expectedMoneyPerSecond - a.expectedMoneyPerSecond ||
      a.preparationRam - b.preparationRam ||
      a.target.localeCompare(b.target)
    );
  return options[0] ?? null;
}

function compareEntries(a: MoneyTargetPortfolioEntry, b: MoneyTargetPortfolioEntry): number {
  if (b.expectedMoneyPerGbSecond !== a.expectedMoneyPerGbSecond) {
    return b.expectedMoneyPerGbSecond - a.expectedMoneyPerGbSecond;
  }
  if (b.expectedMoneyPerSecondPerGroup !== a.expectedMoneyPerSecondPerGroup) {
    return b.expectedMoneyPerSecondPerGroup - a.expectedMoneyPerSecondPerGroup;
  }
  if (a.capacity.singleBatchRam !== b.capacity.singleBatchRam) {
    return a.capacity.singleBatchRam - b.capacity.singleBatchRam;
  }
  return a.target.localeCompare(b.target);
}
