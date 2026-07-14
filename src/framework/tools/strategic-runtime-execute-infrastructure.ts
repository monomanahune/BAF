import type { NS } from "@ns";
import { InfrastructureStrategicExecutionAdapter } from "../infrastructure/infrastructure-strategic-execution-adapter";
import type { InfrastructureStrategicOpportunity } from "../infrastructure/infrastructure-strategic-opportunity-evaluator";
import { InfrastructureStrategicOpportunityEvaluator } from "../infrastructure/infrastructure-strategic-opportunity-evaluator";
import { executePurchasedServerPlan } from "../infrastructure/purchased-server-executor";
import { createStrategicDecision, type StrategicDecision, type StrategicEvaluationContext } from "../strategy/strategic-decision";
import type { StrategicDecisionCycleResult } from "../strategy/strategic-evaluator";
import type { StrategicAdvisoryCycleResult } from "../strategy/strategic-advisory-cycle";
import type { StrategicExecutionReadinessSnapshot, StrategicExecutionReadinessResult } from "../strategy/strategic-execution-readiness";
import { StrategicExecutionGateway } from "../strategy/strategic-execution-gateway";
import { InMemoryStrategicRuntimeHistoryStore } from "../runtime-integration/strategic-runtime-history-store";
import type { StrategicRuntimeCycleRecord } from "../runtime-integration/strategic-runtime-model";
import type { StrategicRuntimeReadinessRecord } from "../runtime-integration/strategic-runtime-readiness-model";
import { createDefaultStrategicRuntimeApprovalPolicy } from "../runtime-integration/strategic-runtime-approval-model";
import { StrategicRuntimeApprovalPolicyEvaluator } from "../runtime-integration/strategic-runtime-approval-policy";
import { StrategicRuntimeExecutionCoordinator } from "../runtime-integration/strategic-runtime-execution-coordinator";
import { renderStrategicRuntimeExecutionRecord } from "../runtime-integration/strategic-runtime-execution-diagnostics";

