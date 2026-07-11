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
  type StrategicExecutionHandoffResult,
} from "../strategy/strategic-execution-gateway";

type TestCase = {
  readonly name: string;
  readonly run: () => string;
};

const ADVISORY_CYCLE_ID = "advisory-cycle-1";
const EVALUATED_AT = 2000;
const APPROVED_AT = 1500;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "approved handoff", run: runApprovedTest },
    { name: "approval absent", run: runApprovalAbsentTest },
    { name: "approval rejected", run: runApprovalRejectedTest },
    { name: "readiness not ready", run: runReadinessNotReadyTest },
    { name: "cycle without decision", run: runCycleWithoutDecisionTest },
    { name: "approval advisory cycle mismatch", run: () => runApprovalMismatchTest("advisoryCycleId") },
    { name: "approval decision mismatch", run: () => runApprovalMismatchTest("decisionId") },
    { name: "approval opportunity mismatch", run: () => runApprovalMismatchTest("opportunityId") },
    { name: "approval domain mismatch", run: () => runApprovalMismatchTest("domain") },
    { name: "decision trace mismatch", run: runDecisionTraceMismatchTest },
    { name: "approval expiration", run: runApprovalExpirationTest },
    { name: "approval maximum age", run: runApprovalMaxAgeTest },
    { name: "invalid timestamps", run: runInvalidTimestampTest },
    { name: "handoff contains no domain payload", run: runNoDomainPayloadTest },
    { name: "deterministic result", run: runDeterministicResultTest },
    { name: "no NS or execution dependency", run: runNoExecutionDependencyTest },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      const reason = test.run();
      ns.tprint(`[TEST][PASS] strategic-execution-gateway: ${test.name} | ${reason}`);
    } catch (error) {
      failures++;
      const message = error instanceof Error ? error.message : String(error);
      ns.tprint(`[TEST][FAIL] strategic-execution-gateway: ${test.name} | ${message}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} strategic execution gateway test(s) failed.`);
  }

  ns.tprint(`[TEST] Strategic execution gateway: ${tests.length}/${tests.length} PASS.`);
}

function runApprovedTest(): string {
  const result = evaluate();
  assertEqual(result.status, "approved", "Expected approved.");
  assertEqual(result.handoff?.decisionId, "decision-1", "Expected handoff decision.");
  assertEqual(result.handoff?.opportunityId, "opportunity-1", "Expected handoff opportunity.");
  assertEqual(result.handoff?.goal, "complete-bitnode", "Expected goal.");
  assertEqual(result.handoff?.objective, "increase-compute-capacity", "Expected objective.");
  return result.explanation;
}

function runApprovalAbsentTest(): string {
  const result = evaluate({ approval: null });
  assertEqual(result.status, "not-approved", "Expected not-approved.");
  assertField(result.approvalReasons, "approval", "Expected missing approval reason.");
  assertEqual(result.handoff, null, "Expected no handoff.");
  return result.explanation;
}

function runApprovalRejectedTest(): string {
  const result = evaluate({
    approval: approval({ status: "rejected" }),
  });
  assertEqual(result.status, "not-approved", "Expected rejected approval to be not-approved.");
  assertField(result.approvalReasons, "approval.status", "Expected rejected approval reason.");
  return result.explanation;
}

function runReadinessNotReadyTest(): string {
  const result = evaluate({
    advisoryResult: advisoryResult({
      status: "not-ready",
      readinessResult: readinessResult("waiting"),
    }),
  });
  assertEqual(result.status, "not-ready", "Expected not-ready.");
  assertField(result.readinessReasons, "advisoryResult.status", "Expected advisory status readiness reason.");
  assertField(result.readinessReasons, "readinessResult.status", "Expected readiness status reason.");
  return result.explanation;
}

function runCycleWithoutDecisionTest(): string {
  const result = evaluate({
    advisoryResult: advisoryResult({
      status: "decision-unavailable",
      decisionResult: decisionResult({
        status: "no-opportunity",
        selectedDecision: null,
        executableOpportunityCount: 0,
      }),
      readinessResult: null,
    }),
  });
  assertEqual(result.status, "invalid", "Expected invalid cycle without decision.");
  assertField(result.validationErrors, "decisionResult.status", "Expected decision status validation.");
  assertField(result.validationErrors, "decisionResult.selectedDecision", "Expected missing decision validation.");
  return result.explanation;
}

function runApprovalMismatchTest(
  field: "advisoryCycleId" | "decisionId" | "opportunityId" | "domain"
): string {
  const mismatch: Partial<StrategicExecutionApproval> =
    field === "advisoryCycleId"
      ? { advisoryCycleId: "other-advisory" }
      : field === "decisionId"
        ? { decisionId: "other-decision" }
        : field === "opportunityId"
          ? { opportunityId: "other-opportunity" }
          : { domain: "hacknet" };
  const result = evaluate({ approval: approval(mismatch) });

  assertEqual(result.status, "invalid", "Expected mismatch to invalidate gateway input.");
  assertField(result.validationErrors, `approval.${field}`, `Expected approval ${field} mismatch.`);
  return result.explanation;
}

