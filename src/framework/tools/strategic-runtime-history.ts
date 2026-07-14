import type { NS } from "@ns";
import {
  StrategicRuntimeDiagnosticRenderer,
  type StrategicRuntimeHistoryRenderView,
} from "../runtime-integration/strategic-runtime-diagnostic-renderer";
import {
  createDefaultStrategicRuntimeHistoryPolicy,
} from "../runtime-integration/strategic-runtime-history-model";
import { getStrategicRuntimeHistoryStore } from "../runtime-integration/strategic-runtime-history-singleton";
import { InMemoryStrategicRuntimeHistoryStore } from "../runtime-integration/strategic-runtime-history-store";
import type { StrategicRuntimeCycleRecord } from "../runtime-integration/strategic-runtime-model";
import { strategicRuntimeIssue } from "../runtime-integration/strategic-runtime-model";

export async function main(ns: NS): Promise<void> {
  const now = Date.now();
  const policy = createDefaultStrategicRuntimeHistoryPolicy({
    maxRecordCount: getNumberFlag(ns, "--max") ?? 50,
    retainNotDueRecords: getBooleanFlag(ns, "--retain-not-due"),
  });
  const store = getBooleanFlag(ns, "--synthetic")
    ? new InMemoryStrategicRuntimeHistoryStore(policy, () => now)
    : getStrategicRuntimeHistoryStore();

  if (getStringFlag(ns, "--clear") === "CONFIRM") {
    store.clear();
    ns.tprint("[HISTORY][TOOL] process-local history cleared for this tool instance.");
  }

  if (getBooleanFlag(ns, "--synthetic")) {
    appendSyntheticHistory(store, now);
  }

  const renderer = new StrategicRuntimeDiagnosticRenderer();
  const view = parseView(getStringFlag(ns, "--view"));
  const limit = getNumberFlag(ns, "--limit") ?? undefined;
  const snapshot = store.snapshot();

  for (const line of renderer.render(snapshot, {
    view,
    limit,
    status: parseStatus(getStringFlag(ns, "--status")),
    includeSizeEstimate: getBooleanFlag(ns, "--size"),
  })) {
    ns.tprint(line);
  }

  ns.tprint("[HISTORY][TOOL] mode=process-local; run with --synthetic to inspect deterministic sample records.");
}

function appendSyntheticHistory(
  store: InMemoryStrategicRuntimeHistoryStore,
  now: number
): void {
  store.append(record("synthetic-1", now - 20_000, "completed-without-decision", "due", "complete", null, null, null, false, false));
  store.append(record("synthetic-2", now - 10_000, "completed", "due", "complete", "increase-hacking-level", "decision-1", "opportunity-1", false, false));
  store.append(record("synthetic-3", now, "ambiguous", "due", "complete", "increase-hacking-level", null, null, true, false));
}

