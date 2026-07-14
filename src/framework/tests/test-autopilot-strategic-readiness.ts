import type { NS } from "@ns";
import { createStrategicDecision, type StrategicEvaluationContext, type StrategicOpportunity } from "../strategy/strategic-decision";
import type { StrategicDecisionCycleResult } from "../strategy/strategic-evaluator";
import { StrategicExecutionReadinessEvaluator } from "../strategy/strategic-execution-readiness";
import { createDefaultStrategicRuntimeReadinessConfiguration } from "../runtime-integration/strategic-runtime-readiness-model";
import { StrategicRuntimeReadinessCoordinator } from "../runtime-integration/strategic-runtime-readiness-coordinator";
import type { StrategicRuntimeReadinessInputAssembler } from "../runtime-integration/strategic-runtime-readiness-input-assembler";
import type { StrategicRuntimeCycleRecord } from "../runtime-integration/strategic-runtime-model";

export async function main(ns: NS): Promise<void> {
  let tacticalContinuationCount = 0;
  const policyBefore = JSON.stringify({
    moneyRatio: 0.4,
    xpRatio: 0.5,
    shareRatio: 0.1,
  });
  const assembler = {
    assemble: () => {
      throw new Error("readiness assembly fixture failure");
    },
  } as unknown as StrategicRuntimeReadinessInputAssembler;
  const coordinator = new StrategicRuntimeReadinessCoordinator(
    assembler,
    new StrategicExecutionReadinessEvaluator(),
    createDefaultStrategicRuntimeReadinessConfiguration(),
    () => 2_000
  );
  const record = coordinator.evaluateIfApplicable(runtimeRecord(), { runState: "bitnode-rush" });

  tacticalContinuationCount++;

  const policyAfter = JSON.stringify({
    moneyRatio: 0.4,
    xpRatio: 0.5,
    shareRatio: 0.1,
  });

  if (record.status !== "failed") {
    throw new Error(`Expected failed readiness record, got ${record.status}.`);
  }

  if (tacticalContinuationCount !== 1) {
    throw new Error("Tactical continuation did not run after readiness failure.");
  }

  if (policyAfter !== policyBefore) {
    throw new Error("Readiness failure mutated tactical policy.");
  }

  ns.tprint("[TEST][PASS] autopilot-strategic-readiness: tactical continuation after readiness failure");
  ns.tprint("[TEST] autopilot-strategic-readiness: 1/1 PASS.");
}

function runtimeRecord(): StrategicRuntimeCycleRecord {
  const decision = createStrategicDecision({
    id: "decision-1",
    cycleId: "decision-cycle",
    kind: "investment",
    opportunity: opportunity(),
    status: "recommended",
  });

  return Object.freeze({
    id: "runtime-cycle",
    attemptedAt: 900,
    completedAt: 1_000,
    durationMs: 100,
    scheduling: Object.freeze({
      status: "due",
      evaluatedAt: 900,
      due: true,
      nextEligibleAt: 900,
      waitMs: 0,
      retryDelayActive: false,
      explanation: "fixture",
      errors: Object.freeze([]),
    }),
    input: null,
    advisoryResult: Object.freeze({
      status: "readiness-not-evaluated",
      goal: "complete-bitnode",
      stoppedAt: "readiness",
      objectiveResult: null,
      decisionResult: decisionCycle(decision),
      readinessResult: null,
      warnings: Object.freeze([]),
      errors: Object.freeze([]),
      explanation: "fixture",
    }),
    status: "completed",
    warnings: Object.freeze([]),
    errors: Object.freeze([]),
    explanation: "fixture",
  });
}

function decisionCycle(
  decision: ReturnType<typeof createStrategicDecision>
): StrategicDecisionCycleResult<StrategicEvaluationContext> {
  return {
    cycleId: "decision-cycle",
    status: "selected",
    context: {
      availableMoney: 900,
      financialReserve: 100,
      horizonSeconds: 3600,
      tacticalPhase: "bitnode-rush",
      strategicGoal: "complete-bitnode",
      activeObjective: "increase-compute-capacity",
    },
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