export async function main(ns: NS): Promise<void> {
  const args = parseArgs(ns);
  const evaluatedAt = Date.now();
  const context: StrategicEvaluationContext = {
    availableMoney: args.budget ?? ns.getServerMoneyAvailable("home"),
    financialReserve: args.reserve,
    horizonSeconds: 3600,
    tacticalPhase: "manual",
    strategicGoal: "complete-bitnode",
    activeObjective: "increase-compute-capacity",
  };
  const evaluation = new InfrastructureStrategicOpportunityEvaluator(ns)
    .evaluateInfrastructureOpportunities(context);
  const opportunity = evaluation.opportunities[0] ?? null;

  if (!opportunity) {
    ns.tprint(`[RUNTIME][EXECUTION][TOOL] No infrastructure opportunity: ${evaluation.skippedReason ?? evaluation.purchasedServerPlan.reason}`);
    return;
  }

  const selectedOpportunity = args.scenario === "adapter-failure"
    ? { ...opportunity, plan: { ...opportunity.plan, totalCost: opportunity.plan.totalCost + 1 } }
    : opportunity;
  const decision = createStrategicDecision({
    id: "manual-runtime-decision:purchased-servers",
    cycleId: "manual-runtime-decision-cycle",
    kind: "investment",
    opportunity: selectedOpportunity,
    status: "recommended",
  });
  const runtimeRecord = runtimeRecordFixture(decision, evaluatedAt - 1_000);
  const readinessRecord = readinessRecordFixture(
    decision,
    args.scenario === "not-ready" ? "evaluated-not-ready" : "evaluated-ready",
    args.scenario === "not-ready" ? "waiting" : "ready",
    context,
    evaluatedAt - 100
  );
  const history = new InMemoryStrategicRuntimeHistoryStore(undefined, () => evaluatedAt);
  const policy = createDefaultStrategicRuntimeApprovalPolicy({
    enabled: args.scenario !== "disabled",
    dryRunOnly: !args.livePolicy,
    liveExecutionEnabled: args.livePolicy,
    maximumAbsoluteCost: args.scenario === "cost-limit" ? Math.max(0, opportunity.cost - 1) : Number.POSITIVE_INFINITY,
    maximumSpendableBudgetRatio: args.scenario === "ratio-limit" ? 0 : 1,
    minimumRemainingReserve: args.scenario === "reserve-limit" ? args.reserve + 1 : args.reserve,
    executionCooldownMs: 60_000,
  });
  const coordinator = new StrategicRuntimeExecutionCoordinator(
    policy,
    new StrategicRuntimeApprovalPolicyEvaluator(),
    new StrategicExecutionGateway(),
    new InfrastructureStrategicExecutionAdapter(),
    (plan, options) => executePurchasedServerPlan(ns, plan, options),
    history,
    () => evaluatedAt
  );
  const record = coordinator.executeIfApproved(runtimeRecord, readinessRecord, {
    requestLiveExecution: args.execute,
    hostnamePrefix: args.prefix,
    abortOnFirstFailure: args.abortOnFirstFailure,
  });

  ns.tprint(`[RUNTIME][EXECUTION][TOOL] scenario=${args.scenario} execute=${args.execute ? "yes" : "no"} livePolicy=${args.livePolicy ? "yes" : "no"}`);
  ns.tprint(`[RUNTIME][EXECUTION][DECISION] decision=${decision.id} opportunity=${decision.opportunityId} cost=${formatMoney(decision.cost)} ramGain=${decision.impact.ramGain ?? 0}`);
  ns.tprint(`[RUNTIME][EXECUTION][PLAN] fingerprint=${opportunity.planFingerprint} actions=${opportunity.plan.steps.length} cost=${formatMoney(opportunity.plan.totalCost)} netRamGain=${formatRam(opportunity.plan.netRamGain)}`);

  for (const line of renderStrategicRuntimeExecutionRecord(record)) {
    ns.tprint(line);
  }

  for (const safeguard of record.approvalDecision.safeguards) {
    ns.tprint(`[RUNTIME][EXECUTION][SAFEGUARD] ${safeguard.id} status=${safeguard.status} actual=${safeguard.actual} limit=${safeguard.limit} | ${safeguard.explanation}`);
  }

  for (const reason of record.approvalDecision.reasons) {
    ns.tprint(`[RUNTIME][EXECUTION][REASON] ${reason}`);
  }

  ns.tprint(`[RUNTIME][EXECUTION][HISTORY] executionEntries=${history.snapshot().executionEntries.length}`);
  ns.tprint("[RUNTIME][EXECUTION][TOOL] default is dry-run; live mutation requires --execute and --live-policy.");
}

interface Args {
  readonly execute: boolean;
  readonly livePolicy: boolean;
  readonly prefix: string;
  readonly reserve: number;
  readonly budget: number | null;
  readonly abortOnFirstFailure: boolean;
  readonly scenario: string;
}

function parseArgs(ns: NS): Args {
  const args = ns.args.map((arg) => String(arg));
  return {
    execute: args.includes("--execute"),
    livePolicy: args.includes("--live-policy"),
    prefix: getStringFlag(args, "--prefix") ?? "baf-strategy",
    reserve: getNumberFlag(args, "--reserve") ?? 0,
    budget: getNumberFlag(args, "--budget"),
    abortOnFirstFailure: args.includes("--abort-on-first-failure"),
    scenario: getStringFlag(args, "--scenario") ?? "approved",
  };
}

function runtimeRecordFixture(decision: StrategicDecision, timestamp: number): StrategicRuntimeCycleRecord {
  return {
    id: "manual-runtime-cycle",
    attemptedAt: timestamp,
    completedAt: timestamp,
    durationMs: 0,
    scheduling: { status: "due", evaluatedAt: timestamp, due: true, nextEligibleAt: timestamp, waitMs: 0, retryDelayActive: false, explanation: "manual tool", errors: [] },
    input: null,
    advisoryResult: advisoryResultFixture(decision),
    status: "completed",
    warnings: [],
    errors: [],
    explanation: "Manual runtime execution diagnostic cycle.",
  };
}

