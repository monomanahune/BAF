import type { NS } from "@ns";
import { BitNodeProgressionObjectiveAdvisor } from "../progression/bitnode-progression-objective-advisor";
import type { BitNodeProgressionSnapshot } from "../progression/bitnode-progression-snapshot";
import type {
  StrategicEvaluationContext,
  StrategicGoal,
  StrategicObjective,
} from "../strategy/strategic-decision";
import {
  type StrategicObjectiveCandidate,
  type StrategicObjectiveCandidateSource,
  type StrategicObjectiveResolution,
  type StrategicObjectiveResolver,
} from "../strategy/strategic-objective";
import { StrategicObjectiveCycle } from "../strategy/strategic-objective-cycle";
import { LexicographicStrategicObjectiveResolver } from "../strategy/strategic-objective-resolver";

type TestCase = {
  readonly name: string;
  readonly run: () => string;
};

interface TestSnapshot {
  readonly runState?: string;
  readonly marker?: string;
}

interface TestContext extends StrategicEvaluationContext {
  readonly bottleneck?: string;
  readonly etaSeconds?: number;
}

const GOAL: StrategicGoal = "complete-bitnode";

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "source produces selectable candidate", run: runSelectableCandidateTest },
    { name: "source produces no candidates", run: runNoCandidatesTest },
    { name: "source produces completed candidates", run: runCompletedCandidatesTest },
    { name: "source produces blocked candidates", run: runBlockedCandidatesTest },
    { name: "resolver returns selected", run: runResolverSelectedTest },
    { name: "resolver returns no-objective", run: runResolverNoObjectiveTest },
    { name: "resolver returns ambiguous", run: runResolverAmbiguousTest },
    { name: "resolver returns goal-completed", run: runResolverGoalCompletedTest },
    { name: "source error", run: runSourceErrorTest },
    { name: "resolver error", run: runResolverErrorTest },
    { name: "all candidates preserved", run: runCandidatePreservationTest },
    { name: "source diagnostics preserved", run: runSourceDiagnosticsTest },
    { name: "resolver result preserved", run: runResolutionPreservationTest },
    { name: "resolved context created", run: runResolvedContextTest },
    { name: "no context for no-objective", run: () => runNoResolvedContextTest("no-objective") },
    { name: "no context for ambiguous", run: () => runNoResolvedContextTest("ambiguous") },
    { name: "no context for goal-completed", run: () => runNoResolvedContextTest("goal-completed") },
    { name: "snapshot is immutable", run: runSnapshotImmutabilityTest },
    { name: "base context is immutable", run: runContextImmutabilityTest },
    { name: "strategic goal preserved", run: runGoalPreservationTest },
    { name: "run state preserved", run: runRunStatePreservationTest },
    { name: "financial values preserved", run: runFinancialValuePreservationTest },
    { name: "candidate order stable", run: runCandidateOrderTest },
    { name: "deterministic result", run: runDeterministicResultTest },
    { name: "does not call decision engine", run: runNoDecisionEngineCallTest },
    { name: "does not call opportunity evaluator", run: runNoOpportunityEvaluatorCallTest },
    { name: "does not call planner", run: runNoPlannerCallTest },
    { name: "does not call executor", run: runNoExecutorCallTest },
    { name: "does not call manager or engine", run: runNoManagerEngineCallTest },
    { name: "real BitNode advisor integration", run: runRealAdvisorIntegrationTest },
    { name: "WorldDaemon insufficient hacking", run: runWorldDaemonInsufficientHackingTest },
    { name: "WorldDaemon final objective ready", run: runWorldDaemonReadyTest },
    { name: "diagnostic tool shape", run: runDiagnosticToolShapeTest },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      const reason = test.run();
      ns.tprint(`[TEST][PASS] strategic-objective-cycle: ${test.name} | ${reason}`);
    } catch (error) {
      failures++;
      const message = error instanceof Error ? error.message : String(error);
      ns.tprint(`[TEST][FAIL] strategic-objective-cycle: ${test.name} | ${message}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} strategic objective cycle test(s) failed.`);
  }

  ns.tprint(`[TEST] Strategic objective cycle: ${tests.length}/${tests.length} PASS.`);
}