function runDecisionTraceMismatchTest(): string {
  const decision = decisionFixture({
    opportunityId: "other-opportunity",
  });
  const result = evaluate({
    advisoryResult: advisoryResult({
      decisionResult: decisionResult({ selectedDecision: decision }),
    }),
  });

  assertEqual(result.status, "invalid", "Expected invalid trace.");
  assertField(result.validationErrors, "selectedDecision.opportunityId", "Expected decision opportunity validation.");
  return result.explanation;
}

function runApprovalExpirationTest(): string {
  const result = evaluate({
    approval: approval({ expiresAt: EVALUATED_AT - 1 }),
  });
  assertEqual(result.status, "stale", "Expected stale expired approval.");
  assertField(result.staleReasons, "approval.expiresAt", "Expected expiration reason.");
  return result.explanation;
}

function runApprovalMaxAgeTest(): string {
  const result = evaluate({
    options: { maxApprovalAgeMs: 100 },
  });
  assertEqual(result.status, "stale", "Expected stale old approval.");
  assertField(result.staleReasons, "approval.approvedAt", "Expected age reason.");
  return result.explanation;
}

function runInvalidTimestampTest(): string {
  const result = evaluate({
    approval: approval({ approvedAt: -1 }),
  });
  assertEqual(result.status, "invalid", "Expected invalid approval timestamp.");
  assertField(result.validationErrors, "approval.approvedAt", "Expected approval timestamp reason.");

  const invalidOptions = evaluate({
    options: { evaluatedAt: Number.NaN },
  });
  assertEqual(invalidOptions.status, "invalid", "Expected invalid options timestamp.");
  assertField(invalidOptions.validationErrors, "options.evaluatedAt", "Expected option timestamp validation.");
  return `${result.status}/${invalidOptions.status}`;
}

function runNoDomainPayloadTest(): string {
  const result = evaluate();
  const handoff = requireHandoff(result);
  const keys = Object.keys(handoff).sort();

  for (const forbidden of ["payload", "plan", "executorOptions", "domainPayload"]) {
    if (keys.includes(forbidden)) {
      throw new Error(`Handoff must not contain ${forbidden}.`);
    }
  }

  assertEqual(keys.join(","), [
    "advisoryCycleId",
    "approvalId",
    "approvalSource",
    "approvedAt",
    "createdAt",
    "decisionCycleId",
    "decisionId",
    "domain",
    "explanation",
    "goal",
    "id",
    "objective",
    "opportunityId",
  ].sort().join(","), "Unexpected handoff field set.");
  return keys.join(", ");
}

function runDeterministicResultTest(): string {
  const first = evaluate();
  const second = evaluate();
  assertEqual(signature(first), signature(second), "Expected deterministic gateway result.");
  return signature(first);
}

function runNoExecutionDependencyTest(): string {
  const gateway = new StrategicExecutionGateway();
  const ownKeys = Object.getOwnPropertyNames(gateway);

  assertEqual(ownKeys.length, 0, "Gateway should not capture execution dependencies.");
  assertEqual(typeof gateway.createHandoff, "function", "Expected pure createHandoff method.");
  return "gateway has no stored executor, manager, engine, planner or NS dependency";
}

interface EvaluateOptions {
  readonly advisoryResult?: StrategicAdvisoryCycleResult<StrategicEvaluationContext>;
  readonly approval?: StrategicExecutionApproval | null;
  readonly options?: Partial<StrategicExecutionGatewayOptions>;
}

function evaluate(options: EvaluateOptions = {}): StrategicExecutionHandoffResult {
  return new StrategicExecutionGateway().createHandoff(
    options.advisoryResult ?? advisoryResult(),
    "approval" in options ? options.approval : approval(),
    {
      advisoryCycleId: ADVISORY_CYCLE_ID,
      evaluatedAt: EVALUATED_AT,
      maxApprovalAgeMs: 1000,
      ...options.options,
    }
  );
}

function advisoryResult(
  overrides: Partial<StrategicAdvisoryCycleResult<StrategicEvaluationContext>> = {}
): StrategicAdvisoryCycleResult<StrategicEvaluationContext> {
  return Object.freeze({
    status: "ready",
    goal: "complete-bitnode",
    stoppedAt: "complete",
    objectiveResult: objectiveCycleResult(),
    decisionResult: decisionResult(),
    readinessResult: readinessResult("ready"),
    warnings: Object.freeze([]),
    errors: Object.freeze([]),
    explanation: "Ready advisory cycle.",
    ...overrides,
  });
}

