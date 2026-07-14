import type {
  BootstrapCapabilityId,
  BootstrapOperationKind,
} from "./bootstrap-model.js";

export type BootstrapStageCompletionMode = "all" | "any";

export interface BootstrapStage {
  readonly id: string;
  readonly order: number;
  readonly requiredCapabilities: readonly BootstrapCapabilityId[];
  readonly completionCapabilities: readonly BootstrapCapabilityId[];
  readonly completionMode: BootstrapStageCompletionMode;
  readonly allowedOperations: readonly BootstrapOperationKind[];
  readonly maxRamBudget: number;
  readonly nextStageId: string | null;
  readonly canProduceHandoff: boolean;
  readonly explanation: string;
}

export function createDefaultBootstrapStages(): readonly BootstrapStage[] {
  return Object.freeze([
    stage({
      id: "minimal-observation",
      order: 10,
      requiredCapabilities: [],
      completionCapabilities: ["network-discovery-available"],
      allowedOperations: ["discover-network"],
      maxRamBudget: 0,
      nextStageId: "network-expansion",
      canProduceHandoff: false,
      explanation: "Establish the minimum observable Home and network facts.",
    }),
    stage({
      id: "network-expansion",
      order: 20,
      requiredCapabilities: ["network-discovery-available", "root-engine-available"],
      completionCapabilities: ["network-expansion-complete"],
      allowedOperations: ["root-available-servers"],
      maxRamBudget: 0,
      nextStageId: "lightweight-execution",
      canProduceHandoff: false,
      explanation: "Root only servers reachable with already available port-opening programs.",
    }),
    stage({
      id: "lightweight-execution",
      order: 30,
      requiredCapabilities: ["network-discovery-available", "lightweight-worker-launchable"],
      completionCapabilities: ["lightweight-execution-complete"],
      allowedOperations: ["deploy-lightweight-worker", "start-lightweight-worker"],
      maxRamBudget: 128,
      nextStageId: "autopilot-readiness",
      canProduceHandoff: false,
      explanation: "Fill available rooted hosts with the explicitly configured lightweight worker without selecting strategy.",
    }),
    stage({
      id: "autopilot-readiness",
      order: 40,
      requiredCapabilities: [
        "full-autopilot-script-available",
        "full-autopilot-dependencies-available",
      ],
      completionCapabilities: ["full-autopilot-ram-available"],
      allowedOperations: [],
      maxRamBudget: 0,
      nextStageId: "handoff",
      canProduceHandoff: false,
      explanation: "Wait until the complete Autopilot fits while preserving the Home reserve.",
    }),
    stage({
      id: "handoff",
      order: 50,
      requiredCapabilities: [
        "full-autopilot-script-available",
        "full-autopilot-dependencies-available",
        "full-autopilot-ram-available",
        "handoff-cleanup-ready",
      ],
      completionCapabilities: ["full-autopilot-active"],
      allowedOperations: ["stop-bootstrap-process", "prepare-handoff"],
      maxRamBudget: 0,
      nextStageId: null,
      canProduceHandoff: true,
      explanation: "Clean bootstrap-owned workers and perform the explicit one-way runtime handoff.",
    }),
  ]);
}

function stage(input: Omit<BootstrapStage, "completionMode">): BootstrapStage {
  return Object.freeze({
    ...input,
    requiredCapabilities: Object.freeze([...input.requiredCapabilities]),
    completionCapabilities: Object.freeze([...input.completionCapabilities]),
    completionMode: "all" as const,
    allowedOperations: Object.freeze([...input.allowedOperations]),
  });
}
