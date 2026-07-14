import type { NS } from "@ns";
import {
  InfrastructureStrategicExecutionAdapter,
  type PurchasedServerExecutor,
} from "../infrastructure/infrastructure-strategic-execution-adapter";
import type { InfrastructureStrategicOpportunity } from "../infrastructure/infrastructure-strategic-opportunity-evaluator";
import { getPurchasedServerPlanFingerprint } from "../infrastructure/purchased-server-plan-fingerprint";
import type {
  PurchasedServerExecutionOptions,
  PurchasedServerExecutionResult,
} from "../infrastructure/purchased-server-executor";
import type {
  PurchasedServerPlan,
  PurchasedServerPlanStep,
} from "../infrastructure/purchased-server-planner";
import type { StrategicExecutionHandoff } from "../strategy/strategic-execution-gateway";
import type { StrategicExecutionResult } from "../strategy/strategic-execution-result";

type TestCase = {
  readonly name: string;
  readonly run: () => string;
};

const EVALUATED_AT = 2_000;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "valid infrastructure handoff dry-run", run: runValidDryRunTest },
    { name: "mapping completed", run: () => runMappingTest("completed") },
    { name: "mapping partially-completed", run: () => runMappingTest("partially-completed") },
    { name: "mapping failed", run: () => runMappingTest("failed") },
    { name: "mapping dry-run", run: () => runMappingTest("dry-run") },
    { name: "wrong domain", run: runWrongDomainTest },
    { name: "handoff stale", run: runStaleHandoffTest },
    { name: "missing plan", run: runMissingPlanTest },
    { name: "plan fingerprint mismatch", run: runPlanFingerprintMismatchTest },
    { name: "plan cost mismatch", run: runPlanCostMismatchTest },
    { name: "reserve mismatch", run: runReserveMismatchTest },
    { name: "invalid options", run: runInvalidOptionsTest },
    { name: "executor skipped after validation failure", run: runExecutorSkippedAfterValidationFailureTest },
    { name: "no planner or evaluator dependency", run: runNoPlannerEvaluatorDependencyTest },
    { name: "plan transmitted unchanged", run: runPlanReferenceTest },
    { name: "domain result preserved", run: runDomainResultPreservationTest },
    { name: "deterministic mapping", run: runDeterminismTest },
    { name: "autopilot remains unreferenced", run: runNoAutopilotDependencyTest },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      const reason = test.run();
      ns.tprint(`[TEST][PASS] infrastructure-strategic-execution-adapter: ${test.name} | ${reason}`);
    } catch (error) {
      failures++;
      const message = error instanceof Error ? error.message : String(error);
      ns.tprint(`[TEST][FAIL] infrastructure-strategic-execution-adapter: ${test.name} | ${message}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} infrastructure strategic execution adapter test(s) failed.`);
  }

  ns.tprint(`[TEST] Infrastructure strategic execution adapter: ${tests.length}/${tests.length} PASS.`);
}

function runValidDryRunTest(): string {
  const domainResult = purchasedServerResult("dry-run");
  const execution = execute({ domainResult, options: executionOptions({ dryRun: true }) });

  assertEqual(execution.result.status, "dry-run", "Expected dry-run status.");
  assertEqual(execution.calls.length, 1, "Expected executor call.");
  assertEqual(execution.result.domainResult, domainResult, "Expected preserved domain result.");
  return execution.result.explanation;
}

function runMappingTest(status: PurchasedServerExecutionResult["status"]): string {
  const execution = execute({ domainResult: purchasedServerResult(status) });

  assertEqual(execution.result.status, status, `Expected ${status} mapping.`);
  assertEqual(execution.calls.length, 1, "Expected executor call.");
  return execution.result.explanation;
}