function objectiveCycleResult(): StrategicObjectiveCycleResult<StrategicEvaluationContext> {
  const candidate = candidateFixture();
  const resolution = objectiveResolution(candidate);

  return Object.freeze({
    cycleId: "objective-cycle-1",
    status: "selected",
    goal: "complete-bitnode",
    sourceId: "test-source",
    snapshotMetadata: Object.freeze({ marker: "test" }),
    candidates: Object.freeze([candidate]),
    sourceWarnings: Object.freeze([]),
    sourceDiagnostics: Object.freeze([]),
    unavailableFacts: Object.freeze([]),
    sourceExplanation: "test source",
    resolution,
    resolvedContext: Object.freeze({
      ...context(),
      strategicGoal: "complete-bitnode",
      activeObjective: "increase-compute-capacity",
    }),
    errors: Object.freeze([]),
    explanation: "selected objective",
  });
}

function decisionResult(
  overrides: Partial<StrategicDecisionCycleResult<StrategicEvaluationContext>> = {}
): StrategicDecisionCycleResult<StrategicEvaluationContext> {
  const selectedDecision = overrides.selectedDecision === undefined
    ? decisionFixture()
    : overrides.selectedDecision;

  return {
    cycleId: "decision-cycle-1",
    status: "selected",
    context: context(),
    evaluatorResults: [],
    executableOpportunityCount: 1,
    selectedDecision,
    comparisonResult: null,
    diagnostic: "selected decision",
    ambiguityReasons: [],
    errors: [],
    ...overrides,
  };
}

function readinessResult(
  status: StrategicExecutionReadinessResult["status"]
): StrategicExecutionReadinessResult {
  return Object.freeze({
    status,
    decisionId: "decision-1",
    evaluatedAt: 1500,
    decisionAgeMs: 100,
    spendableBudget: 900,
    requiredCost: 500,
    satisfiedConditions: Object.freeze([]),
    waitingConditions: Object.freeze([]),
    blockedConditions: Object.freeze([]),
    unknownConditions: Object.freeze([]),
    validationErrors: Object.freeze([]),
    warnings: Object.freeze([]),
    explanation: `${status} readiness`,
  });
}

function approval(
  overrides: Partial<StrategicExecutionApproval> = {}
): StrategicExecutionApproval {
  return Object.freeze({
    id: "approval-1",
    status: "approved",
    advisoryCycleId: ADVISORY_CYCLE_ID,
    decisionCycleId: "decision-cycle-1",
    decisionId: "decision-1",
    opportunityId: "opportunity-1",
    domain: "infrastructure",
    source: "manual-test",
    approvedAt: APPROVED_AT,
    expiresAt: EVALUATED_AT + 1000,
    reason: "Manual test approval.",
    ...overrides,
  });
}

function decisionFixture(
  overrides: Partial<StrategicDecision> = {}
): StrategicDecision {
  return Object.freeze({
    ...createStrategicDecision({
      id: "decision-1",
      cycleId: "decision-cycle-1",
      kind: "investment",
      opportunity: opportunityFixture(),
      status: "recommended",
    }),
    ...overrides,
  });
}

function opportunityFixture(): StrategicOpportunity {
  return {
    id: "opportunity-1",
    domain: "infrastructure",
    title: "Buy compute",
    cost: 500,
    expectedValue: 1024,
    horizonSeconds: 3600,
    impact: { ramGain: 1024 },
    reason: "More compute.",
    strategicClass: "investment",
    objectives: ["increase-compute-capacity"],
  };
}

function candidateFixture(): StrategicObjectiveCandidate {
  return Object.freeze({
    id: "objective-1",
    objective: "increase-compute-capacity",
    goal: "complete-bitnode",
    status: "eligible",
    necessity: "supporting",
    prerequisiteIds: Object.freeze([]),
    relevantRunStates: Object.freeze(["bitnode-rush"]),
    blockingConditions: Object.freeze([]),
    source: "test",
    evidence: Object.freeze(["test evidence"]),
    explanation: "Test candidate.",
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
    appliedCriteria: Object.freeze(["status"]),
    skippedCriteria: Object.freeze([]),
    ambiguityReason: null,
    diagnostic: "selected",
    errors: Object.freeze([]),
  });
}

function context(): StrategicEvaluationContext {
  return Object.freeze({
    availableMoney: 1000,
    financialReserve: 100,
    horizonSeconds: 3600,
    tacticalPhase: "bitnode-rush",
    strategicGoal: "complete-bitnode",
    activeObjective: "increase-compute-capacity",
  });
}

function requireHandoff(result: StrategicExecutionHandoffResult) {
  if (!result.handoff) {
    throw new Error("Expected handoff.");
  }

  return result.handoff;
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

function signature(result: StrategicExecutionHandoffResult): string {
  return [
    result.status,
    result.advisoryCycleId,
    result.handoff?.id ?? "none",
    result.validationErrors.map((issue) => issue.field).join(","),
    result.staleReasons.map((issue) => issue.field).join(","),
    result.readinessReasons.map((issue) => issue.field).join(","),
    result.approvalReasons.map((issue) => issue.field).join(","),
  ].join("|");
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
  }
}
