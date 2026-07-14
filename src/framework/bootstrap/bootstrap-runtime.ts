import type {
  BootstrapActionResult,
  BootstrapCapabilityId,
  BootstrapConfiguration,
  BootstrapCycleStatus,
  BootstrapHandoffExecutionResult,
  BootstrapHandoffReadinessResult,
  BootstrapIssue,
  BootstrapObservation,
} from "./bootstrap-model.js";
import type { BootstrapObservationSource } from "./bootstrap-observer.js";
import type { BootstrapPlanningResult } from "./bootstrap-planner.js";
import { BootstrapPlanner } from "./bootstrap-planner.js";
import type { BootstrapStage } from "./bootstrap-stage.js";
import type { BootstrapStageResolution } from "./bootstrap-stage-resolver.js";
import { BootstrapStageResolver } from "./bootstrap-stage-resolver.js";
import { BootstrapHandoffEvaluator } from "./bootstrap-handoff-evaluator.js";
import type { BootstrapActionExecutionService } from "./bootstrap-action-executor.js";

export interface BootstrapCycleResult {
  readonly id: string;
  readonly status: BootstrapCycleStatus;
  readonly observation: BootstrapObservation;
  readonly stageResolution: BootstrapStageResolution;
  readonly planningResult: BootstrapPlanningResult | null;
  readonly actionResults: readonly BootstrapActionResult[];
  readonly freshObservation: BootstrapObservation | null;
  readonly freshStageResolution: BootstrapStageResolution | null;
  readonly handoffReadiness: BootstrapHandoffReadinessResult | null;
  readonly handoffExecution: BootstrapHandoffExecutionResult | null;
  readonly improvedCapabilities: readonly BootstrapCapabilityId[];
  readonly warnings: readonly BootstrapIssue[];
  readonly errors: readonly BootstrapIssue[];
  readonly explanation: string;
}

export class BootstrapRuntime {
  constructor(
    private readonly observer: BootstrapObservationSource,
    private readonly stages: readonly BootstrapStage[],
    private readonly configuration: BootstrapConfiguration,
    private readonly executor: BootstrapActionExecutionService,
    private readonly stageResolver: BootstrapStageResolver = new BootstrapStageResolver(),
    private readonly planner: BootstrapPlanner = new BootstrapPlanner(),
    private readonly handoffEvaluator: BootstrapHandoffEvaluator = new BootstrapHandoffEvaluator(),
    private readonly now: () => number = () => Date.now()
  ) {}

  async runCycle(executeHandoff: boolean): Promise<BootstrapCycleResult> {
    try {
      return await this.runCycleSafely(executeHandoff);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const observation = this.observer.observe();
      const resolution = this.stageResolver.resolve(observation, this.stages);
      return cycleResult({
        id: createCycleId(observation, this.configuration),
        status: "failed",
        observation,
        stageResolution: resolution,
        planningResult: null,
        actionResults: [],
        freshObservation: null,
        freshStageResolution: null,
        handoffReadiness: null,
        handoffExecution: null,
        improvedCapabilities: [],
        warnings: observation.warnings,
        errors: [issue("bootstrap-cycle-failed", message)],
        explanation: `Bootstrap cycle failed unexpectedly: ${message}`,
      });
    }
  }

