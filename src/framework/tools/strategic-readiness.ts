import type { NS } from "@ns";
import {
  createStrategicDecision,
  type StrategicDecision,
  type StrategicEvaluationContext,
  type StrategicOpportunity,
} from "../strategy/strategic-decision";
import type { StrategicDecisionCycleResult } from "../strategy/strategic-evaluator";
import {
  StrategicExecutionReadinessEvaluator,
  type StrategicExecutionReadinessCondition,
  type StrategicExecutionReadinessSnapshot,
} from "../strategy/strategic-execution-readiness";

const OBSERVED_AT = 10_000;
const SELECTED_AT = 9_500;

export async function main(ns: NS): Promise<void> {
  const scenario = String(ns.args[0] ?? "ready");
  const decision = createDecision();
  const cycle = createCycle(decision, scenario);
  const snapshot = createSnapshot(decision, scenario);
  const result = new StrategicExecutionReadinessEvaluator().evaluate(
    cycle,
    snapshot,
    {
      maxDecisionAgeMs: 1_000,
      evaluatedAt: snapshot.observedAt,
    }
  );

  ns.tprint(`[READINESS] scenario=${scenario}`);
  ns.tprint(`[READINESS] status=${result.status}`);
  ns.tprint(`[READINESS] decision=${result.decisionId ?? "none"}`);
  ns.tprint(
    `[READINESS] spendable=${formatMoney(result.spendableBudget)} required=${result.requiredCost === null ? "unknown" : formatMoney(result.requiredCost)} age=${result.decisionAgeMs ?? "unknown"}ms`
  );
  ns.tprint(`[READINESS] ${result.explanation}`);

  for (const condition of [
    ...result.satisfiedConditions,
    ...result.waitingConditions,
    ...result.blockedConditions,
    ...result.unknownConditions,
  ]) {
    ns.tprint(
      `[READINESS][CONDITION] ${condition.id} kind=${condition.kind} status=${condition.status} source=${condition.source} evidence=${condition.evidence ?? "none"} | ${condition.explanation}`
    );
  }

  for (const error of result.validationErrors) {
    ns.tprint(`[READINESS][ERROR] ${error.field}: ${error.message}`);
  }

  for (const warning of result.warnings) {
    ns.tprint(`[READINESS][WARNING] ${warning}`);
  }
}

function createCycle(
  decision: StrategicDecision,
  scenario: string
): StrategicDecisionCycleResult<StrategicEvaluationContext> {
  const selected = scenario !== "invalid-cycle";

  return {
    cycleId: "diagnostic-cycle",
    status: selected ? "selected" : "ambiguous",
    context: {
      availableMoney: 1_000_000,
      financialReserve: 100_000,
      horizonSeconds: 3600,
      tacticalPhase: "bitnode-rush",
      strategicGoal: "complete-bitnode",
      activeObjective: "increase-compute-capacity",
    },
    evaluatorResults: [],
    executableOpportunityCount: selected ? 1 : 0,
    selectedDecision: selected ? decision : null,
    comparisonResult: null,
    diagnostic: selected ? "Diagnostic selected decision." : "Diagnostic invalid cycle.",
    ambiguityReasons: [],
    errors: [],
  };
}

function createSnapshot(
  decision: StrategicDecision,
  scenario: string
): StrategicExecutionReadinessSnapshot {
  const stale = scenario === "stale";
  const insufficientMoney = scenario === "blocked-budget";

  return Object.freeze({
    observedAt: OBSERVED_AT,
    decisionId: scenario === "invalid-id" ? "other-decision" : decision.id,
    decisionSelectedAt: stale ? 1_000 : SELECTED_AT,
    strategicGoal: scenario === "invalid-goal" ? "build-compute-capacity" : "complete-bitnode",
    activeObjective: scenario === "invalid-objective" ? "increase-money-income" : "increase-compute-capacity",
    availableMoney: insufficientMoney ? 400_000 : 1_000_000,
    financialReserve: 100_000,
    tacticalPhase: "bitnode-rush",
    conditions: createConditions(scenario),
    warnings: scenario === "ready" ? [] : [`diagnostic scenario ${scenario}`],
  });
}

function createConditions(scenario: string): readonly StrategicExecutionReadinessCondition[] {
  if (scenario === "waiting") {
    return [condition("cooldown", "cooldown", "waiting", "Manual cooldown is still active.")];
  }

  if (scenario === "blocked-condition") {
    return [condition("domain-blocker", "domain", "blocked", "Domain-specific blocker is present.")];
  }

  if (scenario === "unknown") {
    return [condition("missing-fact", "observation", "unknown", "A required fact is not available.")];
  }

  return [condition("manual-review", "review", "satisfied", "Manual review condition is satisfied.")];
}

function condition(
  id: string,
  kind: string,
  status: StrategicExecutionReadinessCondition["status"],
  explanation: string
): StrategicExecutionReadinessCondition {
  return Object.freeze({
    id,
    kind,
    status,
    source: "diagnostic-tool",
    evidence: status,
    explanation,
  });
}

function createDecision(): StrategicDecision {
  return createStrategicDecision({
    id: "diagnostic-decision",
    cycleId: "diagnostic-cycle",
    kind: "investment",
    opportunity: createOpportunity(),
    status: "recommended",
  });
}

function createOpportunity(): StrategicOpportunity {
  return {
    id: "diagnostic-opportunity",
    domain: "infrastructure",
    title: "Diagnostic infrastructure opportunity",
    cost: 500_000,
    expectedValue: 1024,
    horizonSeconds: 3600,
    impact: { ramGain: 1024 },
    reason: "Diagnostic scenario opportunity.",
    strategicClass: "investment",
    objectives: ["increase-compute-capacity"],
  };
}

function formatMoney(value: number): string {
  if (value >= 1e12) {
    return `$${(value / 1e12).toFixed(3)}t`;
  }

  if (value >= 1e9) {
    return `$${(value / 1e9).toFixed(3)}b`;
  }

  if (value >= 1e6) {
    return `$${(value / 1e6).toFixed(3)}m`;
  }

  return `$${value.toFixed(0)}`;
}
