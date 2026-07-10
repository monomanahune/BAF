import type { NS } from "@ns";
import { analyzeInfrastructureUpgrades } from "../infrastructure/infrastructure-upgrade-analyzer";
import {
  executePurchasedServerPlan,
  type PurchasedServerExecutionOptions,
  type PurchasedServerExecutionResult,
} from "../infrastructure/purchased-server-executor";
import { planPurchasedServers, type PurchasedServerPlan } from "../infrastructure/purchased-server-planner";

export async function main(ns: NS): Promise<void> {
  const args = parseArgs(ns);
  const analysis = analyzeInfrastructureUpgrades(ns);
  const budget = args.budget ?? ns.getServerMoneyAvailable("home");
  const plan = planPurchasedServers(ns, {
    budget,
    reserve: args.reserve,
    recommendations: analysis.options,
  });
  const options: PurchasedServerExecutionOptions = {
    dryRun: !args.execute,
    hostnamePrefix: args.prefix,
    abortOnFirstFailure: args.abortOnFirstFailure,
    reserve: args.reserve,
  };

  printPlanSummary(ns, plan, options);

  const result = executePurchasedServerPlan(ns, plan, options);

  printResult(ns, result);
}

interface ToolArgs {
  execute: boolean;
  prefix: string;
  reserve: number;
  budget: number | null;
  abortOnFirstFailure: boolean;
}

function parseArgs(ns: NS): ToolArgs {
  const args = ns.args.map((arg) => String(arg));

  return {
    execute: args.includes("--execute"),
    prefix: getStringFlag(args, "--prefix") ?? "pserv",
    reserve: getNumberFlag(args, "--reserve") ?? 0,
    budget: getNumberFlag(args, "--budget"),
    abortOnFirstFailure: args.includes("--abort-on-first-failure"),
  };
}

function printPlanSummary(
  ns: NS,
  plan: PurchasedServerPlan,
  options: PurchasedServerExecutionOptions
): void {
  ns.tprint("[PURCHASED][EXECUTE] Plan summary");
  ns.tprint(`  ${padLabel("Mode")}${options.dryRun ? "dry-run" : "execute"}`);
  ns.tprint(`  ${padLabel("Prefix")}${options.hostnamePrefix}`);
  ns.tprint(`  ${padLabel("Reserve")}${formatMoney(options.reserve)}`);
  ns.tprint(`  ${padLabel("Actions")}${plan.steps.length}`);
  ns.tprint(`  ${padLabel("Planned cost")}${formatMoney(plan.totalCost)}`);
  ns.tprint(`  ${padLabel("Plan RAM gain")}${formatRam(plan.netRamGain)}`);
}

function printResult(ns: NS, result: PurchasedServerExecutionResult): void {
  ns.tprint("[PURCHASED][EXECUTE] Result");
  ns.tprint(`  ${padLabel("Status")}${result.status}`);
  ns.tprint(`  ${padLabel("Requested")}${result.actionsRequested}`);
  ns.tprint(`  ${padLabel("Succeeded")}${result.actionsSucceeded}`);
  ns.tprint(`  ${padLabel("Failed")}${result.actionsFailed}`);
  ns.tprint(`  ${padLabel("Skipped")}${result.actionsSkipped}`);
  ns.tprint(`  ${padLabel("Spent")}${formatMoney(result.amountSpent)}`);
  ns.tprint(`  ${padLabel("RAM gained")}${formatRam(result.ramGained)}`);

  for (const action of result.actionResults) {
    ns.tprint(
      `  [${action.status}] #${action.index + 1} ${action.requested.type} ` +
        `${action.targetHostname} target=${formatRam(action.requested.targetRam)} ` +
        `cost=${formatMoney(action.actualCost)} gain=${formatRam(action.actualRamGain)}` +
        (action.error ? ` | ${action.error}` : "")
    );
  }

  for (const error of result.errors) {
    ns.tprint(`  [ERROR] ${error}`);
  }
}

function getStringFlag(args: string[], name: string): string | null {
  const prefix = `${name}=`;
  const value = args.find((arg) => arg.startsWith(prefix));

  if (!value) {
    return null;
  }

  return value.slice(prefix.length);
}

function getNumberFlag(args: string[], name: string): number | null {
  const raw = getStringFlag(args, name);

  if (raw === null) {
    return null;
  }

  const value = Number(raw);

  return Number.isFinite(value) && value >= 0 ? value : null;
}

function formatRam(ram: number): string {
  if (ram >= 1024) {
    return `${(ram / 1024).toFixed(1)}TB`;
  }

  return `${ram.toFixed(1)}GB`;
}

function formatMoney(value: number): string {
  if (value >= 1_000_000_000_000) {
    return `$${(value / 1_000_000_000_000).toFixed(3)}t`;
  }

  if (value >= 1_000_000_000) {
    return `$${(value / 1_000_000_000).toFixed(3)}b`;
  }

  if (value >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(3)}m`;
  }

  return `$${value.toFixed(0)}`;
}

function padLabel(label: string): string {
  return `${label.padEnd(12, " ")}: `;
}