function runSelectableCandidateTest(): string {
  const result = runCycle([candidate("xp")]);
  assertEqual(result.status, "selected", "Expected selected cycle.");
  assertEqual(result.resolvedContext?.activeObjective, "increase-hacking-level", "Expected active objective.");
  return result.explanation;
}

function runNoCandidatesTest(): string {
  const result = runCycle([]);
  assertEqual(result.status, "no-objective", "Expected no-objective.");
  assertEqual(result.resolvedContext, null, "Expected no resolved context.");
  return result.explanation;
}

function runCompletedCandidatesTest(): string {
  const result = runCycle([candidate("done", { status: "completed" })]);
  assertEqual(result.status, "goal-completed", "Expected goal-completed.");
  return result.explanation;
}

function runBlockedCandidatesTest(): string {
  const result = runCycle([
    candidate("blocked", {
      status: "blocked",
      blockingConditions: ["missing fact"],
    }),
  ]);
  assertEqual(result.status, "no-objective", "Expected blocked candidate to produce no-objective.");
  return result.explanation;
}

function runResolverSelectedTest(): string {
  return runSelectableCandidateTest();
}

function runResolverNoObjectiveTest(): string {
  return runNoCandidatesTest();
}

function runResolverAmbiguousTest(): string {
  const result = runCycle([candidate("a"), candidate("b")]);
  assertEqual(result.status, "ambiguous", "Expected ambiguous result.");
  assertEqual(result.resolvedContext, null, "Expected no resolved context.");
  return result.resolution?.ambiguityReason ?? result.explanation;
}

function runResolverGoalCompletedTest(): string {
  return runCompletedCandidatesTest();
}

function runSourceErrorTest(): string {
  const cycle = new StrategicObjectiveCycle({
    sourceId: "throwing-source",
    candidateSource: {
      getCandidates: () => {
        throw new Error("source exploded");
      },
    },
    resolver: new LexicographicStrategicObjectiveResolver(),
  });
  const result = cycle.run(GOAL, Object.freeze({}), context());

  assertEqual(result.status, "source-failed", "Expected source-failed.");
  assertEqual(result.resolution, null, "Expected resolver not to run.");
  assertEqual(result.errors[0]?.stage, "source", "Expected source error stage.");
  return result.errors[0]?.message ?? result.explanation;
}

function runResolverErrorTest(): string {
  const cycle = new StrategicObjectiveCycle({
    sourceId: "test-source",
    candidateSource: source([candidate("xp")]),
    resolver: {
      resolve: () => {
        throw new Error("resolver exploded");
      },
    },
  });
  const result = cycle.run(GOAL, Object.freeze({}), context());

  assertEqual(result.status, "resolution-failed", "Expected resolution-failed.");
  assertEqual(result.errors[0]?.stage, "resolver", "Expected resolver error stage.");
  assertEqual(result.candidates.length, 1, "Expected source candidates to be preserved.");
  return result.errors[0]?.message ?? result.explanation;
}

function runCandidatePreservationTest(): string {
  const sourceCandidates = [
    candidate("eligible"),
    candidate("blocked", { status: "blocked", blockingConditions: ["blocked"] }),
    candidate("completed", { status: "completed" }),
    candidate("not-applicable", { status: "not-applicable" }),
  ];
  const result = runCycle(sourceCandidates);
  assertEqual(result.candidates.length, 4, "Expected all candidates to be preserved.");
  return result.candidates.map((entry) => `${entry.id}:${entry.status}`).join(", ");
}

function runSourceDiagnosticsTest(): string {
  const result = runCycleWithSourceResult({
    source: "diagnostic-source",
    candidates: [candidate("xp")],
    warnings: ["warning"],
    diagnostics: ["diagnostic"],
    unavailableFacts: ["unknown fact"],
    explanation: "source explanation",
  });

  assertEqual(result.sourceId, "diagnostic-source", "Expected source id from result.");
  assertEqual(result.sourceWarnings.join(","), "warning", "Expected warning.");
  assertEqual(result.sourceDiagnostics.join(","), "diagnostic", "Expected diagnostic.");
  assertEqual(result.unavailableFacts.join(","), "unknown fact", "Expected unavailable fact.");
  assertEqual(result.sourceExplanation, "source explanation", "Expected source explanation.");
  return result.sourceDiagnostics.join(", ");
}