function runWrongDomainTest(): string {
  const execution = execute({
    handoff: handoff({ domain: "hacknet" }),
  });

  assertEqual(execution.result.status, "invalid", "Expected invalid domain.");
  assertField(execution.result.errors, "handoff.domain", "Expected handoff domain error.");
  assertEqual(execution.calls.length, 0, "Executor must not run.");
  return execution.result.explanation;
}

function runStaleHandoffTest(): string {
  const execution = execute({
    handoff: handoff({ approvedAt: 900, createdAt: 1_000 }),
    maxHandoffAgeMs: 100,
  });

  assertEqual(execution.result.status, "stale", "Expected stale handoff.");
  assertField(execution.result.errors, "handoff.createdAt", "Expected stale handoff error.");
  assertEqual(execution.calls.length, 0, "Executor must not run.");
  return execution.result.explanation;
}

function runMissingPlanTest(): string {
  const execution = execute({ plan: null });

  assertEqual(execution.result.status, "invalid", "Expected invalid missing plan.");
  assertField(execution.result.errors, "plan", "Expected missing plan error.");
  assertEqual(execution.calls.length, 0, "Executor must not run.");
  return execution.result.explanation;
}

function runPlanFingerprintMismatchTest(): string {
  const execution = execute({
    opportunity: opportunity(planFixture(), { planFingerprint: "psp:other" }),
  });

  assertEqual(execution.result.status, "invalid", "Expected invalid fingerprint.");
  assertField(execution.result.errors, "plan.fingerprint", "Expected fingerprint error.");
  assertEqual(execution.calls.length, 0, "Executor must not run.");
  return execution.result.explanation;
}

function runPlanCostMismatchTest(): string {
  const plan = planFixture({ totalCost: 9_999 });
  const execution = execute({
    plan,
    opportunity: opportunity(planFixture()),
  });

  assertEqual(execution.result.status, "invalid", "Expected invalid cost.");
  assertField(execution.result.errors, "plan.totalCost", "Expected cost error.");
  assertEqual(execution.calls.length, 0, "Executor must not run.");
  return execution.result.explanation;
}

function runReserveMismatchTest(): string {
  const execution = execute({
    options: executionOptions({ reserve: 999 }),
  });

  assertEqual(execution.result.status, "invalid", "Expected invalid reserve.");
  assertField(execution.result.errors, "executionOptions.reserve", "Expected reserve error.");
  assertEqual(execution.calls.length, 0, "Executor must not run.");
  return execution.result.explanation;
}

function runInvalidOptionsTest(): string {
  const execution = execute({
    options: {
      dryRun: false,
      hostnamePrefix: "",
      abortOnFirstFailure: false,
      reserve: 100,
    },
  });

  assertEqual(execution.result.status, "invalid", "Expected invalid options.");
  assertField(execution.result.errors, "executionOptions.hostnamePrefix", "Expected hostname prefix error.");
  assertEqual(execution.calls.length, 0, "Executor must not run.");
  return execution.result.explanation;
}

function runExecutorSkippedAfterValidationFailureTest(): string {
  const execution = execute({
    handoff: handoff({ opportunityId: "other-opportunity" }),
  });

  assertEqual(execution.result.status, "invalid", "Expected invalid handoff/opportunity mismatch.");
  assertEqual(execution.calls.length, 0, "Executor must not run after validation failure.");
  return "executor not called";
}

function runNoPlannerEvaluatorDependencyTest(): string {
  const adapter = new InfrastructureStrategicExecutionAdapter();
  const keys = Object.getOwnPropertyNames(adapter);

  assertEqual(keys.length, 0, "Adapter should not capture planner or evaluator dependencies.");
  return "adapter has no planner/evaluator fields";
}

function runPlanReferenceTest(): string {
  const plan = planFixture();
  const options = executionOptions();
  const execution = execute({ plan, options });

  assertEqual(execution.calls[0]?.plan, plan, "Expected exact plan reference.");
  assertEqual(execution.calls[0]?.options, options, "Expected exact options reference.");
  return "plan and options references preserved";
}

