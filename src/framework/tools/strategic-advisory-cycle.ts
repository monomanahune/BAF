import type { NS } from "@ns";
import {
  createStrategicDecision,
  type StrategicDecision,
  type StrategicEvaluationContext,
  type StrategicGoal,
  type StrategicOpportunity,
} from "../strategy/strategic-decision";
import type {
  StrategicDecisionCycleResult,
  StrategicDecisionEngine,
  StrategicEvaluationResult,
  StrategicOpportunityEvaluator,
} from "../strategy/strategic-evaluator";
import {
  StrategicAdvisoryCycle,
  type StrategicExecutionReadinessEvaluatorRunner,
  type StrategicObjectiveCycleRunner,
} from "../strategy/strategic-advisory-cycle";
import type {
  StrategicExecutionReadinessCondition,
  StrategicExecutionReadinessResult,
  StrategicExecutionReadinessSnapshot,
} from "../strategy/strategic-execution-readiness";
import type {
  StrategicObjectiveCandidate,
  StrategicObjectiveResolution,
} from "../strategy/strategic-objective";
import type {
  StrategicObjectiveCycleResult,
} from "../strategy/strategic-objective-cycle";

interface DiagnosticSnapshot {
  readonly scenario: string;
}

type DiagnosticScenario =
  | "ready"
  | "objective-none"
  | "objective-ambiguous"
  | "decision-none"
  | "decision-ambiguous"
  | "evaluation-failed"
  | "no-readiness"
  | "waiting"
  | "blocked"
  | "stale"
  | "invalid"
  | "objective-failed"
  | "decision-failed"
  | "readiness-failed";

const GOAL: StrategicGoal = "complete-bitnode";

export async function main(ns: NS): Promise<void> {
  const scenario = normalizeScenario(String(ns.args[0] ?? "ready"));
  const result = new StrategicAdvisoryCycle<DiagnosticSnapshot>().run({
    goal: GOAL,
    objectiveSnapshot: Object.freeze({ scenario }),
    objectiveBaseContext: context(),
    objectiveCycle: objectiveCycle(scenario),
    decisionEngine: decisionEngine(scenario),
    opportunityEvaluators: [diagnosticEvaluator()],
    readinessEvaluator: readinessEvaluator(scenario),
    readinessSnapshot: scenario === "no-readiness" ? undefined : readinessSnapshot(),
    readinessOptions: { evaluatedAt: 1500, maxDecisionAgeMs: 1000 },
  });

  ns.tprint(`[ADVISORY] scenario=${scenario}`);
  ns.tprint(`[ADVISORY] goal=${result.goal} status=${result.status} stoppedAt=${result.stoppedAt}`);
  ns.tprint(`[ADVISORY] ${result.explanation}`);

  const objective = result.objectiveResult;
  ns.tprint(`[OBJECTIVE] status=${objective?.status ?? "none"} source=${objective?.sourceId ?? "none"}`);
  ns.tprint(`[OBJECTIVE] selected=${objective?.resolution?.selectedObjective ?? "none"}`);
  ns.tprint(`[OBJECTIVE] diagnostic=${objective?.explanation ?? "none"}`);

  for (const candidate of objective?.candidates ?? []) {
    ns.tprint(
      `[OBJECTIVE][CANDIDATE] ${candidate.id} objective=${candidate.objective} status=${candidate.status} necessity=${candidate.necessity}`
    );
    ns.tprint(`  prerequisites=${candidate.prerequisiteIds.join(",") || "none"} blockers=${candidate.blockingConditions.join("; ") || "none"}`);
    ns.tprint(`  evidence=${candidate.evidence.join("; ") || "none"}`);
    ns.tprint(`  ${candidate.explanation}`);
  }

  const decision = result.decisionResult;
  ns.tprint(`[DECISION] status=${decision?.status ?? "none"} selected=${decision?.selectedDecision?.id ?? "none"}`);
  ns.tprint(`[DECISION] diagnostic=${decision?.diagnostic ?? "none"}`);

  for (const evaluation of decision?.evaluatorResults ?? []) {
    ns.tprint(
      `[DECISION][EVALUATOR] ${evaluation.evaluatorId} domain=${evaluation.domain} status=${evaluation.status} executable=${evaluation.executableOpportunities.length} theoretical=${evaluation.theoreticalOpportunities.length}`
    );
    ns.tprint(`  ${evaluation.diagnostic}`);
  }

  if (decision?.comparisonResult) {
    ns.tprint(
      `[COMPARISON] status=${decision.comparisonResult.status} selected=${decision.comparisonResult.selectedOpportunity?.id ?? "none"}`
    );
    ns.tprint(`[COMPARISON] ${decision.comparisonResult.diagnostic}`);
  } else {
    ns.tprint("[COMPARISON] none");
  }

  const readiness = result.readinessResult;
  ns.tprint(`[READINESS] status=${readiness?.status ?? "none"} decision=${readiness?.decisionId ?? "none"}`);
  ns.tprint(`[READINESS] ${readiness?.explanation ?? "not evaluated"}`);

  for (const warning of result.warnings) {
    ns.tprint(`[ADVISORY][WARNING] ${warning}`);
  }

  for (const error of result.errors) {
    ns.tprint(`[ADVISORY][ERROR] stage=${error.stage} ${error.message}`);
  }
}

