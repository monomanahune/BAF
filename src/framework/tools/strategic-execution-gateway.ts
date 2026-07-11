import type { NS } from "@ns";
import {
  createStrategicDecision,
  type StrategicDecision,
  type StrategicEvaluationContext,
  type StrategicOpportunity,
} from "../strategy/strategic-decision";
import type { StrategicDecisionCycleResult } from "../strategy/strategic-evaluator";
import type { StrategicAdvisoryCycleResult } from "../strategy/strategic-advisory-cycle";
import type { StrategicExecutionReadinessResult } from "../strategy/strategic-execution-readiness";
import type {
  StrategicObjectiveCandidate,
  StrategicObjectiveResolution,
} from "../strategy/strategic-objective";
import type { StrategicObjectiveCycleResult } from "../strategy/strategic-objective-cycle";
import {
  StrategicExecutionGateway,
  type StrategicExecutionApproval,
  type StrategicExecutionGatewayOptions,
} from "../strategy/strategic-execution-gateway";

type DiagnosticScenario =
  | "valid"
  | "absent"
  | "rejected"
  | "not-ready"
  | "expired"
  | "mismatch";

const ADVISORY_CYCLE_ID = "diagnostic-advisory-cycle";
const EVALUATED_AT = 2000;

export async function main(ns: NS): Promise<void> {
  const scenario = normalizeScenario(String(ns.args[0] ?? "valid"));
  const gateway = new StrategicExecutionGateway();
  const result = gateway.createHandoff(
    advisoryResult(scenario),
    approvalForScenario(scenario),
    options()
  );

  ns.tprint(`[GATEWAY] scenario=${scenario}`);
  ns.tprint(`[GATEWAY] status=${result.status} advisoryCycle=${result.advisoryCycleId}`);
  ns.tprint(`[GATEWAY] ${result.explanation}`);

  if (result.handoff) {
    ns.tprint(
      `[GATEWAY][HANDOFF] id=${result.handoff.id} decision=${result.handoff.decisionId} opportunity=${result.handoff.opportunityId} domain=${result.handoff.domain}`
    );
    ns.tprint(
      `[GATEWAY][HANDOFF] goal=${result.handoff.goal} objective=${result.handoff.objective} source=${result.handoff.approvalSource}`
    );
  } else {
    ns.tprint("[GATEWAY][HANDOFF] none");
  }

  for (const issue of result.validationErrors) {
    ns.tprint(`[GATEWAY][INVALID] ${issue.field}: ${issue.message}`);
  }

  for (const issue of result.staleReasons) {
    ns.tprint(`[GATEWAY][STALE] ${issue.field}: ${issue.message}`);
  }

  for (const issue of result.readinessReasons) {
    ns.tprint(`[GATEWAY][NOT-READY] ${issue.field}: ${issue.message}`);
  }

  for (const issue of result.approvalReasons) {
    ns.tprint(`[GATEWAY][NOT-APPROVED] ${issue.field}: ${issue.message}`);
  }

  for (const issue of result.errors) {
    ns.tprint(`[GATEWAY][ERROR] ${issue.field}: ${issue.message}`);
  }
}

function normalizeScenario(value: string): DiagnosticScenario {
  const scenarios: readonly DiagnosticScenario[] = [
    "valid",
    "absent",
    "rejected",
    "not-ready",
    "expired",
    "mismatch",
  ];

  return scenarios.includes(value as DiagnosticScenario)
    ? value as DiagnosticScenario
    : "valid";
}

function approvalForScenario(
  scenario: DiagnosticScenario
): StrategicExecutionApproval | null {
  if (scenario === "absent") {
    return null;
  }

  return Object.freeze({
    id: "diagnostic-approval",
    status: scenario === "rejected" ? "rejected" : "approved",
    advisoryCycleId: ADVISORY_CYCLE_ID,
    decisionCycleId: "diagnostic-decision-cycle",
    decisionId: scenario === "mismatch" ? "other-decision" : "diagnostic-decision",
    opportunityId: "diagnostic-opportunity",
    domain: "infrastructure",
    source: "manual-diagnostic",
    approvedAt: 1500,
    expiresAt: scenario === "expired" ? 1999 : 2500,
    reason: `Diagnostic ${scenario} approval.`,
  });
}

function options(): StrategicExecutionGatewayOptions {
  return Object.freeze({
    advisoryCycleId: ADVISORY_CYCLE_ID,
    evaluatedAt: EVALUATED_AT,
    maxApprovalAgeMs: 1000,
  });
}