function record(
  id: string,
  attemptedAt: number,
  status: StrategicRuntimeCycleRecord["status"],
  scheduleStatus: StrategicRuntimeCycleRecord["scheduling"]["status"],
  inputStatus: NonNullable<StrategicRuntimeCycleRecord["input"]>["status"],
  objective: string | null,
  decisionId: string | null,
  opportunityId: string | null,
  ambiguous: boolean,
  failed: boolean
): StrategicRuntimeCycleRecord {
  return Object.freeze({
    id,
    attemptedAt,
    completedAt: attemptedAt + 5,
    durationMs: 5,
    scheduling: Object.freeze({
      status: scheduleStatus,
      evaluatedAt: attemptedAt,
      due: scheduleStatus === "due",
      nextEligibleAt: attemptedAt,
      waitMs: 0,
      retryDelayActive: false,
      explanation: "synthetic scheduling",
      errors: Object.freeze([]),
    }),
    input: Object.freeze({
      assembledAt: attemptedAt,
      status: inputStatus,
      goal: "complete-bitnode",
      progressionSnapshot: null,
      strategicContext: null,
      runState: "bitnode-rush",
      bottleneck: "finish-bitnode",
      infrastructureEnabled: true,
      augmentationObservationStatus: null,
      augmentationSnapshot: null,
      augmentationPortfolio: null,
      opportunityEvaluators: Object.freeze([]),
      readinessSnapshotSupplied: false,
      warnings: Object.freeze([]),
      errors: Object.freeze([]),
      explanation: "synthetic input",
    }),
    advisoryResult: Object.freeze({
      status: ambiguous ? "decision-unavailable" : decisionId ? "readiness-not-evaluated" : "decision-unavailable",
      goal: "complete-bitnode",
      stoppedAt: decisionId ? "readiness" : "decision",
      objectiveResult: Object.freeze({
        cycleId: `${id}:objective`,
        status: objective ? "selected" : "no-objective",
        goal: "complete-bitnode",
        sourceId: "synthetic",
        snapshotMetadata: Object.freeze({}),
        candidates: Object.freeze([]),
        sourceWarnings: Object.freeze([]),
        sourceDiagnostics: Object.freeze([]),
        unavailableFacts: Object.freeze([]),
        sourceExplanation: null,
        resolution: Object.freeze({
          goal: "complete-bitnode",
          status: objective ? "selected" : "no-objective",
          candidates: Object.freeze([]),
          eligibleCandidates: Object.freeze([]),
          remainingCandidates: Object.freeze([]),
          excludedCandidates: Object.freeze([]),
          selectedCandidate: null,
          selectedObjective: objective,
          candidateSnapshots: Object.freeze([]),
          appliedCriteria: Object.freeze([]),
          skippedCriteria: Object.freeze([]),
          ambiguityReason: ambiguous ? "synthetic ambiguity" : null,
          diagnostic: "synthetic objective",
          errors: Object.freeze([]),
        }),
        resolvedContext: null,
        errors: Object.freeze([]),
        explanation: "synthetic objective result",
      }),
      decisionResult: Object.freeze({
        cycleId: `${id}:decision`,
        status: ambiguous ? "ambiguous" : decisionId ? "selected" : failed ? "evaluation-failed" : "no-opportunity",
        context: Object.freeze({ availableMoney: 1, financialReserve: 0, horizonSeconds: 1, strategicGoal: "complete-bitnode", activeObjective: objective ?? undefined }),
        evaluatorResults: [],
        executableOpportunityCount: opportunityId ? 1 : 0,
        selectedDecision: decisionId && opportunityId ? Object.freeze({
          id: decisionId,
          cycleId: `${id}:decision`,
          kind: "investment",
          domain: "infrastructure",
          opportunityId,
          sourceOpportunity: Object.freeze({
            id: opportunityId,
            domain: "infrastructure",
            title: "synthetic opportunity",
            cost: 1,
            expectedValue: 1,
            horizonSeconds: 1,
            impact: Object.freeze({ ramGain: 1 }),
            reason: "synthetic",
          }),
          status: "recommended",
          priority: 0,
          cost: 1,
          expectedValue: 1,
          roi: 1,
          reserveRequired: 0,
          impact: Object.freeze({ ramGain: 1 }),
          reason: "synthetic",
          originalReason: "synthetic",
        }) : null,
        comparisonResult: null,
        diagnostic: "synthetic decision",
        ambiguityReasons: ambiguous ? ["synthetic ambiguity"] : [],
        errors: failed ? [{ evaluatorId: "synthetic", domain: "infrastructure" as const, message: "synthetic failure" }] : [],
      }),
      readinessResult: null,
      warnings: Object.freeze([]),
      errors: Object.freeze([]),
      explanation: "synthetic advisory",
    }),
    status,
    warnings: Object.freeze([]),
    errors: failed ? Object.freeze([strategicRuntimeIssue("synthetic-failure", "Synthetic failure.")]) : Object.freeze([]),
    explanation: "synthetic record",
  });
}

function parseView(value: string | null): StrategicRuntimeHistoryRenderView {
  if (value === "latest" || value === "details" || value === "transitions" || value === "failures") return value;
  return "summary";
}

function parseStatus(value: string | null): StrategicRuntimeCycleRecord["status"] | undefined {
  if (
    value === "not-due" ||
    value === "input-unavailable" ||
    value === "completed" ||
    value === "completed-without-decision" ||
    value === "ambiguous" ||
    value === "failed"
  ) {
    return value;
  }
  return undefined;
}

function getStringFlag(ns: NS, name: string): string | null {
  const prefix = `${name}=`;
  const raw = ns.args.map((arg) => String(arg)).find((arg) => arg.startsWith(prefix));
  return raw ? raw.slice(prefix.length) : null;
}

function getNumberFlag(ns: NS, name: string): number | null {
  const raw = getStringFlag(ns, name);
  const parsed = raw === null ? NaN : Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function getBooleanFlag(ns: NS, name: string): boolean {
  return ns.args.map((arg) => String(arg)).includes(name);
}
