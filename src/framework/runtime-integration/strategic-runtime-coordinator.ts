import { BitNodeProgressionObjectiveAdvisor } from "../progression/bitnode-progression-objective-advisor";
import type { BitNodeProgressionSnapshot } from "../progression/bitnode-progression-snapshot";
import { StrategicAdvisoryCycle } from "../strategy/strategic-advisory-cycle";
import { LexicographicStrategicComparisonPolicy } from "../strategy/strategic-comparison";
import { AdvisoryStrategicDecisionEngine } from "../strategy/strategic-decision-engine";
import type { StrategicEvaluationContext } from "../strategy/strategic-decision";
import { StrategicObjectiveCycle } from "../strategy/strategic-objective-cycle";
import { LexicographicStrategicObjectiveResolver } from "../strategy/strategic-objective-resolver";
import type { StrategicExecutionReadinessSnapshot } from "../strategy/strategic-execution-readiness";
import type {
  StrategicObjectiveCandidateSource,
} from "../strategy/strategic-objective";
import type {
  StrategicRuntimeConfiguration,
  StrategicRuntimeCycleRecord,
  StrategicRuntimeCycleStatus,
  StrategicRuntimeInputBundle,
  StrategicRuntimeState,
} from "./strategic-runtime-model";
import {
  createInitialStrategicRuntimeState,
  strategicRuntimeIssue,
} from "./strategic-runtime-model";
import { StrategicRuntimeInputAssembler } from "./strategic-runtime-input-assembler";
import { StrategicRuntimeScheduler } from "./strategic-runtime-scheduler";
import type { StrategicRuntimeDiagnosticsSink } from "./strategic-runtime-diagnostics";

export interface StrategicRuntimeCoordinatorCycleOptions {
  readonly runState: string | null;
  readonly bottleneck: string | null;
}

export class StrategicRuntimeCoordinator {
  private state: StrategicRuntimeState = createInitialStrategicRuntimeState();
  private running = false;

  constructor(
    private readonly configuration: StrategicRuntimeConfiguration,
    private readonly scheduler: StrategicRuntimeScheduler,
    private readonly assembler: StrategicRuntimeInputAssembler,
    private readonly diagnostics: StrategicRuntimeDiagnosticsSink,
    private readonly now: () => number = () => Date.now(),
    private readonly candidateSource: StrategicObjectiveCandidateSource<BitNodeProgressionSnapshot> =
      new BitNodeProgressionObjectiveAdvisor()
  ) {}

  getState(): StrategicRuntimeState {
    return this.state;
  }

  async runIfDue(options: StrategicRuntimeCoordinatorCycleOptions): Promise<StrategicRuntimeCycleRecord> {
    const startedAt = this.now();
    const scheduling = this.scheduler.evaluate(
      this.configuration.schedule,
      this.state,
      startedAt
    );

    if (this.running) {
      const record = createRecord({
        id: createRecordId("not-due", startedAt, this.state.lastCycleId),
        attemptedAt: startedAt,
        completedAt: startedAt,
        durationMs: 0,
        scheduling,
        input: null,
        advisoryResult: null,
        status: "not-due",
        warnings: [strategicRuntimeIssue("strategic-runtime-already-running", "A strategic runtime cycle is already running in this Autopilot process.")],
        errors: [],
        explanation: "Strategic runtime cycle skipped because a previous cycle is still running.",
      });
      this.diagnostics.record(record, this.state);
      return record;
    }

    if (!scheduling.due) {
      const record = createRecord({
        id: createRecordId("not-due", startedAt, this.state.lastCycleId),
        attemptedAt: startedAt,
        completedAt: startedAt,
        durationMs: 0,
        scheduling,
        input: null,
        advisoryResult: null,
        status: "not-due",
        warnings: [],
        errors: scheduling.errors,
        explanation: scheduling.explanation,
      });
      this.diagnostics.record(record, this.state);
      return record;
    }

    this.running = true;
    try {
      const input = this.assembler.assemble({
        assembledAt: startedAt,
        runState: options.runState,
        bottleneck: options.bottleneck,
      });

      if (!isInputUsable(input)) {
        const completedAt = this.now();
        const record = createRecord({
          id: createRecordId("input-unavailable", startedAt, input.goal),
          attemptedAt: startedAt,
          completedAt,
          durationMs: Math.max(0, completedAt - startedAt),
          scheduling,
          input,
          advisoryResult: null,
          status: "input-unavailable",
          warnings: input.warnings,
          errors: input.errors,
          explanation: input.explanation,
        });
        this.state = updateState(this.state, record, this.configuration.schedule.failureRetryDelayMs);
        this.diagnostics.record(record, this.state);
        return record;
      }

      const advisoryResult = new StrategicAdvisoryCycle<BitNodeProgressionSnapshot>().run({
        goal: input.goal,
        objectiveSnapshot: input.progressionSnapshot,
        objectiveBaseContext: input.strategicContext,
        objectiveCycle: new StrategicObjectiveCycle<BitNodeProgressionSnapshot>({
          sourceId: "BitNodeProgressionObjectiveAdvisor",
          candidateSource: this.candidateSource,
          resolver: new LexicographicStrategicObjectiveResolver(),
          snapshotMetadata: createProgressionSnapshotMetadata,
        }),
        decisionEngine: new AdvisoryStrategicDecisionEngine(new LexicographicStrategicComparisonPolicy()),
        opportunityEvaluators: input.opportunityEvaluators,
        readinessEvaluator: createForbiddenReadinessEvaluator(),
      });
      const status = mapAdvisoryStatus(advisoryResult);
      const completedAt = this.now();
      const record = createRecord({
        id: createRecordId(status, startedAt, advisoryResult.decisionResult?.cycleId ?? advisoryResult.objectiveResult?.cycleId ?? input.goal),
        attemptedAt: startedAt,
        completedAt,
        durationMs: Math.max(0, completedAt - startedAt),
        scheduling,
        input,
        advisoryResult,
        status,
        warnings: [
          ...input.warnings,
          ...advisoryResult.warnings.map((warning) => strategicRuntimeIssue("advisory-warning", warning)),
        ],
        errors: [
          ...input.errors,
          ...advisoryResult.errors.map((error) => strategicRuntimeIssue("advisory-error", error.message, error.stage)),
        ],
        explanation: advisoryResult.explanation,
      });
      this.state = updateState(this.state, record, this.configuration.schedule.failureRetryDelayMs);
      this.diagnostics.record(record, this.state);
      return record;
    } catch (error) {
      const completedAt = this.now();
      const message = error instanceof Error ? error.message : String(error);
      const record = createRecord({
        id: createRecordId("failed", startedAt, this.state.lastCycleId),
        attemptedAt: startedAt,
        completedAt,
        durationMs: Math.max(0, completedAt - startedAt),
        scheduling,
        input: null,
        advisoryResult: null,
        status: "failed",
        warnings: [],
        errors: [strategicRuntimeIssue("strategic-runtime-cycle-failed", message)],
        explanation: `Strategic runtime coordinator failed: ${message}`,
      });
      this.state = updateState(this.state, record, this.configuration.schedule.failureRetryDelayMs);
      this.diagnostics.record(record, this.state);
      return record;
    } finally {
      this.running = false;
    }
  }
}

