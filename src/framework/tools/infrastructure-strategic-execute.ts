import type { NS } from "@ns";
import { InfrastructureStrategicExecutionAdapter } from "../infrastructure/infrastructure-strategic-execution-adapter";
import { InfrastructureStrategicOpportunityEvaluator } from "../infrastructure/infrastructure-strategic-opportunity-evaluator";
import { getPurchasedServerPlanFingerprint } from "../infrastructure/purchased-server-plan-fingerprint";
import {
  executePurchasedServerPlan,
  type PurchasedServerExecutionOptions,
  type PurchasedServerExecutionResult,
} from "../infrastructure/purchased-server-executor";
import type { StrategicGoal, StrategicObjective } from "../strategy/strategic-decision";
import type { StrategicExecutionHandoff } from "../strategy/strategic-execution-gateway";
import type { StrategicExecutionResult } from "../strategy/strategic-execution-result";

const MANUAL_ADVISORY_CYCLE_ID = "manual-infrastructure-strategic-execution";
const MANUAL_DECISION_CYCLE_ID = "manual-infrastructure-decision";
const MANUAL_DECISION_ID = "manual-infrastructure-decision:purchased-servers";
const MANUAL_APPROVAL_ID = "manual-infrastructure-approval";
const DEFAULT_GOAL: StrategicGoal = "complete-bitnode";
const DEFAULT_OBJECTIVE: StrategicObjective = "increase-compute-capacity";

export async function main(ns: NS): Promise<void> {
  const args = parseArgs(ns);
  const availableMoney = args.budget ?? ns.getServerMoneyAvailable("home");
  const context = {
    availableMoney,
    financialReserve: args.reserve,
    horizonSeconds: 3600,
    tacticalPhase: "manual",
    strategicGoal: DEFAULT_GOAL,
    activeObjective: DEFAULT_OBJECTIVE,
  };
  const evaluation = new InfrastructureStrategicOpportunityEvaluator(ns)
    .evaluateInfrastructureOpportunities(context);
  const opportunity = evaluation.opportunities[0] ?? null;
  const plan = evaluation.purchasedServerPlan;

  if (!opportunity) {
    ns.tprint(`[INFRA][STRATEGIC][EXECUTE] No executable opportunity: ${evaluation.skippedReason ?? plan.reason}`);
    return;
  }

  const handoff = createManualHandoff(opportunity.id, args.evaluatedAt);
  const options: PurchasedServerExecutionOptions = {
    dryRun: !args.execute,
    hostnamePrefix: args.prefix,
    abortOnFirstFailure: args.abortOnFirstFailure,
    reserve: args.reserve,
  };
  const adapter = new InfrastructureStrategicExecutionAdapter();
  const result = adapter.execute({
    handoff,
    opportunity,
    plan,
    executionOptions: options,
    executor: (selectedPlan, selectedOptions) =>
      executePurchasedServerPlan(ns, selectedPlan, selectedOptions),
    evaluatedAt: args.evaluatedAt,
    maxHandoffAgeMs: args.maxHandoffAgeMs,
  });

  printHandoff(ns, handoff);
  printPlan(ns, plan.steps.length, plan.totalCost, plan.netRamGain, opportunity.planFingerprint);
  printStrategicResult(ns, result);
  printDomainResult(ns, result.domainResult);
}

interface ToolArgs {
  readonly execute: boolean;
  readonly prefix: string;
  readonly reserve: number;
  readonly budget: number | null;
  readonly abortOnFirstFailure: boolean;
  readonly evaluatedAt: number;
  readonly maxHandoffAgeMs?: number;
}

function parseArgs(ns: NS): ToolArgs {
  const args = ns.args.map((arg) => String(arg));
  const evaluatedAt = getNumberFlag(args, "--evaluated-at") ?? Date.now();

  return {
    execute: args.includes("--execute"),
    prefix: getStringFlag(args, "--prefix") ?? "pserv",
    reserve: getNumberFlag(args, "--reserve") ?? 0,
    budget: getNumberFlag(args, "--budget"),
    abortOnFirstFailure: args.includes("--abort-on-first-failure"),
    evaluatedAt,
    maxHandoffAgeMs: getNumberFlag(args, "--max-handoff-age-ms") ?? undefined,
  };
}