  private async runCycleSafely(executeHandoff: boolean): Promise<BootstrapCycleResult> {
    const observation = this.observer.observe();
    const id = createCycleId(observation, this.configuration);
    const stageResolution = this.stageResolver.resolve(observation, this.stages);

    if (capabilityAvailable(observation, "full-autopilot-active")) {
      return cycleResult({
        id,
        status: "handoff-completed",
        observation,
        stageResolution,
        planningResult: null,
        actionResults: [],
        freshObservation: null,
        freshStageResolution: null,
        handoffReadiness: null,
        handoffExecution: null,
        improvedCapabilities: [],
        warnings: observation.warnings,
        errors: observation.errors,
        explanation: "The full Autopilot is already active; Bootstrap terminates without planning or launching a duplicate.",
      });
    }

    if (stageResolution.status !== "selected") {
      const status = mapNonSelectedStatus(stageResolution, observation);
      return cycleResult({
        id,
        status,
        observation,
        stageResolution,
        planningResult: null,
        actionResults: [],
        freshObservation: null,
        freshStageResolution: null,
        handoffReadiness: null,
        handoffExecution: null,
        improvedCapabilities: [],
        warnings: observation.warnings,
        errors: [...observation.errors, ...stageResolution.errors],
        explanation: stageResolution.explanation,
      });
    }

    const planningResult = this.planner.plan(observation, stageResolution, this.configuration);
    if (planningResult.status === "invalid" || planningResult.status === "failed" || !planningResult.plan) {
      return cycleResult({
        id,
        status: planningResult.status === "invalid" ? "invalid" : "failed",
        observation,
        stageResolution,
        planningResult,
        actionResults: [],
        freshObservation: null,
        freshStageResolution: null,
        handoffReadiness: null,
        handoffExecution: null,
        improvedCapabilities: [],
        warnings: observation.warnings,
        errors: [...observation.errors, ...planningResult.errors],
        explanation: planningResult.explanation,
      });
    }

    const actionResults = await this.executor.executePlan(planningResult.plan);
    const failedActions = actionResults.filter((result) => result.status === "failed");
    const freshObservation = this.observer.observe();
    const freshStageResolution = this.stageResolver.resolve(freshObservation, this.stages);
    const improvedCapabilities = compareCapabilities(observation, freshObservation);
    const handoffReadiness = this.handoffEvaluator.evaluate(
      freshObservation,
      freshStageResolution,
      id,
      this.configuration,
      this.now()
    );

    if (failedActions.length > 0) {
      return cycleResult({
        id,
        status: "failed",
        observation,
        stageResolution,
        planningResult,
        actionResults,
        freshObservation,
        freshStageResolution,
        handoffReadiness,
        handoffExecution: null,
        improvedCapabilities,
        warnings: [...observation.warnings, ...freshObservation.warnings],
        errors: [
          ...observation.errors,
          ...freshObservation.errors,
          ...failedActions.map((result) => issue("bootstrap-action-failed", result.message, result.action.id)),
        ],
        explanation: `${failedActions.length} Bootstrap action(s) failed; handoff was not executed.`,
      });
    }

    if (handoffReadiness.alreadyActive) {
      return cycleResult({
        id,
        status: "handoff-completed",
        observation,
        stageResolution,
        planningResult,
        actionResults,
        freshObservation,
        freshStageResolution,
        handoffReadiness,
        handoffExecution: null,
        improvedCapabilities,
        warnings: [...observation.warnings, ...freshObservation.warnings],
        errors: [...observation.errors, ...freshObservation.errors],
        explanation: "The full Autopilot was already active; Bootstrap terminates without launching a duplicate.",
      });
    }

    if (handoffReadiness.status === "ready" && handoffReadiness.handoff) {
      if (!executeHandoff) {
        return cycleResult({
          id,
          status: "handoff-ready",
          observation,
          stageResolution,
          planningResult,
          actionResults,
          freshObservation,
          freshStageResolution,
          handoffReadiness,
          handoffExecution: null,
          improvedCapabilities,
          warnings: [...observation.warnings, ...freshObservation.warnings],
          errors: [...observation.errors, ...freshObservation.errors],
          explanation: "Bootstrap handoff is ready; execution was disabled for this cycle.",
        });
      }
      const handoffExecution = await this.executor.executeHandoff(
        handoffReadiness.handoff,
        () => this.observer.observe()
      );
      return cycleResult({
        id,
        status: handoffExecution.status === "completed" || handoffExecution.status === "already-active"
          ? "handoff-completed"
          : "failed",
        observation,
        stageResolution,
        planningResult,
        actionResults,
        freshObservation,
        freshStageResolution,
        handoffReadiness,
        handoffExecution,
        improvedCapabilities,
        warnings: [...observation.warnings, ...freshObservation.warnings],
        errors: [...observation.errors, ...freshObservation.errors, ...handoffExecution.errors],
        explanation: handoffExecution.explanation,
      });
    }

    return cycleResult({
      id,
      status: improvedCapabilities.length > 0 ? "progressed" : "waiting",
      observation,
      stageResolution,
      planningResult,
      actionResults,
      freshObservation,
      freshStageResolution,
      handoffReadiness,
      handoffExecution: null,
      improvedCapabilities,
      warnings: [...observation.warnings, ...freshObservation.warnings, ...handoffReadiness.warnings],
      errors: [...observation.errors, ...freshObservation.errors, ...handoffReadiness.blockers],
      explanation: improvedCapabilities.length > 0
        ? `Bootstrap improved ${improvedCapabilities.length} capability fact(s).`
        : `Bootstrap remains valid and waiting: ${handoffReadiness.explanation}`,
    });
  }
}

function capabilityAvailable(
  observation: BootstrapObservation,
  capability: BootstrapCapabilityId
): boolean {
  return observation.capabilities.some((entry) =>
    entry.capability === capability && entry.status === "available"
  );
}

function mapNonSelectedStatus(
  resolution: BootstrapStageResolution,
  observation: BootstrapObservation
): BootstrapCycleStatus {
  if (resolution.status === "invalid") return "invalid";
  if (resolution.status === "failed") return "failed";
  if (resolution.status === "completed"
    && observation.capabilities.some((entry) => entry.capability === "full-autopilot-active" && entry.status === "available")) {
    return "handoff-completed";
  }
  return resolution.status === "blocked" || resolution.status === "ambiguous" ? "blocked" : "waiting";
}

function compareCapabilities(
  before: BootstrapObservation,
  after: BootstrapObservation
): BootstrapCapabilityId[] {
  return after.capabilities
    .filter((current) => current.status === "available")
    .filter((current) => before.capabilities.find((entry) => entry.capability === current.capability)?.status !== "available")
    .map((current) => current.capability)
    .sort();
}

function createCycleId(
  observation: BootstrapObservation,
  configuration: BootstrapConfiguration
): string {
  const source = [
    observation.observedAt,
    observation.homeMaxRam ?? "unknown",
    observation.homeUsedRam ?? "unknown",
    configuration.homeReserve,
    configuration.autopilotScript,
    ...(observation.discoveredServers ?? []),
  ].join("|");
  return `bootstrap-cycle:${hashString(source)}`;
}

function cycleResult(value: BootstrapCycleResult): BootstrapCycleResult {
  return Object.freeze({
    ...value,
    actionResults: Object.freeze([...value.actionResults]),
    improvedCapabilities: Object.freeze([...value.improvedCapabilities].sort()),
    warnings: Object.freeze(sortIssues(value.warnings)),
    errors: Object.freeze(sortIssues(value.errors)),
  });
}

function sortIssues(values: readonly BootstrapIssue[]): BootstrapIssue[] {
  const unique = new Map<string, BootstrapIssue>();
  for (const value of values) unique.set([value.code, value.subject ?? "", value.message].join("|"), value);
  return [...unique.values()].sort((a, b) =>
    [a.code, a.subject ?? "", a.message].join("|")
      .localeCompare([b.code, b.subject ?? "", b.message].join("|"))
  );
}

function issue(code: string, message: string, subject?: string): BootstrapIssue {
  return Object.freeze({ code, message, subject });
}

function hashString(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