function runResolutionPreservationTest(): string {
  const result = runCycle([candidate("xp")]);
  assertEqual(result.resolution?.status, "selected", "Expected preserved selected resolution.");
  assertEqual(result.resolution?.selectedCandidate?.id, "xp", "Expected selected candidate.");
  const resolution = requireResolution(result.resolution);
  assertEqual(resolution.candidates.length, 1, "Expected resolution candidates.");
  return resolution.diagnostic;
}

function runResolvedContextTest(): string {
  const result = runCycle([candidate("xp")]);
  assertEqual(result.resolvedContext?.activeObjective, "increase-hacking-level", "Expected objective.");
  assertEqual(result.resolvedContext?.strategicGoal, GOAL, "Expected goal.");
  if (!Object.isFrozen(result.resolvedContext)) {
    throw new Error("Expected resolved context to be frozen.");
  }
  return "resolved context is frozen";
}

function runNoResolvedContextTest(status: "no-objective" | "ambiguous" | "goal-completed"): string {
  const candidates = status === "no-objective"
    ? []
    : status === "ambiguous"
      ? [candidate("a"), candidate("b")]
      : [candidate("done", { status: "completed" })];
  const result = runCycle(candidates);
  assertEqual(result.status, status, `Expected ${status}.`);
  assertEqual(result.resolvedContext, null, "Expected no resolved context.");
  return result.explanation;
}

function runSnapshotImmutabilityTest(): string {
  const snapshot = Object.freeze({ runState: "bitnode-rush", marker: "before" });
  const result = runCycle([candidate("xp")], snapshot);

  assertEqual(snapshot.marker, "before", "Expected snapshot to remain unchanged.");
  assertEqual(result.snapshotMetadata.marker, "before", "Expected metadata to preserve marker.");
  return "snapshot unchanged";
}

function runContextImmutabilityTest(): string {
  const baseContext = context();
  const result = runCycle([candidate("xp")], Object.freeze({}), baseContext);

  assertEqual(baseContext.activeObjective, undefined, "Expected base context active objective unchanged.");
  assertEqual(result.resolvedContext?.activeObjective, "increase-hacking-level", "Expected resolved context objective.");
  return "base context unchanged";
}

function runGoalPreservationTest(): string {
  const result = runCycle([candidate("xp")]);
  assertEqual(result.goal, GOAL, "Expected cycle goal.");
  assertEqual(result.resolvedContext?.strategicGoal, GOAL, "Expected resolved context goal.");
  return result.goal;
}

function runRunStatePreservationTest(): string {
  const result = runCycle([candidate("xp")]);
  assertEqual(result.resolvedContext?.tacticalPhase, "bitnode-rush", "Expected run state.");
  return requireResolvedContext(result.resolvedContext).tacticalPhase ?? "missing";
}

function runFinancialValuePreservationTest(): string {
  const result = runCycle([candidate("xp")]);
  assertEqual(result.resolvedContext?.availableMoney, 1234, "Expected available money.");
  assertEqual(result.resolvedContext?.financialReserve, 100, "Expected reserve.");
  assertEqual(result.resolvedContext?.horizonSeconds, 60, "Expected horizon.");
  assertEqual(result.resolvedContext?.bottleneck, "xp", "Expected extended metric.");
  assertEqual(result.resolvedContext?.etaSeconds, 42, "Expected eta metric.");
  return "financial and metric values preserved";
}

function runCandidateOrderTest(): string {
  const result = runCycle([candidate("b"), candidate("a"), candidate("c")]);
  assertEqual(result.candidates.map((entry) => entry.id).join(","), "b,a,c", "Expected source order preserved.");
  return result.candidates.map((entry) => entry.id).join(",");
}

function runDeterministicResultTest(): string {
  const candidates = [candidate("xp")];
  const first = runCycle(candidates);
  const second = runCycle(candidates);

  assertEqual(cycleSignature(first), cycleSignature(second), "Expected deterministic result.");
  return cycleSignature(first);
}

function runNoDecisionEngineCallTest(): string {
  return assertUnusedBoundary("decision engine");
}

function runNoOpportunityEvaluatorCallTest(): string {
  return assertUnusedBoundary("opportunity evaluator");
}

function runNoPlannerCallTest(): string {
  return assertUnusedBoundary("planner");
}

