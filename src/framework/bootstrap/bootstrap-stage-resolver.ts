import type {
  BootstrapCapabilityId,
  BootstrapIssue,
  BootstrapObservation,
} from "./bootstrap-model.js";
import type { BootstrapStage } from "./bootstrap-stage.js";

export type BootstrapStageResolutionStatus =
  | "selected"
  | "completed"
  | "blocked"
  | "ambiguous"
  | "invalid"
  | "failed";

export interface BootstrapStageBlocker {
  readonly stageId: string;
  readonly capability: BootstrapCapabilityId;
  readonly capabilityStatus: "unavailable" | "unknown" | "failed";
  readonly explanation: string;
}

export interface BootstrapStageResolution {
  readonly status: BootstrapStageResolutionStatus;
  readonly selectedStage: BootstrapStage | null;
  readonly completedStageIds: readonly string[];
  readonly activeOrder: number | null;
  readonly eligibleStageIds: readonly string[];
  readonly blockers: readonly BootstrapStageBlocker[];
  readonly errors: readonly BootstrapIssue[];
  readonly explanation: string;
}

export class BootstrapStageResolver {
  resolve(
    observation: BootstrapObservation,
    stages: readonly BootstrapStage[]
  ): BootstrapStageResolution {
    try {
      return resolveSafely(observation, stages);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return freezeResolution({
        status: "failed",
        selectedStage: null,
        completedStageIds: [],
        activeOrder: null,
        eligibleStageIds: [],
        blockers: [],
        errors: [issue("stage-resolution-failed", message)],
        explanation: `Bootstrap stage resolution failed unexpectedly: ${message}`,
      });
    }
  }
}

function resolveSafely(
  observation: BootstrapObservation,
  stages: readonly BootstrapStage[]
): BootstrapStageResolution {
  const validationErrors = validateStages(stages);
  if (validationErrors.length > 0) {
    return freezeResolution({
      status: "invalid",
      selectedStage: null,
      completedStageIds: [],
      activeOrder: null,
      eligibleStageIds: [],
      blockers: [],
      errors: validationErrors,
      explanation: `Bootstrap stage configuration is invalid: ${validationErrors[0]?.message ?? "unknown error"}`,
    });
  }

  const normalizedStages = [...stages].sort(compareStages);
  const completedStages = normalizedStages.filter((stage) => isStageCompleted(observation, stage));
  const incompleteStages = normalizedStages.filter((stage) => !completedStages.includes(stage));

  if (incompleteStages.length === 0) {
    return freezeResolution({
      status: "completed",
      selectedStage: null,
      completedStageIds: completedStages.map((stage) => stage.id),
      activeOrder: null,
      eligibleStageIds: [],
      blockers: [],
      errors: [],
      explanation: "Every configured Bootstrap stage is complete.",
    });
  }

  const activeOrder = incompleteStages[0]?.order ?? null;
  const activeStages = incompleteStages.filter((stage) => stage.order === activeOrder);
  const eligibleStages = activeStages.filter((stage) => requirementsSatisfied(observation, stage));
  const blockers = activeStages.flatMap((stage) => stageBlockers(observation, stage));

  if (eligibleStages.length > 1) {
    return freezeResolution({
      status: "ambiguous",
      selectedStage: null,
      completedStageIds: completedStages.map((stage) => stage.id),
      activeOrder,
      eligibleStageIds: eligibleStages.map((stage) => stage.id),
      blockers,
      errors: [],
      explanation: `Several equivalent stages at explicit order ${activeOrder} are eligible: ${eligibleStages.map((stage) => stage.id).sort().join(", ")}.`,
    });
  }

  if (eligibleStages.length === 0) {
    return freezeResolution({
      status: "blocked",
      selectedStage: null,
      completedStageIds: completedStages.map((stage) => stage.id),
      activeOrder,
      eligibleStageIds: [],
      blockers,
      errors: [],
      explanation: `The next explicit Bootstrap stage at order ${activeOrder} is blocked by required capabilities.`,
    });
  }

  const selectedStage = eligibleStages[0];
  return freezeResolution({
    status: "selected",
    selectedStage,
    completedStageIds: completedStages.map((stage) => stage.id),
    activeOrder,
    eligibleStageIds: [selectedStage.id],
    blockers,
    errors: [],
    explanation: `Selected Bootstrap stage ${selectedStage.id} at explicit order ${selectedStage.order}.`,
  });
}