function isInputUsable(
  input: StrategicRuntimeInputBundle
): input is StrategicRuntimeInputBundle & {
  goal: NonNullable<StrategicRuntimeInputBundle["goal"]>;
  progressionSnapshot: NonNullable<StrategicRuntimeInputBundle["progressionSnapshot"]>;
  strategicContext: NonNullable<StrategicRuntimeInputBundle["strategicContext"]>;
} {
  return (input.status === "complete" || input.status === "partial")
    && input.goal !== null
    && input.progressionSnapshot !== null
    && input.strategicContext !== null
    && input.opportunityEvaluators.length > 0;
}

function mapAdvisoryStatus(
  result: ReturnType<StrategicAdvisoryCycle<BitNodeProgressionSnapshot>["run"]>
): StrategicRuntimeCycleStatus {
  if (result.status === "cycle-failed") return "failed";
  if (result.objectiveResult?.status === "ambiguous" || result.decisionResult?.status === "ambiguous") return "ambiguous";
  if (result.status === "readiness-not-evaluated" && result.decisionResult?.selectedDecision) return "completed";
  if (result.status === "ready" || result.status === "not-ready") return "completed";
  return "completed-without-decision";
}

function updateState(
  previous: StrategicRuntimeState,
  record: StrategicRuntimeCycleRecord,
  failureRetryDelayMs: number
): StrategicRuntimeState {
  const failed = record.status === "failed" || record.status === "input-unavailable";
  const consecutiveFailures = failed ? previous.consecutiveFailures + 1 : 0;
  const lastSuccessAt = failed ? previous.lastSuccessAt : record.completedAt;

  return Object.freeze({
    lastAttemptAt: record.attemptedAt,
    lastSuccessAt,
    lastCycleId: record.id,
    lastStatus: record.status,
    consecutiveFailures,
    nextEligibleAt: failed ? record.completedAt + failureRetryDelayMs : null,
    lastRecord: record,
  });
}

function createForbiddenReadinessEvaluator() {
  return Object.freeze({
    evaluate: (
      _cycleResult: unknown,
      _snapshot: Readonly<StrategicExecutionReadinessSnapshot>
    ) => {
      throw new Error("Runtime integration v1 must not evaluate readiness automatically.");
    },
  });
}

function createProgressionSnapshotMetadata(
  snapshot: Readonly<BitNodeProgressionSnapshot>
): Record<string, string | number | boolean | null> {
  return {
    bitNode: snapshot.bitNode ?? null,
    runState: snapshot.runState ?? null,
    hackingLevel: snapshot.hackingLevel ?? null,
    worldDaemonReachable: snapshot.worldDaemonReachable ?? null,
    worldDaemonRequiredHackingLevel: snapshot.worldDaemonRequiredHackingLevel ?? null,
    worldDaemonRooted: snapshot.worldDaemonRooted ?? null,
    worldDaemonBackdoored: snapshot.worldDaemonBackdoored ?? null,
  };
}

function createRecord(input: StrategicRuntimeCycleRecord): StrategicRuntimeCycleRecord {
  return Object.freeze({
    ...input,
    warnings: Object.freeze([...input.warnings].sort(compareIssues)),
    errors: Object.freeze([...input.errors].sort(compareIssues)),
  });
}

function createRecordId(
  status: string,
  attemptedAt: number,
  source: unknown
): string {
  return `strategic-runtime:${sanitize(status)}:${attemptedAt}:${hashString(String(source ?? "none"))}`;
}

function compareIssues(a: { code: string; subject?: string; message: string }, b: { code: string; subject?: string; message: string }): number {
  return [a.code, a.subject ?? "", a.message].join("|")
    .localeCompare([b.code, b.subject ?? "", b.message].join("|"));
}

function sanitize(value: string): string {
  return value.replace(/[^a-zA-Z0-9:_-]/g, "-");
}

function hashString(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
