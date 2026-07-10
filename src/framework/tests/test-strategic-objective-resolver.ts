import type { NS } from "@ns";
import type {
  StrategicEvaluationContext,
  StrategicGoal,
  StrategicObjective,
} from "../strategy/strategic-decision";
import {
  createResolvedStrategicEvaluationContext,
  type StrategicObjectiveCandidate,
  type StrategicObjectiveCandidateStatus,
  type StrategicObjectiveNecessity,
  type StrategicObjectiveResolution,
} from "../strategy/strategic-objective";
import { LexicographicStrategicObjectiveResolver } from "../strategy/strategic-objective-resolver";

type TestCase = {
  name: string;
  run: () => string;
};

const GOAL: StrategicGoal = "complete-bitnode";

export async function main(ns: NS): Promise<void> {
  const tests: TestCase[] = [
    { name: "no candidates", run: runNoCandidatesTest },
    { name: "single eligible candidate", run: runSingleEligibleCandidateTest },
    { name: "different goal", run: runDifferentGoalTest },
    { name: "blocked candidate", run: runBlockedCandidateTest },
    { name: "completed candidate", run: runCompletedCandidateTest },
    { name: "not-applicable candidate", run: runNotApplicableCandidateTest },
    { name: "mandatory over progression", run: () => runNecessityTest("mandatory", "progression") },
    { name: "progression over supporting", run: () => runNecessityTest("progression", "supporting") },
    { name: "supporting over optional", run: () => runNecessityTest("supporting", "optional") },
    { name: "explicit prerequisite", run: runExplicitPrerequisiteTest },
    { name: "prerequisite chain", run: runPrerequisiteChainTest },
    { name: "prerequisite cycle", run: runPrerequisiteCycleTest },
    { name: "single run-state match", run: runSingleRunStateMatchTest },
    { name: "multiple run-state matches", run: runMultipleRunStateMatchesTest },
    { name: "no run-state match", run: runNoRunStateMatchTest },
    { name: "complete tie", run: runCompleteTieTest },
    { name: "reversed candidate order", run: runReversedCandidateOrderTest },
    { name: "goal completed", run: runGoalCompletedTest },
    { name: "immutable resolved context", run: runImmutableContextTest },
    { name: "no opportunity evaluator call", run: runNoOpportunityEvaluatorCallTest },
    { name: "no runtime component call", run: runNoRuntimeComponentCallTest },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      const reason = test.run();
      ns.tprint(`[TEST][PASS] strategic-objective-resolver: ${test.name} | ${reason}`);
    } catch (error) {
      failures++;
      const message = error instanceof Error ? error.message : String(error);
      ns.tprint(`[TEST][FAIL] strategic-objective-resolver: ${test.name} | ${message}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} strategic objective resolver test(s) failed.`);
  }

  ns.tprint(`[TEST] Strategic objective resolver: ${tests.length}/${tests.length} PASS.`);
}

function runNoCandidatesTest(): string {
  const result = resolve([]);
  assertEqual(result.status, "no-objective", "Expected no-objective without candidates.");
  assertEqual(result.candidates.length, 0, "Expected empty received candidates.");
  return result.diagnostic;
}

function runSingleEligibleCandidateTest(): string {
  const result = resolve([createCandidate("only")]);
  assertSelected(result, "only");
  return result.diagnostic;
}

function runDifferentGoalTest(): string {
  const result = resolve([
    createCandidate("other", { goal: "build-compute-capacity" }),
  ]);
  assertEqual(result.status, "no-objective", "Expected other-goal candidate to be excluded.");
  assertIncludes(
    result.excludedCandidates.map((entry) => entry.reason),
    "not active goal",
    "Expected goal exclusion reason."
  );
  return result.excludedCandidates[0]?.reason ?? result.diagnostic;
}

function runBlockedCandidateTest(): string {
  const result = resolve([
    createCandidate("blocked", {
      status: "blocked",
      blockingConditions: ["requires faction invitation"],
    }),
  ]);
  assertEqual(result.status, "no-objective", "Expected blocked candidate to be excluded.");
  assertIncludes(
    result.excludedCandidates.map((entry) => entry.reason),
    "requires faction invitation",
    "Expected blocking condition in diagnostic."
  );
  return result.excludedCandidates[0]?.reason ?? result.diagnostic;
}

function runCompletedCandidateTest(): string {
  const result = resolve([
    createCandidate("completed", { status: "completed" }),
    createCandidate("eligible"),
  ]);
  assertSelected(result, "eligible");
  assertExcluded(result, "completed", "completed");
  return result.diagnostic;
}

function runNotApplicableCandidateTest(): string {
  const result = resolve([
    createCandidate("not-applicable", { status: "not-applicable" }),
    createCandidate("eligible"),
  ]);
  assertSelected(result, "eligible");
  assertExcluded(result, "not-applicable", "not applicable");
  return result.diagnostic;
}