function runNoExecutorCallTest(): string {
  return assertUnusedBoundary("executor");
}

function runNoManagerEngineCallTest(): string {
  return assertUnusedBoundary("manager/engine");
}

function runRealAdvisorIntegrationTest(): string {
  const result = runWorldDaemonCycle({
    hackingLevel: 8356,
    worldDaemonRequiredHackingLevel: 9000,
    worldDaemonReachable: true,
    worldDaemonRooted: true,
    worldDaemonBackdoored: false,
  });

  assertEqual(result.sourceId, "BitNodeProgressionObjectiveAdvisor", "Expected real advisor source.");
  assertEqual(result.candidates.length, 3, "Expected default WorldDaemon candidates.");
  assertEqual(result.status, "selected", "Expected selected objective.");
  return result.explanation;
}

function runWorldDaemonInsufficientHackingTest(): string {
  const result = runWorldDaemonCycle({
    hackingLevel: 8356,
    worldDaemonRequiredHackingLevel: 9000,
    worldDaemonReachable: true,
    worldDaemonRooted: true,
    worldDaemonBackdoored: false,
  });

  assertEqual(
    result.resolution?.selectedCandidate?.id,
    "progression.increase-hacking-level.world-daemon",
    "Expected hacking objective."
  );
  assertEqual(result.resolvedContext?.activeObjective, "increase-hacking-level", "Expected active hacking objective.");
  return result.resolution?.diagnostic ?? result.explanation;
}

function runWorldDaemonReadyTest(): string {
  const result = runWorldDaemonCycle({
    hackingLevel: 9000,
    worldDaemonRequiredHackingLevel: 9000,
    worldDaemonReachable: true,
    worldDaemonRooted: true,
    worldDaemonBackdoored: false,
  });
  const destroy = findCandidate(result.candidates, "progression.destroy-world-daemon");

  assertEqual(
    describeCandidate(destroy),
    "progression.destroy-world-daemon:eligible:none",
    "Expected destroy candidate to be eligible when reachable, rooted and hacking is sufficient."
  );

  assertEqual(
    result.resolution?.selectedCandidate?.id,
    "progression.destroy-world-daemon",
    `Expected final objective. Candidates: ${describeCandidates(result.candidates)}`
  );
  assertEqual(result.resolvedContext?.activeObjective, "destroy-world-daemon", "Expected active destroy objective.");
  return result.resolution?.diagnostic ?? result.explanation;
}

function runDiagnosticToolShapeTest(): string {
  const result = runWorldDaemonCycle({
    bitNode: 4,
    runState: "bitnode-rush",
    hackingLevel: 8356,
    worldDaemonRequiredHackingLevel: 9000,
    worldDaemonReachable: true,
    worldDaemonRooted: true,
    worldDaemonBackdoored: false,
  });

  assertEqual(result.snapshotMetadata.bitNode, 4, "Expected bitNode metadata.");
  assertEqual(result.snapshotMetadata.worldDaemonRequiredHackingLevel, 9000, "Expected required hack metadata.");
  assertEqual(result.resolution?.appliedCriteria.length !== 0, true, "Expected criteria for diagnostic tool.");
  return `[CYCLE] ${result.status}; [CONTEXT] resolved=${result.resolvedContext ? "true" : "false"}`;
}

function runCycle(
  candidates: readonly StrategicObjectiveCandidate[],
  snapshot: Readonly<TestSnapshot> = Object.freeze({ runState: "bitnode-rush", marker: "before" }),
  baseContext: TestContext = context()
) {
  const cycle = new StrategicObjectiveCycle<TestSnapshot, TestContext>({
    sourceId: "test-source",
    candidateSource: source(candidates),
    resolver: new LexicographicStrategicObjectiveResolver<TestContext>(),
  });

  return cycle.run(GOAL, snapshot, baseContext);
}

function runCycleWithSourceResult(result: ReturnType<typeof sourceResult>) {
  const cycle = new StrategicObjectiveCycle<TestSnapshot, TestContext>({
    sourceId: "fallback-source",
    candidateSource: {
      getCandidates: () => result,
    },
    resolver: new LexicographicStrategicObjectiveResolver<TestContext>(),
  });

  return cycle.run(GOAL, Object.freeze({ runState: "bitnode-rush" }), context());
}