function createManualHandoff(
  opportunityId: string,
  timestamp: number
): StrategicExecutionHandoff {
  return Object.freeze({
    id: `handoff:${MANUAL_ADVISORY_CYCLE_ID}:${MANUAL_DECISION_ID}:${MANUAL_APPROVAL_ID}`,
    approvalId: MANUAL_APPROVAL_ID,
    advisoryCycleId: MANUAL_ADVISORY_CYCLE_ID,
    decisionCycleId: MANUAL_DECISION_CYCLE_ID,
    decisionId: MANUAL_DECISION_ID,
    opportunityId,
    domain: "infrastructure",
    goal: DEFAULT_GOAL,
    objective: DEFAULT_OBJECTIVE,
    approvedAt: timestamp,
    createdAt: timestamp,
    approvalSource: "manual-tool",
    explanation: "Manual infrastructure strategic execution handoff.",
  });
}

function printHandoff(ns: NS, handoff: StrategicExecutionHandoff): void {
  ns.tprint("[INFRA][STRATEGIC][HANDOFF]");
  ns.tprint(`  ${padLabel("id")}${handoff.id}`);
  ns.tprint(`  ${padLabel("decision")}${handoff.decisionId}`);
  ns.tprint(`  ${padLabel("opportunity")}${handoff.opportunityId}`);
  ns.tprint(`  ${padLabel("domain")}${handoff.domain}`);
  ns.tprint(`  ${padLabel("goal")}${handoff.goal}`);
  ns.tprint(`  ${padLabel("objective")}${handoff.objective}`);
}

function printPlan(
  ns: NS,
  actionCount: number,
  totalCost: number,
  ramGain: number,
  fingerprint: string
): void {
  ns.tprint("[INFRA][STRATEGIC][PLAN]");
  ns.tprint(`  ${padLabel("fingerprint")}${fingerprint}`);
  ns.tprint(`  ${padLabel("actions")}${actionCount}`);
  ns.tprint(`  ${padLabel("cost")}${formatMoney(totalCost)}`);
  ns.tprint(`  ${padLabel("ram gain")}${formatRam(ramGain)}`);
}

function printStrategicResult(
  ns: NS,
  result: StrategicExecutionResult<PurchasedServerExecutionResult>
): void {
  ns.tprint("[INFRA][STRATEGIC][RESULT]");
  ns.tprint(`  ${padLabel("status")}${result.status}`);
  ns.tprint(`  ${padLabel("execution")}${result.executionId}`);
  ns.tprint(`  ${padLabel("executor")}${result.executorId}`);
  ns.tprint(`  ${padLabel("dry-run")}${result.dryRun ? "yes" : "no"}`);
  ns.tprint(`  ${result.explanation}`);

  for (const error of result.errors) {
    ns.tprint(`  [ERROR] ${error.field}: ${error.message}`);
  }

  if (result.retryRecommendation) {
    ns.tprint(`  [RETRY] ${result.retryRecommendation}`);
  }
}

function printDomainResult(
  ns: NS,
  result: PurchasedServerExecutionResult | null
): void {
  if (!result) {
    ns.tprint("[INFRA][STRATEGIC][DOMAIN] none");
    return;
  }

  ns.tprint("[INFRA][STRATEGIC][DOMAIN]");
  ns.tprint(`  ${padLabel("status")}${result.status}`);
  ns.tprint(`  ${padLabel("requested")}${result.actionsRequested}`);
  ns.tprint(`  ${padLabel("succeeded")}${result.actionsSucceeded}`);
  ns.tprint(`  ${padLabel("failed")}${result.actionsFailed}`);
  ns.tprint(`  ${padLabel("skipped")}${result.actionsSkipped}`);
  ns.tprint(`  ${padLabel("spent")}${formatMoney(result.amountSpent)}`);
  ns.tprint(`  ${padLabel("ram gained")}${formatRam(result.ramGained)}`);

  for (const action of result.actionResults) {
    ns.tprint(
      `  [${action.status}] #${action.index + 1} ${action.requested.type} ` +
      `${action.targetHostname} target=${formatRam(action.requested.targetRam)} ` +
      `cost=${formatMoney(action.actualCost)} gain=${formatRam(action.actualRamGain)}` +
      (action.error ? ` | ${action.error}` : "")
    );
  }

  for (const error of result.errors) {
    ns.tprint(`  [DOMAIN][ERROR] ${error}`);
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
  return `${label.padEnd(14, " ")}: `;
}