function runNecessityTest(
  preferred: StrategicObjectiveNecessity,
  lower: StrategicObjectiveNecessity
): string {
  const result = resolve([
    createCandidate("preferred", { necessity: preferred }),
    createCandidate("lower", { necessity: lower }),
  ]);
  assertSelected(result, "preferred");
  return `${preferred} selected over ${lower}`;
}

function runExplicitPrerequisiteTest(): string {
  const result = resolve([
    createCandidate("invitation"),
    createCandidate("reputation", { prerequisiteIds: ["invitation"] }),
  ]);
  assertSelected(result, "invitation");
  assertIncludes(result.appliedCriteria, "prerequisites", "Expected prerequisite criterion.");
  return result.diagnostic;
}

function runPrerequisiteChainTest(): string {
  const result = resolve([
    createCandidate("augmentations", { prerequisiteIds: ["reputation"] }),
    createCandidate("reputation", { prerequisiteIds: ["invitation"] }),
    createCandidate("invitation"),
  ]);
  assertSelected(result, "invitation");
  return result.diagnostic;
}

function runPrerequisiteCycleTest(): string {
  const result = resolve([
    createCandidate("a", { prerequisiteIds: ["b"] }),
    createCandidate("b", { prerequisiteIds: ["a"] }),
  ]);
  assertEqual(result.status, "resolution-failed", "Expected prerequisite cycle to fail resolution.");
  assertIncludes(result.errors, "Prerequisite cycle detected", "Expected explicit cycle error.");
  return result.errors[0] ?? result.diagnostic;
}

function runSingleRunStateMatchTest(): string {
  const result = resolve(
    [
      createCandidate("rush", { relevantRunStates: ["bitnode-rush"] }),
      createCandidate("early", { relevantRunStates: ["early"] }),
    ],
    { tacticalPhase: "bitnode-rush" }
  );
  assertSelected(result, "rush");
  return result.diagnostic;
}

function runMultipleRunStateMatchesTest(): string {
  const result = resolve(
    [
      createCandidate("rush-a", { relevantRunStates: ["bitnode-rush"] }),
      createCandidate("rush-b", { relevantRunStates: ["bitnode-rush"] }),
      createCandidate("early", { relevantRunStates: ["early"] }),
    ],
    { tacticalPhase: "bitnode-rush" }
  );
  assertEqual(result.status, "ambiguous", "Expected equal run-state matches to remain ambiguous.");
  assertEqual(
    result.remainingCandidates.map((candidate) => candidate.id).join(","),
    "rush-a,rush-b",
    "Expected only matching candidates to remain."
  );
  return result.ambiguityReason ?? result.diagnostic;
}

function runNoRunStateMatchTest(): string {
  const result = resolve(
    [
      createCandidate("early-a", { relevantRunStates: ["early"] }),
      createCandidate("early-b", { relevantRunStates: ["early"] }),
    ],
    { tacticalPhase: "bitnode-rush" }
  );
  assertEqual(result.status, "ambiguous", "Expected no run-state match to remain ambiguous.");
  assertIncludes(result.skippedCriteria, "no candidate declares relevance", "Expected run-state diagnostic.");
  return result.ambiguityReason ?? result.diagnostic;
}

function runCompleteTieTest(): string {
  const result = resolve([createCandidate("a"), createCandidate("b")]);
  assertEqual(result.status, "ambiguous", "Expected equivalent candidates to remain ambiguous.");
  assertEqual(result.selectedObjective, null, "Expected no arbitrarily selected objective.");
  return result.ambiguityReason ?? result.diagnostic;
}

function runReversedCandidateOrderTest(): string {
  const candidates = [
    createCandidate("invitation"),
    createCandidate("reputation", { prerequisiteIds: ["invitation"] }),
  ];
  const first = resolve(candidates);
  const second = resolve([...candidates].reverse());

  assertEqual(first.selectedCandidate?.id, second.selectedCandidate?.id, "Expected stable selection.");
  assertEqual(resolutionSignature(first), resolutionSignature(second), "Expected stable diagnostics.");
  return `selected ${first.selectedCandidate?.id} in both orders`;
}

function runGoalCompletedTest(): string {
  const result = resolve([
    createCandidate("a", { status: "completed" }),
    createCandidate("b", { status: "completed" }),
    createCandidate("other", { goal: "build-compute-capacity" }),
  ]);
  assertEqual(result.status, "goal-completed", "Expected completed active goal.");
  assertEqual(result.selectedObjective, null, "Expected no selected objective for completed goal.");
  return result.diagnostic;
}