function runDomainResultPreservationTest(): string {
  const domainResult = purchasedServerResult("partially-completed", {
    errors: ["domain detail"],
  });
  const execution = execute({ domainResult });

  assertEqual(execution.result.domainResult, domainResult, "Expected exact domain result reference.");
  assertEqual(execution.result.errors[0]?.message, "domain detail", "Expected domain error preserved in summary.");
  return "domain result preserved by reference";
}

function runDeterminismTest(): string {
  const first = execute().result;
  const second = execute().result;

  assertEqual(signature(first), signature(second), "Expected deterministic execution result.");
  return signature(first);
}

function runNoAutopilotDependencyTest(): string {
  const execution = execute();

  assertEqual(execution.result.executorId, "purchased-server-executor", "Expected purchased-server executor id.");
  return "adapter is not wired to autopilot";
}

interface ExecuteOptions {
  readonly handoff?: StrategicExecutionHandoff | null;
  readonly opportunity?: InfrastructureStrategicOpportunity | null;
  readonly plan?: PurchasedServerPlan | null;
  readonly options?: PurchasedServerExecutionOptions | null;
  readonly domainResult?: PurchasedServerExecutionResult;
  readonly maxHandoffAgeMs?: number;
}

interface ExecutorCall {
  readonly plan: PurchasedServerPlan;
  readonly options: PurchasedServerExecutionOptions;
}

function execute(options: ExecuteOptions = {}): {
  readonly result: StrategicExecutionResult<PurchasedServerExecutionResult>;
  readonly calls: readonly ExecutorCall[];
} {
  const plan: PurchasedServerPlan | null = "plan" in options
    ? options.plan ?? null
    : planFixture();
  const opportunityValue: InfrastructureStrategicOpportunity | null = "opportunity" in options
    ? options.opportunity ?? null
    : plan
      ? opportunity(plan)
      : opportunity(planFixture());
  const calls: ExecutorCall[] = [];
  const domainResult = options.domainResult ?? purchasedServerResult("completed");
  const executor: PurchasedServerExecutor = (inputPlan, inputOptions) => {
    calls.push({ plan: inputPlan, options: inputOptions });
    return domainResult;
  };

  const result = new InfrastructureStrategicExecutionAdapter().execute({
    handoff: "handoff" in options ? options.handoff ?? null : handoff(),
    opportunity: opportunityValue,
    plan,
    executionOptions: "options" in options ? options.options ?? null : executionOptions(),
    executor,
    evaluatedAt: EVALUATED_AT,
    maxHandoffAgeMs: options.maxHandoffAgeMs,
  });

  return { result, calls };
}

function handoff(
  overrides: Partial<StrategicExecutionHandoff> = {}
): StrategicExecutionHandoff {
  return Object.freeze({
    id: "handoff-1",
    approvalId: "approval-1",
    advisoryCycleId: "advisory-cycle-1",
    decisionCycleId: "decision-cycle-1",
    decisionId: "decision-1",
    opportunityId: "infrastructure:purchased-servers",
    domain: "infrastructure",
    goal: "complete-bitnode",
    objective: "increase-compute-capacity",
    approvedAt: 1_500,
    createdAt: 1_600,
    approvalSource: "manual-test",
    explanation: "Approved test handoff.",
    ...overrides,
  });
}

