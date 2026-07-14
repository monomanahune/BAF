import type { NS } from "@ns";
import { createStrategicDecision, type StrategicDecision, type StrategicEvaluationContext, type StrategicOpportunity } from "../strategy/strategic-decision";
import type { StrategicDecisionCycleResult } from "../strategy/strategic-evaluator";
import { StrategicExecutionReadinessEvaluator, type StrategicExecutionReadinessCondition, type StrategicExecutionReadinessSnapshot } from "../strategy/strategic-execution-readiness";
import { InMemoryStrategicRuntimeHistoryStore } from "../runtime-integration/strategic-runtime-history-store";
import { createDefaultStrategicRuntimeReadinessConfiguration, type StrategicRuntimeReadinessAssemblyResult } from "../runtime-integration/strategic-runtime-readiness-model";
import { StrategicRuntimeReadinessCoordinator } from "../runtime-integration/strategic-runtime-readiness-coordinator";
import type { StrategicRuntimeReadinessInputAssembler } from "../runtime-integration/strategic-runtime-readiness-input-assembler";
import type { StrategicRuntimeCycleRecord } from "../runtime-integration/strategic-runtime-model";

const OBSERVED_AT = 2_000;

export async function main(ns: NS): Promise<void> {
  const scenario = String(ns.args[0] ?? "ready");
  const decision = decisionFixture();
  const sourceRecord = runtimeRecord(decision, scenario);
  const coordinator = new StrategicRuntimeReadinessCoordinator(
    scenarioAssembler(scenario),
    new StrategicExecutionReadinessEvaluator(),
    createDefaultStrategicRuntimeReadinessConfiguration({
      maximumDecisionAgeMs: scenario === "decision-stale" ? 100 : 10_000,
      maximumSourceObservationAgeMs: scenario === "snapshot-stale" ? 100 : 10_000,
    }),
    () => OBSERVED_AT
  );
  const readinessRecord = coordinator.evaluateIfApplicable(sourceRecord, {
    runState: scenario === "run-state-unknown" ? null : "bitnode-rush",
  });
  const history = new InMemoryStrategicRuntimeHistoryStore(undefined, () => OBSERVED_AT);
  history.append(sourceRecord);
  history.appendReadiness(readinessRecord);

  ns.tprint(`[RUNTIME][READINESS][TOOL] scenario=${scenario}`);
  ns.tprint(`[RUNTIME][READINESS][SOURCE] runtime=${readinessRecord.sourceRuntimeCycleId} advisory=${readinessRecord.advisoryCycleId ?? "none"} decisionCycle=${readinessRecord.decisionCycleId ?? "none"}`);
  ns.tprint(`[RUNTIME][READINESS][DECISION] decision=${readinessRecord.decisionId ?? "none"} opportunity=${readinessRecord.opportunityId ?? "none"} domain=${readinessRecord.domain ?? "none"}`);
  ns.tprint(`[RUNTIME][READINESS][ASSEMBLY] status=${readinessRecord.assemblyResult?.status ?? "none"} explanation=${readinessRecord.assemblyResult?.explanation ?? "none"}`);

  const snapshot = readinessRecord.assemblyResult?.snapshot ?? null;
  ns.tprint(`[RUNTIME][READINESS][SNAPSHOT] observedAt=${snapshot?.observedAt ?? "none"} goal=${snapshot?.strategicGoal ?? "none"} objective=${snapshot?.activeObjective ?? "none"} runState=${snapshot?.tacticalPhase ?? "none"}`);
  ns.tprint(`[RUNTIME][READINESS][MONEY] available=${snapshot?.availableMoney ?? "none"} reserve=${snapshot?.financialReserve ?? "none"} spendable=${readinessRecord.readinessResult?.spendableBudget ?? "none"} required=${readinessRecord.readinessResult?.requiredCost ?? "none"}`);

  for (const condition of snapshot?.conditions ?? []) {
    ns.tprint(`[RUNTIME][READINESS][CONDITION] ${condition.id} kind=${condition.kind} status=${condition.status} source=${condition.source} evidence=${condition.evidence ?? "none"} | ${condition.explanation}`);
  }

  ns.tprint(`[RUNTIME][READINESS][RESULT] runtime=${readinessRecord.status} nested=${readinessRecord.readinessResult?.status ?? "none"} age=${readinessRecord.readinessResult?.decisionAgeMs ?? "none"}`);
  ns.tprint(`[RUNTIME][READINESS][HISTORY] readinessEntries=${history.snapshot().readinessEntries.length} retained=${history.snapshot().retainedCount}`);

  for (const error of readinessRecord.errors) {
    ns.tprint(`[RUNTIME][READINESS][ERROR] ${error.code}${error.subject ? ` subject=${error.subject}` : ""} | ${error.message}`);
  }

  ns.tprint("[RUNTIME][READINESS][TOOL] advisory-only; no approval, gateway or executor is invoked.");
}