function runImmutableContextTest(): string {
  const context = createContext();
  const result = resolve([createCandidate("selected")], {}, context);
  const resolvedContext = createResolvedStrategicEvaluationContext(context, result);

  assertEqual(context.activeObjective, undefined, "Expected input context to remain unchanged.");
  assertEqual(context.strategicGoal, undefined, "Expected input goal to remain unchanged.");
  assertEqual(resolvedContext.activeObjective, "increase-hacking-level", "Expected selected objective in new context.");
  assertEqual(resolvedContext.strategicGoal, GOAL, "Expected explicit goal in new context.");

  if (resolvedContext === context || !Object.isFrozen(resolvedContext)) {
    throw new Error("Expected a distinct frozen resolved context.");
  }

  return "input unchanged; new resolved context is frozen";
}

function runNoOpportunityEvaluatorCallTest(): string {
  let evaluatorCalls = 0;
  const candidate = {
    ...createCandidate("candidate"),
    evaluateOpportunities: () => {
      evaluatorCalls++;
    },
  };

  resolve([candidate]);
  assertEqual(evaluatorCalls, 0, "Expected no opportunity evaluator call.");
  return "resolver inspected objective metadata only";
}

function runNoRuntimeComponentCallTest(): string {
  const calls = { planner: 0, executor: 0, manager: 0, engine: 0 };
  const candidate = {
    ...createCandidate("candidate"),
    plan: () => calls.planner++,
    execute: () => calls.executor++,
    runManager: () => calls.manager++,
    runEngine: () => calls.engine++,
  };

  resolve([candidate]);
  assertEqual(calls.planner, 0, "Expected no planner call.");
  assertEqual(calls.executor, 0, "Expected no executor call.");
  assertEqual(calls.manager, 0, "Expected no manager call.");
  assertEqual(calls.engine, 0, "Expected no engine call.");
  return "no planner, executor, manager or engine called";
}

function resolve(
  candidates: readonly StrategicObjectiveCandidate[],
  contextOverrides: Partial<StrategicEvaluationContext> = {},
  context = createContext(contextOverrides)
): StrategicObjectiveResolution {
  return new LexicographicStrategicObjectiveResolver().resolve(GOAL, context, candidates);
}

function createContext(
  overrides: Partial<StrategicEvaluationContext> = {}
): StrategicEvaluationContext {
  return {
    availableMoney: 1_000_000,
    financialReserve: 100_000,
    horizonSeconds: 3_600,
    ...overrides,
  };
}

type CandidateOverrides = {
  objective?: StrategicObjective;
  goal?: StrategicGoal;
  status?: StrategicObjectiveCandidateStatus;
  necessity?: StrategicObjectiveNecessity;
  prerequisiteIds?: readonly string[];
  relevantRunStates?: readonly string[];
  blockingConditions?: readonly string[];
};

function createCandidate(
  id: string,
  overrides: CandidateOverrides = {}
): StrategicObjectiveCandidate {
  return {
    id,
    objective: overrides.objective ?? "increase-hacking-level",
    goal: overrides.goal ?? GOAL,
    status: overrides.status ?? "eligible",
    necessity: overrides.necessity ?? "progression",
    prerequisiteIds: overrides.prerequisiteIds ?? [],
    relevantRunStates: overrides.relevantRunStates,
    blockingConditions: overrides.blockingConditions ?? [],
    source: "strategic-objective-resolver-test",
    evidence: [`evidence:${id}`],
    explanation: `Candidate ${id}.`,
  };
}

function assertSelected(result: StrategicObjectiveResolution, candidateId: string): void {
  assertEqual(result.status, "selected", `Expected ${candidateId} to be selected.`);
  assertEqual(result.selectedCandidate?.id, candidateId, `Expected selected candidate ${candidateId}.`);
}

function assertExcluded(
  result: StrategicObjectiveResolution,
  candidateId: string,
  reasonFragment: string
): void {
  const exclusion = result.excludedCandidates.find(
    (entry) => entry.candidate.id === candidateId
  );

  if (!exclusion || !exclusion.reason.toLowerCase().includes(reasonFragment.toLowerCase())) {
    throw new Error(`Expected ${candidateId} exclusion containing "${reasonFragment}".`);
  }
}

function assertIncludes(
  values: readonly string[],
  fragment: string,
  message: string
): void {
  if (!values.some((value) => value.includes(fragment))) {
    throw new Error(message);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
  }
}

function resolutionSignature(result: StrategicObjectiveResolution): string {
  return JSON.stringify({
    status: result.status,
    candidates: result.candidates.map((candidate) => candidate.id),
    eligible: result.eligibleCandidates.map((candidate) => candidate.id),
    remaining: result.remainingCandidates.map((candidate) => candidate.id),
    excluded: result.excludedCandidates.map((entry) => `${entry.candidate.id}:${entry.reason}`),
    selected: result.selectedCandidate?.id ?? null,
    snapshots: result.candidateSnapshots,
    applied: result.appliedCriteria,
    skipped: result.skippedCriteria,
    ambiguity: result.ambiguityReason,
    diagnostic: result.diagnostic,
    errors: result.errors,
  });
}
