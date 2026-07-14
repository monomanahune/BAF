import type { StrategicDecision } from "../strategy/strategic-decision";
import { StrategicExecutionReadinessEvaluator } from "../strategy/strategic-execution-readiness";
import type { StrategicRuntimeCycleRecord, StrategicRuntimeIssue } from "./strategic-runtime-model";
import { strategicRuntimeIssue } from "./strategic-runtime-model";
import { StrategicRuntimeReadinessInputAssembler } from "./strategic-runtime-readiness-input-assembler";
import type {
  StrategicRuntimeReadinessConfiguration,
  StrategicRuntimeReadinessCoordinatorOptions,
  StrategicRuntimeReadinessRecord,
  StrategicRuntimeReadinessRecordStatus,
} from "./strategic-runtime-readiness-model";
import { selectedDecisionFromRuntimeRecord } from "./strategic-runtime-readiness-model";

export class StrategicRuntimeReadinessCoordinator {
  constructor(
    private readonly assembler: StrategicRuntimeReadinessInputAssembler,
    private readonly evaluator: StrategicExecutionReadinessEvaluator,
    private readonly configuration: StrategicRuntimeReadinessConfiguration,
    private readonly now: () => number = () => Date.now()
  ) {}

  evaluateIfApplicable(
    record: StrategicRuntimeCycleRecord,
    options: StrategicRuntimeReadinessCoordinatorOptions
  ): StrategicRuntimeReadinessRecord {
    const attemptedAt = this.now();
    const decision = selectedDecisionFromRuntimeRecord(record);

    if (!decision || !record.advisoryResult?.decisionResult) {
      return freezeRecord({
        id: createReadinessRecordId("not-applicable", record.id, attemptedAt, null),
        sourceRuntimeCycleId: record.id,
        advisoryCycleId: record.advisoryResult?.decisionResult?.cycleId ?? null,
        decisionCycleId: record.advisoryResult?.decisionResult?.cycleId ?? null,
        decisionId: null,
        opportunityId: null,
        domain: null,
        status: "not-applicable",
        attemptedAt,
        completedAt: attemptedAt,
        durationMs: 0,
        selectedDecision: null,
        assemblyResult: null,
        readinessResult: null,
        warnings: [],
        errors: [],
        explanation: "Runtime readiness was not applicable because the advisory record did not contain exactly one selected decision.",
      });
    }

    try {
      const assembly = this.assembler.assemble({
        record,
        decision,
        observedAt: attemptedAt,
        runState: options.runState,
      });

      if (assembly.status !== "complete" || !assembly.snapshot) {
        const completedAt = this.now();
        return freezeRecord({
          id: createReadinessRecordId(mapAssemblyStatus(assembly.status), record.id, attemptedAt, decision),
          sourceRuntimeCycleId: record.id,
          advisoryCycleId: assembly.advisoryCycleId,
          decisionCycleId: assembly.decisionCycleId,
          decisionId: assembly.decisionId,
          opportunityId: assembly.opportunityId,
          domain: assembly.domain,
          status: mapAssemblyStatus(assembly.status),
          attemptedAt,
          completedAt,
          durationMs: Math.max(0, completedAt - attemptedAt),
          selectedDecision: decision,
          assemblyResult: assembly,
          readinessResult: null,
          warnings: assembly.warnings,
          errors: assembly.errors,
          explanation: assembly.explanation,
        });
      }

      const readiness = this.evaluator.evaluate(
        record.advisoryResult.decisionResult,
        assembly.snapshot,
        {
          maxDecisionAgeMs: this.configuration.maximumDecisionAgeMs,
          evaluatedAt: attemptedAt,
        }
      );
      const completedAt = this.now();
      const status = mapReadinessStatus(readiness.status);

      return freezeRecord({
        id: createReadinessRecordId(status, record.id, attemptedAt, decision),
        sourceRuntimeCycleId: record.id,
        advisoryCycleId: assembly.advisoryCycleId,
        decisionCycleId: assembly.decisionCycleId,
        decisionId: decision.id,
        opportunityId: decision.opportunityId,
        domain: decision.domain,
        status,
        attemptedAt,
        completedAt,
        durationMs: Math.max(0, completedAt - attemptedAt),
        selectedDecision: decision,
        assemblyResult: assembly,
        readinessResult: readiness,
        warnings: [
          ...assembly.warnings,
          ...readiness.warnings.map((warning) => strategicRuntimeIssue("readiness-warning", warning)),
        ],
        errors: readiness.validationErrors.map((error) => strategicRuntimeIssue("readiness-validation-error", error.message, error.field)),
        explanation: readiness.explanation,
      });
    } catch (error) {
      const completedAt = this.now();
      const message = error instanceof Error ? error.message : String(error);
      return freezeRecord({
        id: createReadinessRecordId("failed", record.id, attemptedAt, decision),
        sourceRuntimeCycleId: record.id,
        advisoryCycleId: record.advisoryResult?.decisionResult?.cycleId ?? null,
        decisionCycleId: record.advisoryResult?.decisionResult?.cycleId ?? null,
        decisionId: decision.id,
        opportunityId: decision.opportunityId,
        domain: decision.domain,
        status: "failed",
        attemptedAt,
        completedAt,
        durationMs: Math.max(0, completedAt - attemptedAt),
        selectedDecision: decision,
        assemblyResult: null,
        readinessResult: null,
        warnings: [],
        errors: [strategicRuntimeIssue("runtime-readiness-failed", message)],
        explanation: `Runtime readiness coordinator failed: ${message}`,
      });
    }
  }
}

function mapAssemblyStatus(
  status: "partial" | "unavailable" | "stale" | "invalid" | "failed" | "complete"
): StrategicRuntimeReadinessRecordStatus {
  if (status === "partial" || status === "unavailable") return "input-unavailable";
  if (status === "stale") return "stale";
  if (status === "invalid") return "invalid";
  if (status === "failed") return "failed";
  return "failed";
}

function mapReadinessStatus(status: string): StrategicRuntimeReadinessRecordStatus {
  if (status === "ready") return "evaluated-ready";
  if (status === "waiting" || status === "blocked") return "evaluated-not-ready";
  if (status === "stale") return "stale";
  if (status === "invalid") return "invalid";
  return "failed";
}

function freezeRecord(input: StrategicRuntimeReadinessRecord): StrategicRuntimeReadinessRecord {
  return Object.freeze({
    ...input,
    warnings: Object.freeze([...input.warnings].sort(compareIssues)),
    errors: Object.freeze([...input.errors].sort(compareIssues)),
  });
}

function createReadinessRecordId(
  status: string,
  sourceRuntimeCycleId: string,
  attemptedAt: number,
  decision: StrategicDecision | null
): string {
  return `strategic-runtime-readiness:${sanitize(status)}:${attemptedAt}:${hashString(`${sourceRuntimeCycleId}|${decision?.id ?? "none"}|${decision?.opportunityId ?? "none"}`)}`;
}

function compareIssues(a: StrategicRuntimeIssue, b: StrategicRuntimeIssue): number {
  return `${a.code}|${a.subject ?? ""}|${a.message}`.localeCompare(`${b.code}|${b.subject ?? ""}|${b.message}`);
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