function readinessRecordFixture(
  decision: StrategicDecision,
  status: StrategicRuntimeReadinessRecord["status"],
  nestedStatus: StrategicExecutionReadinessResult["status"],
  context: StrategicEvaluationContext,
  timestamp: number
): StrategicRuntimeReadinessRecord {
  const snapshot: StrategicExecutionReadinessSnapshot = {
    observedAt: timestamp,
    decisionId: decision.id,
    decisionSelectedAt: timestamp - 1,
    strategicGoal: "complete-bitnode",
    activeObjective: "increase-compute-capacity",
    availableMoney: context.availableMoney,
    financialReserve: context.financialReserve,
    tacticalPhase: context.tacticalPhase,
    conditions: [{ id: "manual-tool-check", kind: "diagnostic", status: nestedStatus === "ready" ? "satisfied" : "waiting", source: "strategic-runtime-execute-infrastructure", explanation: "Manual diagnostic readiness condition." }],
    warnings: [],
  };
  return {
    id: "manual-readiness-record",
    sourceRuntimeCycleId: "manual-runtime-cycle",
    advisoryCycleId: "manual-runtime-decision-cycle",
    decisionCycleId: "manual-runtime-decision-cycle",
    decisionId: decision.id,
    opportunityId: decision.opportunityId,
    domain: decision.domain,
    status,
    attemptedAt: timestamp,
    completedAt: timestamp,
    durationMs: 0,
    selectedDecision: decision,
    assemblyResult: {
      status: "complete",
      sourceRuntimeCycleId: "manual-runtime-cycle",
      advisoryCycleId: "manual-runtime-decision-cycle",
      decisionCycleId: "manual-runtime-decision-cycle",
      decisionId: decision.id,
      opportunityId: decision.opportunityId,
      domain: decision.domain,
      strategicGoal: "complete-bitnode",
      activeObjective: "increase-compute-capacity",
      observedAt: timestamp,
      snapshot,
      warnings: [],
      errors: [],
      explanation: "Manual readiness fixture.",
    },
    readinessResult: {
      status: nestedStatus,
      decisionId: decision.id,
      evaluatedAt: timestamp,
      decisionAgeMs: 1,
      spendableBudget: Math.max(0, context.availableMoney - context.financialReserve),
      requiredCost: decision.cost,
      satisfiedConditions: nestedStatus === "ready" ? snapshot.conditions : [],
      waitingConditions: nestedStatus === "waiting" ? snapshot.conditions : [],
      blockedConditions: [],
      unknownConditions: [],
      validationErrors: [],
      warnings: [],
      explanation: "Manual readiness fixture.",
    },
    warnings: [],
    errors: [],
    explanation: "Manual readiness fixture.",
  };
}

function advisoryResultFixture(decision: StrategicDecision): StrategicAdvisoryCycleResult<StrategicEvaluationContext> {
  return {
    status: "readiness-not-evaluated",
    goal: "complete-bitnode",
    stoppedAt: "readiness",
    objectiveResult: null,
    decisionResult: decisionCycleFixture(decision),
    readinessResult: null,
    warnings: [],
    errors: [],
    explanation: "Manual advisory fixture.",
  };
}

function decisionCycleFixture(decision: StrategicDecision): StrategicDecisionCycleResult<StrategicEvaluationContext> {
  return {
    cycleId: "manual-runtime-decision-cycle",
    status: "selected",
    context: { availableMoney: decision.cost + decision.reserveRequired, financialReserve: decision.reserveRequired, horizonSeconds: 3600, strategicGoal: "complete-bitnode", activeObjective: "increase-compute-capacity" },
    evaluatorResults: [],
    executableOpportunityCount: 1,
    selectedDecision: decision,
    comparisonResult: null,
    diagnostic: "Manual decision fixture.",
    ambiguityReasons: [],
    errors: [],
  };
}

function getStringFlag(args: string[], name: string): string | null {
  const prefix = `${name}=`;
  const value = args.find((arg) => arg.startsWith(prefix));
  return value ? value.slice(prefix.length) : null;
}

function getNumberFlag(args: string[], name: string): number | null {
  const raw = getStringFlag(args, name);
  if (raw === null) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function formatRam(ram: number): string {
  return ram >= 1024 ? `${(ram / 1024).toFixed(1)}TB` : `${ram.toFixed(1)}GB`;
}

function formatMoney(value: number): string {
  if (value >= 1e12) return `$${(value / 1e12).toFixed(3)}t`;
  if (value >= 1e9) return `$${(value / 1e9).toFixed(3)}b`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(3)}m`;
  return `$${value.toFixed(0)}`;
}
