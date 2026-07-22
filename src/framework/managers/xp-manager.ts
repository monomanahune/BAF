import type { NS } from "@ns";
import type { RamBudget } from "../scheduler/ram-allocator";
import { runXpEngineDetailed } from "../engines/xp-engine";
import { runPrepareEngineDetailed } from "../engines/prepare-engine";
import type { TacticalExecutionMode } from "../decision/target-execution-decision";

export interface XpManagerOptions {
  target: string;
  ramBudget: RamBudget;
  homeReservedRam: number;
  executionMode?: Extract<TacticalExecutionMode, "prepare" | "xp-engine">;
}

export interface XpManagerResult {
  readonly mode: Extract<TacticalExecutionMode, "prepare" | "xp-engine">;
  readonly status: "launched" | "partial" | "failed";
  readonly plannedRam: number;
  readonly launchedRam: number;
  readonly plannedThreads: number;
  readonly launchedThreads: number;
  readonly plannedHosts: readonly string[];
  readonly activeHosts: readonly string[];
  readonly failedHosts: readonly { readonly host: string; readonly reason: string }[];
  readonly explanation: string;
}

export async function runXpManager(
  ns: NS,
  options: XpManagerOptions
): Promise<XpManagerResult> {
  if (options.executionMode === "prepare") {
    const preparation = await runPrepareEngineDetailed(ns, {
      target: options.target,
      ramBudget: options.ramBudget,
      homeReservedRam: options.homeReservedRam,
      moneyThreshold: 0.95,
      securityThreshold: 1,
    });
    return Object.freeze({
      mode: "prepare",
      status: preparation.launchedThreads > 0 || preparation.status === "prepared" ? "launched" : "failed",
      plannedRam: preparation.plannedRam,
      launchedRam: preparation.launchedRam,
      plannedThreads: preparation.plannedThreads,
      launchedThreads: preparation.launchedThreads,
      plannedHosts: preparation.plannedHosts,
      activeHosts: preparation.activeHosts,
      failedHosts: preparation.failedHosts,
      explanation: preparation.explanation,
    });
  }
  const execution = await runXpEngineDetailed(
    ns,
    options.target,
    options.ramBudget,
    options.homeReservedRam
  );
  return Object.freeze({
    mode: "xp-engine",
    status: execution.success ? "launched" : execution.launchedThreads > 0 ? "partial" : "failed",
    plannedRam: execution.plannedRam,
    launchedRam: execution.launchedRam,
    plannedThreads: execution.plannedThreads,
    launchedThreads: execution.launchedThreads,
    plannedHosts: execution.plannedHosts,
    activeHosts: execution.launchedHosts,
    failedHosts: execution.failedHosts,
    explanation: `XP engine launched ${execution.launchedThreads}/${execution.requestedThreads} requested thread(s).`,
  });
}