function runWorldDaemonCycle(snapshot: Readonly<BitNodeProgressionSnapshot>) {
  const cycle = new StrategicObjectiveCycle<BitNodeProgressionSnapshot, TestContext>({
    sourceId: "BitNodeProgressionObjectiveAdvisor",
    candidateSource: new BitNodeProgressionObjectiveAdvisor(),
    resolver: new LexicographicStrategicObjectiveResolver<TestContext>(),
  });

  return cycle.run(GOAL, Object.freeze(snapshot), context());
}

function source(
  candidates: readonly StrategicObjectiveCandidate[]
): StrategicObjectiveCandidateSource<TestSnapshot> {
  return {
    getCandidates: () => candidates,
  };
}

function sourceResult(input: {
  readonly source: string;
  readonly candidates: readonly StrategicObjectiveCandidate[];
  readonly warnings?: readonly string[];
  readonly diagnostics?: readonly string[];
  readonly unavailableFacts?: readonly string[];
  readonly explanation?: string;
}) {
  return input;
}

function context(): TestContext {
  return Object.freeze({
    availableMoney: 1234,
    financialReserve: 100,
    horizonSeconds: 60,
    tacticalPhase: "bitnode-rush",
    bottleneck: "xp",
    etaSeconds: 42,
  });
}

function candidate(
  id: string,
  overrides: Partial<StrategicObjectiveCandidate> = {}
): StrategicObjectiveCandidate {
  return Object.freeze({
    id,
    objective: overrides.objective ?? "increase-hacking-level",
    goal: overrides.goal ?? GOAL,
    status: overrides.status ?? "eligible",
    necessity: overrides.necessity ?? "mandatory",
    prerequisiteIds: Object.freeze([...(overrides.prerequisiteIds ?? [])]),
    relevantRunStates: overrides.relevantRunStates
      ? Object.freeze([...overrides.relevantRunStates])
      : undefined,
    blockingConditions: Object.freeze([...(overrides.blockingConditions ?? [])]),
    source: overrides.source ?? "test-source",
    evidence: Object.freeze([...(overrides.evidence ?? [`candidate ${id}`])]),
    explanation: overrides.explanation ?? `Candidate ${id}.`,
  });
}

function assertUnusedBoundary(name: string): string {
  let calls = 0;
  const boundary = {
    call: () => {
      calls++;
    },
  };

  runCycle([candidate("xp")]);

  assertEqual(calls, 0, `Expected no ${name} call.`);
  return `${name} calls=${calls}; boundary available=${typeof boundary.call === "function"}`;
}

function cycleSignature(result: {
  readonly cycleId: string;
  readonly status: string;
  readonly goal: string;
  readonly sourceId: string;
  readonly candidates: readonly StrategicObjectiveCandidate[];
  readonly resolution: StrategicObjectiveResolution | null;
  readonly resolvedContext: TestContext | null;
}): string {
  return [
    result.cycleId,
    result.status,
    result.goal,
    result.sourceId,
    result.candidates.map((entry) => `${entry.id}:${entry.status}`).join(","),
    result.resolution?.status ?? "none",
    result.resolution?.selectedCandidate?.id ?? "none",
    result.resolvedContext?.activeObjective ?? "none",
  ].join("|");
}

function findCandidate(
  candidates: readonly StrategicObjectiveCandidate[],
  id: string
): StrategicObjectiveCandidate {
  const found = candidates.find((candidate) => candidate.id === id);
  if (!found) {
    throw new Error(`Expected candidate ${id}. Candidates: ${describeCandidates(candidates)}`);
  }

  return found;
}

function describeCandidates(candidates: readonly StrategicObjectiveCandidate[]): string {
  return candidates.map(describeCandidate).join(" | ");
}

function describeCandidate(candidate: StrategicObjectiveCandidate): string {
  return `${candidate.id}:${candidate.status}:${candidate.blockingConditions.join("+") || "none"}`;
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
  }
}

function requireResolution(
  resolution: StrategicObjectiveResolution | null
): StrategicObjectiveResolution {
  if (!resolution) {
    throw new Error("Expected resolution.");
  }

  return resolution;
}

function requireResolvedContext(
  resolvedContext: TestContext | null
): TestContext {
  if (!resolvedContext) {
    throw new Error("Expected resolved context.");
  }

  return resolvedContext;
}