function advisoryResult(
  scenario: DiagnosticScenario
): StrategicAdvisoryCycleResult<StrategicEvaluationContext> {
  return Object.freeze({
    status: scenario === "not-ready" ? "not-ready" : "ready",
    goal: "complete-bitnode",
    stoppedAt: scenario === "not-ready" ? "readiness" : "complete",
    objectiveResult: objectiveCycle(),
    decisionResult: decisionCycle(),
    readinessResult: readinessResult(scenario === "not-ready" ? "blocked" : "ready"),
    warnings: Object.freeze([]),
    errors: Object.freeze([]),
    explanation: `Diagnostic advisory result for ${scenario}.`,
  });
}

function objectiveCycle(): StrategicObjectiveCycleResult<StrategicEvaluationContext> {
  const candidate = candidateFixture();

  return Object.freeze({
    cycleId: "diagnostic-objective-cycle",
    status: "selected",
    goal: "complete-bitnode",
    sourceId: "diagnostic-source",
    snapshotMetadata: Object.freeze({ scenario: "gateway" }),
    candidates: Object.freeze([candidate]),
    sourceWarnings: Object.freeze([]),
    sourceDiagnostics: Object.freeze([]),
    unavailableFacts: Object.freeze([]),
    sourceExplanation: "Diagnostic objective source.",
    resolution: objectiveResolution(candidate),
    resolvedContext: Object.freeze({
      ...context(),
      strategicGoal: "complete-bitnode",
      activeObjective: "increase-compute-capacity",
    }),
    errors: Object.freeze([]),
    explanation: "Diagnostic objective selected.",
  });
}

function objectiveResolution(
  candidate: StrategicObjectiveCandidate
): StrategicObjectiveResolution {
  return Object.freeze({
    goal: "complete-bitnode",
    status: "selected",
    candidates: Object.freeze([candidate]),
    eligibleCandidates: Object.freeze([candidate]),
    remainingCandidates: Object.freeze([candidate]),
    excludedCandidates: Object.freeze([]),
    selectedCandidate: candidate,
    selectedObjective: candidate.objective,
    candidateSnapshots: Object.freeze([]),
    appliedCriteria: Object.freeze(["diagnostic"]),
    skippedCriteria: Object.freeze([]),
    ambiguityReason: null,
    diagnostic: "Diagnostic objective resolution selected.",
    errors: Object.freeze([]),
  });
}

function decisionCycle(): StrategicDecisionCycleResult<StrategicEvaluationContext> {
  const decision = decisionFixture();

  return {
    cycleId: "diagnostic-decision-cycle",
    status: "selected",
    context: context(),
    evaluatorResults: [],
    executableOpportunityCount: 1,
    selectedDecision: decision,
    comparisonResult: null,
    diagnostic: "Diagnostic selected decision.",
    ambiguityReasons: [],
    errors: [],
  };
}

function candidateFixture(): StrategicObjectiveCandidate {
  return Object.freeze({
    id: "diagnostic-objective",
    objective: "increase-compute-capacity",
    goal: "complete-bitnode",
    status: "eligible",
    necessity: "supporting",
    prerequisiteIds: Object.freeze([]),
    relevantRunStates: Object.freeze(["bitnode-rush"]),
    blockingConditions: Object.freeze([]),
    source: "diagnostic",
    evidence: Object.freeze(["diagnostic gateway evidence"]),
    explanation: "Diagnostic objective candidate.",
  });
}

function readinessResult(
  status: StrategicExecutionReadinessResult["status"]
): StrategicExecutionReadinessResult {
  return Object.freeze({
    status,
    decisionId: "diagnostic-decision",
    evaluatedAt: 1800,
    decisionAgeMs: 300,
    spendableBudget: 900_000,
    requiredCost: 500_000,
    satisfiedConditions: Object.freeze([]),
    waitingConditions: Object.freeze([]),
    blockedConditions: Object.freeze([]),
    unknownConditions: Object.freeze([]),
    validationErrors: Object.freeze([]),
    warnings: Object.freeze([]),
    explanation: `${status} diagnostic readiness.`,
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
    title: "Diagnostic infrastructure opportunity",
    cost: 500_000,
    expectedValue: 1024,
    horizonSeconds: 3600,
    impact: { ramGain: 1024 },
    reason: "Diagnostic infrastructure plan.",
    strategicClass: "investment",
    objectives: ["increase-compute-capacity"],
  };
}

function context(): StrategicEvaluationContext {
  return Object.freeze({
    availableMoney: 1_000_000,
    financialReserve: 100_000,
    horizonSeconds: 3600,
    tacticalPhase: "bitnode-rush",
    strategicGoal: "complete-bitnode",
    activeObjective: "increase-compute-capacity",
  });
}