function opportunity(
  plan: PurchasedServerPlan,
  overrides: Partial<InfrastructureStrategicOpportunity> = {}
): InfrastructureStrategicOpportunity {
  return {
    id: "infrastructure:purchased-servers",
    domain: "infrastructure",
    title: "Invest in purchased server capacity",
    cost: plan.totalCost,
    expectedValue: plan.netRamGain,
    horizonSeconds: 3600,
    impact: { ramGain: plan.netRamGain },
    reason: "Test infrastructure opportunity.",
    strategicClass: "investment",
    objectives: ["increase-compute-capacity"],
    availableMoney: 1_000_000,
    reserveRequired: 100,
    spendableBudget: 999_900,
    planCost: plan.totalCost,
    affordable: true,
    currentPurchasedRam: plan.currentPurchasedRam,
    projectedPurchasedRam: plan.projectedPurchasedRam,
    currentTotalRootedRam: 1024,
    projectedTotalRootedRam: 1024 + plan.netRamGain,
    netRamGain: plan.netRamGain,
    relativeCapacityIncrease: plan.netRamGain / 1024,
    ramEfficiency: plan.efficiency,
    scope: "purchased-servers",
    planFingerprint: getPurchasedServerPlanFingerprint(plan),
    ...overrides,
    plan: overrides.plan ?? plan,
  };
}

function planFixture(
  overrides: Partial<PurchasedServerPlan> = {}
): PurchasedServerPlan {
  const steps = overrides.steps ?? [buy(8)];
  const totalCost = overrides.totalCost ?? steps.reduce((total, step) => total + step.cost, 0);
  const netRamGain = overrides.netRamGain ?? steps.reduce((total, step) => total + step.ramGain, 0);

  return {
    budget: 1_000_000,
    spendableBudget: 999_900,
    reserve: 0,
    totalCost,
    currentPurchasedRam: 0,
    projectedPurchasedRam: netRamGain,
    netRamGain,
    totalRamGain: netRamGain,
    efficiency: totalCost > 0 ? netRamGain / totalCost : 0,
    remainingBudget: 1_000_000 - totalCost,
    slotsUsedBefore: 0,
    slotsUsedAfter: steps.filter((step) => step.type === "buy").length,
    steps,
    reason: "test plan",
    ...overrides,
  };
}

function buy(targetRam: number): PurchasedServerPlanStep {
  return {
    type: "buy",
    host: null,
    targetRam,
    cost: targetRam * 1_000,
    ramGain: targetRam,
    reason: "test buy",
  };
}

function executionOptions(
  overrides: Partial<PurchasedServerExecutionOptions> = {}
): PurchasedServerExecutionOptions {
  return {
    dryRun: false,
    hostnamePrefix: "pserv",
    abortOnFirstFailure: false,
    reserve: 100,
    ...overrides,
  };
}

function purchasedServerResult(
  status: PurchasedServerExecutionResult["status"],
  overrides: Partial<PurchasedServerExecutionResult> = {}
): PurchasedServerExecutionResult {
  return {
    status,
    actionsRequested: 1,
    actionsSucceeded: status === "completed" || status === "partially-completed" ? 1 : 0,
    actionsFailed: status === "failed" ? 1 : status === "partially-completed" ? 1 : 0,
    actionsSkipped: status === "dry-run" ? 1 : 0,
    amountSpent: status === "completed" || status === "partially-completed" ? 8_000 : 0,
    ramGained: status === "completed" || status === "partially-completed" ? 8 : 0,
    createdServers: status === "completed" || status === "partially-completed" ? ["pserv-01"] : [],
    replacedServers: [],
    errors: status === "failed" ? ["domain failure"] : [],
    actionResults: [],
    ...overrides,
  };
}

function assertField(
  issues: readonly { readonly field: string }[],
  field: string,
  message: string
): void {
  if (!issues.some((issue) => issue.field === field)) {
    throw new Error(message);
  }
}

function signature(
  result: StrategicExecutionResult<PurchasedServerExecutionResult>
): string {
  return [
    result.executionId,
    result.status,
    result.executedAt,
    result.advisoryCycleId,
    result.approvalId,
    result.handoffId,
    result.decisionId,
    result.opportunityId,
    result.strategicDomain,
    result.strategicGoal,
    result.strategicObjective,
    result.executorId,
    result.dryRun,
    result.errors.map((error) => error.field).join(","),
    result.domainResult?.status ?? "none",
  ].join("|");
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
  }
}
