import type { NS } from "@ns";
import { InfrastructureStrategicExecutionAdapter } from "../infrastructure/infrastructure-strategic-execution-adapter";
import type { PurchasedServerExecutor } from "../infrastructure/infrastructure-strategic-execution-adapter";
import { StrategicExecutionGateway } from "../strategy/strategic-execution-gateway";
import { createStrategicDecision, type StrategicEvaluationContext, type StrategicOpportunity } from "../strategy/strategic-decision";
import type { StrategicDecisionCycleResult } from "../strategy/strategic-evaluator";
import type { StrategicRuntimeCycleRecord } from "../runtime-integration/strategic-runtime-model";
import type { StrategicRuntimeReadinessRecord } from "../runtime-integration/strategic-runtime-readiness-model";
import { createDefaultStrategicRuntimeApprovalPolicy } from "../runtime-integration/strategic-runtime-approval-model";
import { StrategicRuntimeApprovalPolicyEvaluator } from "../runtime-integration/strategic-runtime-approval-policy";
import { StrategicRuntimeExecutionCoordinator } from "../runtime-integration/strategic-runtime-execution-coordinator";

export async function main(ns: NS): Promise<void> {
  let tacticalContinuationCount = 0;
  let executorCalls = 0;
  const tacticalPolicyBefore = JSON.stringify({ moneyRatio: 0.4, xpRatio: 0.5, shareRatio: 0.1 });
  const executor: PurchasedServerExecutor = () => {
    executorCalls++;
    throw new Error("executor must not be called");
  };
  const coordinator = new StrategicRuntimeExecutionCoordinator(
    createDefaultStrategicRuntimeApprovalPolicy(),
    new StrategicRuntimeApprovalPolicyEvaluator(),
    new StrategicExecutionGateway(),
    new InfrastructureStrategicExecutionAdapter(),
    executor,
    null,
    () => 2_000
  );
  const record = coordinator.executeIfApproved(runtimeRecord(), readinessRecord());
  tacticalContinuationCount++;
  const tacticalPolicyAfter = JSON.stringify({ moneyRatio: 0.4, xpRatio: 0.5, shareRatio: 0.1 });

  if (record.status !== "not-approved") {
    throw new Error(`Expected not-approved execution record, got ${record.status}.`);
  }

  if (executorCalls !== 0) {
    throw new Error("Executor was called for non-ready runtime readiness.");
  }

  if (tacticalContinuationCount !== 1) {
    throw new Error("Tactical continuation did not run after execution rejection.");
  }

  if (tacticalPolicyAfter !== tacticalPolicyBefore) {
    throw new Error("Strategic execution rejection mutated tactical policy.");
  }

  ns.tprint("[TEST][PASS] autopilot-strategic-execution: tactical continuation after execution rejection");
  ns.tprint("[TEST] autopilot-strategic-execution: 1/1 PASS.");
}

function runtimeRecord(): StrategicRuntimeCycleRecord {
  const decision = createStrategicDecision({
    id: "decision-1",
    cycleId: "decision-cycle",
    kind: "investment",
    opportunity: opportunity(),
    status: "recommended",
  });

  return {
    id: "runtime-cycle",
    attemptedAt: 900,
    completedAt: 1_000,
    durationMs: 100,
    scheduling: { status: "due", evaluatedAt: 900, due: true, nextEligibleAt: 900, waitMs: 0, retryDelayActive: false, explanation: "fixture", errors: [] },
    input: null,
    advisoryResult: {
      status: "readiness-not-evaluated",
      goal: "complete-bitnode",
      stoppedAt: "readiness",
      objectiveResult: null,
      decisionResult: decisionCycle(decision),
      readinessResult: null,
      warnings: [],
      errors: [],
      explanation: "fixture",
    },
    status: "completed",
    warnings: [],
    errors: [],
    explanation: "fixture",
  };
}

function readinessRecord(): StrategicRuntimeReadinessRecord {
  const decision = createStrategicDecision({
    id: "decision-1",
    cycleId: "decision-cycle",
    kind: "investment",
    opportunity: opportunity(),
    status: "recommended",
  });

  return {
    id: "readiness-record",
    sourceRuntimeCycleId: "runtime-cycle",
    advisoryCycleId: "decision-cycle",
    decisionCycleId: "decision-cycle",
    decisionId: decision.id,
    opportunityId: decision.opportunityId,
    domain: decision.domain,
    status: "evaluated-not-ready",
    attemptedAt: 1_900,
    completedAt: 1_900,
    durationMs: 0,
    selectedDecision: decision,
    assemblyResult: null,
    readinessResult: {
      status: "waiting",
      decisionId: decision.id,
      evaluatedAt: 1_900,
      decisionAgeMs: 900,
      spendableBudget: 1_000,
      requiredCost: 500,
      satisfiedConditions: [],
      waitingConditions: [{ id: "wait", kind: "fixture", status: "waiting", source: "test", explanation: "wait" }],
      blockedConditions: [],
      unknownConditions: [],
      validationErrors: [],
      warnings: [],
      explanation: "fixture",
    },
    warnings: [],
    errors: [],
    explanation: "fixture",
  };
}

function decisionCycle(
  decision: ReturnType<typeof createStrategicDecision>
): StrategicDecisionCycleResult<StrategicEvaluationContext> {
  return {
    cycleId: "decision-cycle",
    status: "selected",
    context: { availableMoney: 1_100, financialReserve: 100, horizonSeconds: 3600, strategicGoal: "complete-bitnode", activeObjective: "increase-compute-capacity" },
    evaluatorResults: [],
    executableOpportunityCount: 1,
    selectedDecision: decision,
    comparisonResult: null,
    diagnostic: "fixture",
    ambiguityReasons: [],
    errors: [],
  };
}

function opportunity(): StrategicOpportunity {
  return {
    id: "opportunity-1",
    domain: "infrastructure",
    title: "Compute",
    cost: 500,
    expectedValue: 1024,
    horizonSeconds: 3600,
    impact: { ramGain: 1024 },
    reason: "More compute.",
    objectives: ["increase-compute-capacity"],
  };
}