function validateStages(stages: readonly BootstrapStage[]): BootstrapIssue[] {
  const errors: BootstrapIssue[] = [];
  if (stages.length === 0) {
    errors.push(issue("empty-stage-configuration", "At least one Bootstrap stage is required."));
    return errors;
  }

  const ids = new Set<string>();
  for (const stage of stages) {
    if (!stage.id || ids.has(stage.id)) {
      errors.push(issue("invalid-stage-id", `Stage id is empty or duplicated: ${stage.id || "<empty>"}.`, stage.id));
    }
    ids.add(stage.id);
    if (!Number.isInteger(stage.order) || stage.order < 0) {
      errors.push(issue("invalid-stage-order", `Stage ${stage.id} must declare a non-negative integer order.`, stage.id));
    }
    if (!Number.isFinite(stage.maxRamBudget) || stage.maxRamBudget < 0) {
      errors.push(issue("invalid-stage-budget", `Stage ${stage.id} has an invalid RAM budget.`, stage.id));
    }
    if (stage.completionCapabilities.length === 0) {
      errors.push(issue("missing-stage-completion", `Stage ${stage.id} must declare completion capabilities.`, stage.id));
    }
    if (new Set(stage.requiredCapabilities).size !== stage.requiredCapabilities.length
      || new Set(stage.completionCapabilities).size !== stage.completionCapabilities.length
      || new Set(stage.allowedOperations).size !== stage.allowedOperations.length) {
      errors.push(issue("duplicate-stage-field", `Stage ${stage.id} contains duplicate declarative fields.`, stage.id));
    }
  }
  for (const stage of stages) {
    if (stage.nextStageId !== null && !ids.has(stage.nextStageId)) {
      errors.push(issue("unknown-next-stage", `Stage ${stage.id} references unknown next stage ${stage.nextStageId}.`, stage.id));
    }
  }
  return errors.sort((a, b) => issueSignature(a).localeCompare(issueSignature(b)));
}

function isStageCompleted(
  observation: BootstrapObservation,
  stage: BootstrapStage
): boolean {
  const statuses = stage.completionCapabilities.map((capability) =>
    capabilityStatus(observation, capability) === "available"
  );
  return stage.completionMode === "any"
    ? statuses.some(Boolean)
    : statuses.every(Boolean);
}

function requirementsSatisfied(
  observation: BootstrapObservation,
  stage: BootstrapStage
): boolean {
  return stage.requiredCapabilities.every((capability) =>
    capabilityStatus(observation, capability) === "available"
  );
}

function stageBlockers(
  observation: BootstrapObservation,
  stage: BootstrapStage
): BootstrapStageBlocker[] {
  return stage.requiredCapabilities
    .map((capability): BootstrapStageBlocker | null => {
      const observed = observation.capabilities.find((entry) => entry.capability === capability);
      if (observed?.status === "available") return null;
      return Object.freeze({
        stageId: stage.id,
        capability,
        capabilityStatus: observed?.status ?? "unknown",
        explanation: observed?.explanation ?? `Capability ${capability} was not observed.`,
      });
    })
    .filter((blocker): blocker is BootstrapStageBlocker => blocker !== null)
    .sort((a, b) => `${a.stageId}|${a.capability}`.localeCompare(`${b.stageId}|${b.capability}`));
}

function capabilityStatus(
  observation: BootstrapObservation,
  capability: BootstrapCapabilityId
) {
  return observation.capabilities.find((entry) => entry.capability === capability)?.status ?? "unknown";
}

function compareStages(a: BootstrapStage, b: BootstrapStage): number {
  return a.order - b.order || a.id.localeCompare(b.id);
}

function freezeResolution(result: BootstrapStageResolution): BootstrapStageResolution {
  return Object.freeze({
    ...result,
    completedStageIds: Object.freeze([...result.completedStageIds].sort()),
    eligibleStageIds: Object.freeze([...result.eligibleStageIds].sort()),
    blockers: Object.freeze([...result.blockers]),
    errors: Object.freeze([...result.errors]),
  });
}

function issue(code: string, message: string, subject?: string): BootstrapIssue {
  return Object.freeze({ code, message, subject });
}

function issueSignature(value: BootstrapIssue): string {
  return [value.code, value.subject ?? "", value.message].join("|");
}