function normalizeScenario(value: string): DiagnosticScenario {
  const scenarios: readonly DiagnosticScenario[] = [
    "ready",
    "objective-none",
    "objective-ambiguous",
    "decision-none",
    "decision-ambiguous",
    "evaluation-failed",
    "no-readiness",
    "waiting",
    "blocked",
    "stale",
    "invalid",
    "objective-failed",
    "decision-failed",
    "readiness-failed",
  ];

  return scenarios.includes(value as DiagnosticScenario)
    ? value as DiagnosticScenario
    : "ready";
}

function objectiveCycle(
  scenario: DiagnosticScenario
): StrategicObjectiveCycleRunner<DiagnosticSnapshot> {
  return {
    run: () => {
      if (scenario === "objective-failed") {
        throw new Error("Diagnostic objective cycle failure.");
      }

      if (scenario === "objective-none") {
        return objectiveResult("no-objective");
      }

      if (scenario === "objective-ambiguous") {
        return objectiveResult("ambiguous");
      }

      return objectiveResult("selected");
    },
  };
}

function decisionEngine(
  scenario: DiagnosticScenario
): StrategicDecisionEngine<StrategicEvaluationContext> {
  return {
    evaluate: () => {
      if (scenario === "decision-failed") {
        throw new Error("Diagnostic decision engine failure.");
      }

      if (scenario === "decision-none") {
        return decisionResult("no-opportunity");
      }

      if (scenario === "decision-ambiguous") {
        return decisionResult("ambiguous");
      }

      if (scenario === "evaluation-failed") {
        return decisionResult("evaluation-failed");
      }

      return decisionResult("selected");
    },
  };
}

function readinessEvaluator(
  scenario: DiagnosticScenario
): StrategicExecutionReadinessEvaluatorRunner<StrategicEvaluationContext> {
  return {
    evaluate: () => {
      if (scenario === "readiness-failed") {
        throw new Error("Diagnostic readiness failure.");
      }

      if (
        scenario === "waiting" ||
        scenario === "blocked" ||
        scenario === "stale" ||
        scenario === "invalid"
      ) {
        return readinessResult(scenario);
      }

      return readinessResult("ready");
    },
  };
}

function objectiveResult(
  status: StrategicObjectiveCycleResult["status"]
): StrategicObjectiveCycleResult<StrategicEvaluationContext> {
  const candidate = candidateFixture();
  const selected = status === "selected";

  return Object.freeze({
    cycleId: "diagnostic-objective-cycle",
    status,
    goal: GOAL,
    sourceId: "diagnostic-source",
    snapshotMetadata: Object.freeze({ scenario: "diagnostic" }),
    candidates: Object.freeze([candidate]),
    sourceWarnings: Object.freeze([]),
    sourceDiagnostics: Object.freeze(["diagnostic source used synthetic input"]),
    unavailableFacts: Object.freeze([]),
    sourceExplanation: "Diagnostic objective source.",
    resolution: objectiveResolution(status, candidate),
    resolvedContext: selected
      ? Object.freeze({
        ...context(),
        strategicGoal: GOAL,
        activeObjective: "increase-compute-capacity",
      })
      : null,
    errors: Object.freeze([]),
    explanation: `${status} objective diagnostic result.`,
  });
}

function objectiveResolution(
  status: StrategicObjectiveCycleResult["status"],
  candidate: StrategicObjectiveCandidate
): StrategicObjectiveResolution | null {
  if (status === "source-failed" || status === "resolution-failed") {
    return null;
  }

  const selected = status === "selected";

  return Object.freeze({
    goal: GOAL,
    status,
    candidates: Object.freeze([candidate]),
    eligibleCandidates: Object.freeze(selected ? [candidate] : []),
    remainingCandidates: Object.freeze(selected ? [candidate] : []),
    excludedCandidates: Object.freeze([]),
    selectedCandidate: selected ? candidate : null,
    selectedObjective: selected ? candidate.objective : null,
    candidateSnapshots: Object.freeze([]),
    appliedCriteria: Object.freeze(["diagnostic"]),
    skippedCriteria: Object.freeze([]),
    ambiguityReason: status === "ambiguous" ? "diagnostic ambiguous objectives" : null,
    diagnostic: `${status} resolution.`,
    errors: Object.freeze([]),
  });
}

function decisionResult(
  status: StrategicDecisionCycleResult["status"]
): StrategicDecisionCycleResult<StrategicEvaluationContext> {
  const selectedDecision = status === "selected" ? decisionFixture() : null;
  const failed = status === "evaluation-failed";

  return {
    cycleId: "diagnostic-decision-cycle",
    status,
    context: context(),
    evaluatorResults: failed ? [failedEvaluationResult()] : [selectedEvaluationResult()],
    executableOpportunityCount: status === "selected" ? 1 : status === "ambiguous" ? 2 : 0,
    selectedDecision,
    comparisonResult: null,
    diagnostic: `${status} decision diagnostic result.`,
    ambiguityReasons: status === "ambiguous" ? ["diagnostic ambiguous opportunities"] : [],
    errors: failed
      ? [{ evaluatorId: "diagnostic-evaluator", domain: "infrastructure", message: "diagnostic evaluator failed" }]
      : [],
  };
}