function scenarioAssembler(scenario: string): StrategicRuntimeReadinessInputAssembler {
  if (scenario === "assembly-failure") {
    return { assemble: () => { throw new Error("synthetic assembly failure"); } } as unknown as StrategicRuntimeReadinessInputAssembler;
  }

  return {
    assemble: () => assemblyForScenario(scenario),
  } as unknown as StrategicRuntimeReadinessInputAssembler;
}

function assemblyForScenario(scenario: string): StrategicRuntimeReadinessAssemblyResult {
  if (scenario === "partial" || scenario === "unavailable" || scenario === "invalid" || scenario === "failed" || scenario === "snapshot-stale") {
    return Object.freeze({
      status: scenario === "snapshot-stale" ? "stale" : scenario,
      sourceRuntimeCycleId: "runtime-cycle",
      advisoryCycleId: "decision-cycle",
      decisionCycleId: "decision-cycle",
      decisionId: "decision-1",
      opportunityId: "opportunity-1",
      domain: "infrastructure",
      strategicGoal: "complete-bitnode",
      activeObjective: "increase-compute-capacity",
      observedAt: OBSERVED_AT,
      snapshot: null,
      warnings: Object.freeze([]),
      errors: Object.freeze([{ code: `synthetic-${scenario}`, message: `Synthetic ${scenario}.` }]),
      explanation: `Synthetic ${scenario} assembly.`,
    });
  }

  return Object.freeze({
    status: "complete",
    sourceRuntimeCycleId: "runtime-cycle",
    advisoryCycleId: "decision-cycle",
    decisionCycleId: "decision-cycle",
    decisionId: "decision-1",
    opportunityId: "opportunity-1",
    domain: "infrastructure",
    strategicGoal: "complete-bitnode",
    activeObjective: "increase-compute-capacity",
    observedAt: OBSERVED_AT,
    snapshot: snapshotForScenario(scenario),
    warnings: Object.freeze([]),
    errors: Object.freeze([]),
    explanation: "Synthetic complete readiness snapshot.",
  });
}

function snapshotForScenario(scenario: string): StrategicExecutionReadinessSnapshot {
  return Object.freeze({
    observedAt: OBSERVED_AT,
    decisionId: scenario === "decision-mismatch" ? "other-decision" : "decision-1",
    decisionSelectedAt: scenario === "decision-stale" ? 1_000 : 1_500,
    strategicGoal: scenario === "goal-mismatch" ? "build-compute-capacity" : "complete-bitnode",
    activeObjective: scenario === "objective-mismatch" ? "increase-money-income" : "increase-compute-capacity",
    availableMoney: scenario === "insufficient-money" ? 400 : 1_000,
    financialReserve: scenario === "reserve-too-high" ? 900 : 100,
    tacticalPhase: "bitnode-rush",
    conditions: Object.freeze([conditionForScenario(scenario)]),
    warnings: Object.freeze([]),
  });
}

function conditionForScenario(scenario: string): StrategicExecutionReadinessCondition {
  if (scenario === "waiting") return condition("cooldown", "waiting");
  if (scenario === "blocked") return condition("blocked-fact", "blocked");
  if (scenario === "unknown") return condition("unknown-fact", "unknown");
  return condition("explicit-check", "satisfied");
}

function condition(
  id: string,
  status: StrategicExecutionReadinessCondition["status"]
): StrategicExecutionReadinessCondition {
  return Object.freeze({
    id,
    kind: "diagnostic",
    status,
    source: "strategic-runtime-readiness-tool",
    evidence: status,
    explanation: `${id} is ${status}.`,
  });
}

function runtimeRecord(
  decision: StrategicDecision,
  scenario: string
): StrategicRuntimeCycleRecord {
  const selected = scenario !== "no-selected-decision";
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
    advisoryResult: selected ? Object.freeze({
      status: "readiness-not-evaluated",
      goal: "complete-bitnode",
      stoppedAt: "readiness",
      objectiveResult: null,
      decisionResult: decisionCycle(decision),
      readinessResult: null,
      warnings: Object.freeze([]),
      errors: Object.freeze([]),
      explanation: "fixture",
    }) : null,
    status: selected ? "completed" : "completed-without-decision",
    warnings: Object.freeze([]),
    errors: Object.freeze([]),
    explanation: "fixture",
  });
}

function decisionCycle(decision: StrategicDecision): StrategicDecisionCycleResult<StrategicEvaluationContext> {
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

function decisionFixture(): StrategicDecision {
  return createStrategicDecision({
    id: "decision-1",
    cycleId: "decision-cycle",
    kind: "investment",
    opportunity: opportunityFixture(),
    status: "recommended",
  });
}

function opportunityFixture(): StrategicOpportunity {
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