function selectedEvaluationResult(): StrategicEvaluationResult {
  return {
    evaluatorId: "diagnostic-evaluator",
    domain: "infrastructure",
    status: "completed",
    executableOpportunities: [opportunityFixture()],
    theoreticalOpportunities: [],
    skippedReason: null,
    diagnostic: "Diagnostic evaluator produced one opportunity.",
    errors: [],
  };
}

function failedEvaluationResult(): StrategicEvaluationResult {
  return {
    evaluatorId: "diagnostic-evaluator",
    domain: "infrastructure",
    status: "failed",
    executableOpportunities: [],
    theoreticalOpportunities: [],
    skippedReason: null,
    diagnostic: "Diagnostic evaluator failure.",
    errors: [
      { evaluatorId: "diagnostic-evaluator", domain: "infrastructure", message: "diagnostic evaluator failed" },
    ],
  };
}

function readinessResult(
  status: StrategicExecutionReadinessResult["status"]
): StrategicExecutionReadinessResult {
  return Object.freeze({
    status,
    decisionId: "diagnostic-decision",
    evaluatedAt: 1500,
    decisionAgeMs: 500,
    spendableBudget: 900_000,
    requiredCost: 500_000,
    satisfiedConditions: Object.freeze(status === "ready" ? [condition("manual-review", "satisfied")] : []),
    waitingConditions: Object.freeze(status === "waiting" ? [condition("cooldown", "waiting")] : []),
    blockedConditions: Object.freeze(status === "blocked" ? [condition("domain-blocker", "blocked")] : []),
    unknownConditions: Object.freeze([]),
    validationErrors: Object.freeze(status === "invalid"
      ? [{ field: "decisionId", message: "Diagnostic invalid readiness." }]
      : []),
    warnings: Object.freeze(status === "ready" ? [] : [`diagnostic readiness ${status}`]),
    explanation: `${status} readiness diagnostic result.`,
  });
}

function readinessSnapshot(): StrategicExecutionReadinessSnapshot {
  return Object.freeze({
    observedAt: 1500,
    decisionId: "diagnostic-decision",
    decisionSelectedAt: 1000,
    strategicGoal: GOAL,
    activeObjective: "increase-compute-capacity",
    availableMoney: 1_000_000,
    financialReserve: 100_000,
    tacticalPhase: "bitnode-rush",
    conditions: Object.freeze([condition("manual-review", "satisfied")]),
    warnings: Object.freeze([]),
  });
}

function diagnosticEvaluator(): StrategicOpportunityEvaluator<StrategicEvaluationContext> {
  return Object.freeze({
    id: "diagnostic-evaluator",
    domain: "infrastructure",
    evaluate: selectedEvaluationResult,
  });
}

function decisionFixture(): StrategicDecision {
  return createStrategicDecision({
    id: "diagnostic-decision",
    cycleId: "diagnostic-decision-cycle",
    kind: "investment",
    opportunity: opportunityFixture(),
    status: "recommended",
  });
}

function opportunityFixture(): StrategicOpportunity {
  return {
    id: "diagnostic-opportunity",
    domain: "infrastructure",
    title: "Diagnostic compute opportunity",
    cost: 500_000,
    expectedValue: 1024,
    horizonSeconds: 3600,
    impact: Object.freeze({ ramGain: 1024 }),
    reason: "Diagnostic compute investment.",
    strategicClass: "investment",
    objectives: ["increase-compute-capacity"],
  };
}

function candidateFixture(): StrategicObjectiveCandidate {
  return Object.freeze({
    id: "diagnostic-objective",
    objective: "increase-compute-capacity",
    goal: GOAL,
    status: "eligible",
    necessity: "supporting",
    prerequisiteIds: Object.freeze([]),
    relevantRunStates: Object.freeze(["bitnode-rush"]),
    blockingConditions: Object.freeze([]),
    source: "diagnostic",
    evidence: Object.freeze(["synthetic diagnostic evidence"]),
    explanation: "Diagnostic objective candidate.",
  });
}

function condition(
  id: string,
  status: StrategicExecutionReadinessCondition["status"]
): StrategicExecutionReadinessCondition {
  return Object.freeze({
    id,
    kind: "diagnostic",
    status,
    source: "strategic-advisory-cycle-tool",
    evidence: status,
    explanation: `${id} is ${status}.`,
  });
}

function context(): StrategicEvaluationContext {
  return Object.freeze({
    availableMoney: 1_000_000,
    financialReserve: 100_000,
    horizonSeconds: 3600,
    tacticalPhase: "bitnode-rush",
    strategicGoal: GOAL,
    activeObjective: "increase-compute-capacity",
  });
}
