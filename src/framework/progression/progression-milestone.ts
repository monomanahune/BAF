import type {
  StrategicGoal,
  StrategicObjective,
} from "../strategy/strategic-decision";
import type {
  StrategicObjectiveCandidateStatus,
  StrategicObjectiveNecessity,
} from "../strategy/strategic-objective";
import type { BitNodeProgressionSnapshot } from "./bitnode-progression-snapshot";

export interface ProgressionMilestoneEvaluation {
  readonly status: StrategicObjectiveCandidateStatus;
  readonly blockingConditions?: readonly string[];
  readonly evidence: readonly string[];
  readonly explanation: string;
}

export interface ProgressionMilestone {
  readonly id: string;
  readonly objective: StrategicObjective;
  readonly supportedGoals: readonly StrategicGoal[];
  readonly prerequisiteIds: readonly string[];
  readonly necessity: StrategicObjectiveNecessity;
  readonly relevantRunStates?: readonly string[];
  readonly evaluate: (
    snapshot: Readonly<BitNodeProgressionSnapshot>
  ) => ProgressionMilestoneEvaluation;
}

export interface HackingLevelMilestoneOptions extends CommonMilestoneOptions {
  readonly requiredHackingLevel?: number;
}

export interface FactionInvitationMilestoneOptions extends CommonMilestoneOptions {
  readonly faction: string;
  readonly requirementsKnown?: boolean;
}

export interface FactionReputationMilestoneOptions extends CommonMilestoneOptions {
  readonly faction: string;
  readonly requiredReputation: number;
}

export interface AugmentationMilestoneOptions extends CommonMilestoneOptions {
  readonly targetAugmentations: readonly string[];
}

export interface ResetPreparationMilestoneOptions extends CommonMilestoneOptions {
  readonly requiresQueuedAugmentations?: boolean;
}

export interface ReachWorldDaemonMilestoneOptions extends CommonMilestoneOptions {
  readonly requiredHackingLevel?: number;
}

export type DestroyWorldDaemonMilestoneOptions = CommonMilestoneOptions;

interface CommonMilestoneOptions {
  readonly id?: string;
  readonly supportedGoals?: readonly StrategicGoal[];
  readonly prerequisiteIds?: readonly string[];
  readonly necessity?: StrategicObjectiveNecessity;
  readonly relevantRunStates?: readonly string[];
}

const BITNODE_GOALS: readonly StrategicGoal[] = [
  "complete-bitnode",
  "reach-world-daemon",
];

export function createHackingLevelMilestone(
  options: HackingLevelMilestoneOptions
): ProgressionMilestone {
  const configuredRequiredHackingLevel = options.requiredHackingLevel;

  return createMilestone({
    ...options,
    id: options.id ?? `progression.increase-hacking-level.${configuredRequiredHackingLevel ?? "world-daemon"}`,
    objective: "increase-hacking-level",
    necessity: options.necessity ?? "mandatory",
    evaluate: (snapshot) => {
      const requiredHackingLevel = configuredRequiredHackingLevel
        ?? snapshot.worldDaemonRequiredHackingLevel;

      if (requiredHackingLevel === undefined) {
        return {
          status: "blocked",
          blockingConditions: ["Required hacking level is unknown."],
          evidence: ["required hacking level: unknown"],
          explanation: "Cannot verify hacking progress because the required hacking level is unknown.",
        };
      }

      const evidence = [`required hacking level: ${requiredHackingLevel}`];

      if (snapshot.hackingLevel === undefined) {
        return {
          status: "blocked",
          blockingConditions: ["Current hacking level is unknown."],
          evidence: [...evidence, "current hacking level: unknown"],
          explanation: `Cannot verify hacking progress toward level ${requiredHackingLevel}.`,
        };
      }

      const current = snapshot.hackingLevel;
      const status = current >= requiredHackingLevel ? "completed" : "eligible";
      return {
        status,
        evidence: [...evidence, `current hacking level: ${current}`],
        explanation: status === "completed"
          ? `Hacking level ${current} satisfies required level ${requiredHackingLevel}.`
          : `Increase hacking level from ${current} to ${requiredHackingLevel}.`,
      };
    },
  });
}

export function createFactionInvitationMilestone(
  options: FactionInvitationMilestoneOptions
): ProgressionMilestone {
  const faction = options.faction;

  return createMilestone({
    ...options,
    id: options.id ?? `progression.acquire-faction-invitation.${slug(faction)}`,
    objective: "acquire-faction-invitation",
    necessity: options.necessity ?? "progression",
    evaluate: (snapshot) => {
      const evidence = [`target faction: ${faction}`];

      if (!options.requirementsKnown) {
        return {
          status: "blocked",
          blockingConditions: [`Invitation requirements for ${faction} are unknown.`],
          evidence,
          explanation: `Cannot verify how to obtain a ${faction} invitation.`,
        };
      }

      if (!snapshot.joinedFactions) {
        return unknown("joined factions", evidence);
      }

      if (!snapshot.availableFactionInvitations) {
        return unknown("available faction invitations", evidence);
      }

      if (snapshot.joinedFactions.includes(faction)) {
        return {
          status: "completed",
          evidence: [...evidence, `${faction} is already joined`],
          explanation: `${faction} is already joined, so its invitation objective is complete.`,
        };
      }

      if (snapshot.availableFactionInvitations.includes(faction)) {
        return {
          status: "completed",
          evidence: [...evidence, `${faction} invitation is available`],
          explanation: `${faction} invitation is already available.`,
        };
      }

      return {
        status: "eligible",
        evidence: [...evidence, `${faction} not joined`, `${faction} invitation absent`],
        explanation: `Acquire an invitation for ${faction}.`,
      };
    },
  });
}

export function createFactionReputationMilestone(
  options: FactionReputationMilestoneOptions
): ProgressionMilestone {
  const faction = options.faction;
  const requiredReputation = options.requiredReputation;

  return createMilestone({
    ...options,
    id: options.id ?? `progression.increase-faction-reputation.${slug(faction)}`,
    objective: "increase-faction-reputation",
    necessity: options.necessity ?? "progression",
    evaluate: (snapshot) => {
      const evidence = [
        `target faction: ${faction}`,
        `required reputation: ${requiredReputation}`,
      ];

      if (snapshot.joinedFactions && !snapshot.joinedFactions.includes(faction)) {
        return {
          status: "blocked",
          blockingConditions: [`Faction ${faction} is not joined.`],
          evidence,
          explanation: `Cannot gain ${faction} reputation until the faction is joined.`,
        };
      }

      if (!snapshot.factionReputation) {
        return unknown("faction reputation", evidence);
      }

      const current = snapshot.factionReputation[faction];
      if (current === undefined) {
        return unknown(`reputation for ${faction}`, evidence);
      }

      const status = current >= requiredReputation ? "completed" : "eligible";
      return {
        status,
        evidence: [...evidence, `current reputation: ${current}`],
        explanation: status === "completed"
          ? `${faction} reputation ${current} satisfies ${requiredReputation}.`
          : `Increase ${faction} reputation from ${current} to ${requiredReputation}.`,
      };
    },
  });
}

export function createAugmentationMilestone(
  options: AugmentationMilestoneOptions
): ProgressionMilestone {
  const targetAugmentations = [...options.targetAugmentations].sort();

  return createMilestone({
    ...options,
    id: options.id ?? "progression.acquire-augmentations",
    objective: "acquire-augmentations",
    necessity: options.necessity ?? "progression",
    evaluate: (snapshot) => {
      const evidence = [`target augmentations: ${targetAugmentations.join(", ")}`];

      if (!snapshot.ownedAugmentations) {
        return unknown("owned augmentations", evidence);
      }

      if (!snapshot.queuedAugmentations) {
        return unknown("queued augmentations", evidence);
      }

      const acquired = new Set([
        ...snapshot.ownedAugmentations,
        ...snapshot.queuedAugmentations,
      ]);
      const missing = targetAugmentations.filter((augmentation) => !acquired.has(augmentation));
      const queued = targetAugmentations.filter((augmentation) =>
        snapshot.queuedAugmentations?.includes(augmentation)
      );

      if (missing.length === 0) {
        return {
          status: "completed",
          evidence: [
            ...evidence,
            `queued target augmentations: ${queued.join(", ") || "none"}`,
          ],
          explanation: "All target augmentations are owned or queued for installation.",
        };
      }

      return {
        status: "eligible",
        evidence: [...evidence, `missing augmentations: ${missing.join(", ")}`],
        explanation: `Acquire missing target augmentations: ${missing.join(", ")}.`,
      };
    },
  });
}

export function createResetPreparationMilestone(
  options: ResetPreparationMilestoneOptions = {}
): ProgressionMilestone {
  return createMilestone({
    ...options,
    id: options.id ?? "progression.prepare-augmentation-reset",
    objective: "prepare-augmentation-reset",
    necessity: options.necessity ?? "supporting",
    evaluate: (snapshot) => {
      const evidence = [`reset ready: ${formatUnknown(snapshot.resetReady)}`];

      if (snapshot.resetReady === undefined) {
        return unknown("reset readiness", evidence);
      }

      if (snapshot.resetReady) {
        return {
          status: "completed",
          evidence,
          explanation: "Augmentation reset preparation criteria are satisfied.",
        };
      }

      if (options.requiresQueuedAugmentations !== false) {
        if (!snapshot.queuedAugmentations) {
          return unknown("queued augmentations", evidence);
        }

        if (snapshot.queuedAugmentations.length === 0) {
          return {
            status: "blocked",
            blockingConditions: ["No queued augmentations were observed."],
            evidence: [...evidence, "queued augmentations: none"],
            explanation: "Reset preparation requires queued augmentations.",
          };
        }
      }

      return {
        status: "eligible",
        evidence,
        explanation: "Prepare the run for an augmentation reset according to explicit criteria.",
      };
    },
  });
}

export function createReachWorldDaemonMilestone(
  options: ReachWorldDaemonMilestoneOptions = {}
): ProgressionMilestone {
  return createMilestone({
    ...options,
    id: options.id ?? "progression.reach-world-daemon",
    objective: "reach-world-daemon",
    necessity: options.necessity ?? "progression",
    evaluate: (snapshot) => {
      const evidence = [`WorldDaemon reachable: ${formatUnknown(snapshot.worldDaemonReachable)}`];

      if (snapshot.worldDaemonReachable === undefined) {
        return unknown("WorldDaemon reachability", evidence);
      }

      if (snapshot.worldDaemonReachable) {
        return {
          status: "completed",
          evidence,
          explanation: "WorldDaemon is reachable.",
        };
      }

      if (
        options.requiredHackingLevel !== undefined &&
        (snapshot.hackingLevel === undefined || snapshot.hackingLevel < options.requiredHackingLevel)
      ) {
        return {
          status: "blocked",
          blockingConditions: [
            snapshot.hackingLevel === undefined
              ? "Current hacking level is unknown."
              : `Hacking level ${snapshot.hackingLevel} is below ${options.requiredHackingLevel}.`,
          ],
          evidence: [
            ...evidence,
            `required hacking level: ${options.requiredHackingLevel}`,
            `current hacking level: ${formatUnknown(snapshot.hackingLevel)}`,
          ],
          explanation: "WorldDaemon is not reachable and hacking progress is still required.",
        };
      }

      return {
        status: "eligible",
        evidence,
        explanation: "Reach WorldDaemon.",
      };
    },
  });
}

export function createDestroyWorldDaemonMilestone(
  options: DestroyWorldDaemonMilestoneOptions = {}
): ProgressionMilestone {
  return createMilestone({
    ...options,
    id: options.id ?? "progression.destroy-world-daemon",
    objective: "destroy-world-daemon",
    necessity: options.necessity ?? "mandatory",
    evaluate: (snapshot) => {
      const requiredHackingLevel = snapshot.worldDaemonRequiredHackingLevel;
      const currentHackingLevel = snapshot.hackingLevel;
      const hackingRequirementSatisfied = requiredHackingLevel !== undefined &&
        currentHackingLevel !== undefined &&
        currentHackingLevel >= requiredHackingLevel;
      const evidence = [
        `WorldDaemon destroyed: ${formatUnknown(snapshot.worldDaemonDestroyed)}`,
        `WorldDaemon reachable: ${formatUnknown(snapshot.worldDaemonReachable)}`,
        `WorldDaemon rooted: ${formatUnknown(snapshot.worldDaemonRooted)}`,
        `WorldDaemon required hacking level: ${formatUnknown(requiredHackingLevel)}`,
        `current hacking level: ${formatUnknown(currentHackingLevel)}`,
        `hacking requirement satisfied: ${formatUnknown(hackingRequirementSatisfied)}`,
        `WorldDaemon backdoored: ${formatUnknown(snapshot.worldDaemonBackdoored)}`,
      ];

      if (snapshot.worldDaemonDestroyed === true) {
        return {
          status: "completed",
          evidence,
          explanation: "The BitNode completion objective is already observable as completed.",
        };
      }

      if (snapshot.worldDaemonBackdoored === true) {
        return {
          status: "completed",
          evidence,
          explanation: "WorldDaemon backdoor is already observed; the final destruction action appears to have been performed.",
        };
      }

      const blockingConditions: string[] = [];

      if (snapshot.worldDaemonReachable === undefined) {
        blockingConditions.push("WorldDaemon reachability is unknown.");
      } else if (!snapshot.worldDaemonReachable) {
        blockingConditions.push("WorldDaemon is not reachable.");
      }

      if (snapshot.worldDaemonRooted === undefined) {
        blockingConditions.push("WorldDaemon root access is unknown.");
      } else if (!snapshot.worldDaemonRooted) {
        blockingConditions.push("WorldDaemon is not rooted.");
      }

      if (requiredHackingLevel === undefined) {
        blockingConditions.push("WorldDaemon required hacking level is unknown.");
      } else if (currentHackingLevel === undefined) {
        blockingConditions.push("Current hacking level is unknown.");
      } else if (currentHackingLevel < requiredHackingLevel) {
        blockingConditions.push(
          `Current hacking level ${currentHackingLevel} is below required hacking level ${requiredHackingLevel}.`
        );
      }

      if (blockingConditions.length > 0) {
        return {
          status: "blocked",
          blockingConditions,
          evidence,
          explanation: blockingConditions.join(" "),
        };
      }

      return {
        status: "eligible",
        evidence,
        explanation: "WorldDaemon is reachable and rooted, and the hacking requirement is satisfied; the final backdoor action can complete the BitNode.",
      };
    },
  });
}

export function createDefaultBitNodeProgressionMilestones(): readonly ProgressionMilestone[] {
  const hackingMilestoneId = "progression.increase-hacking-level.world-daemon";
  const reachMilestoneId = "progression.reach-world-daemon";

  return Object.freeze([
    createHackingLevelMilestone({
      id: hackingMilestoneId,
      supportedGoals: BITNODE_GOALS,
      relevantRunStates: ["early", "daedalus-rush", "bitnode-rush"],
    }),
    createReachWorldDaemonMilestone({
      id: reachMilestoneId,
      supportedGoals: BITNODE_GOALS,
      relevantRunStates: ["bitnode-rush"],
    }),
    createDestroyWorldDaemonMilestone({
      supportedGoals: ["complete-bitnode"],
      prerequisiteIds: [reachMilestoneId, hackingMilestoneId],
      relevantRunStates: ["bitnode-rush"],
    }),
  ]);
}

function createMilestone(
  input: Omit<ProgressionMilestone, "supportedGoals" | "prerequisiteIds"> & {
    readonly supportedGoals?: readonly StrategicGoal[];
    readonly prerequisiteIds?: readonly string[];
  }
): ProgressionMilestone {
  return Object.freeze({
    id: input.id,
    objective: input.objective,
    supportedGoals: Object.freeze([...(input.supportedGoals ?? BITNODE_GOALS)]),
    prerequisiteIds: Object.freeze([...(input.prerequisiteIds ?? [])]),
    necessity: input.necessity,
    relevantRunStates: input.relevantRunStates
      ? Object.freeze([...input.relevantRunStates])
      : undefined,
    evaluate: input.evaluate,
  });
}

function unknown(
  fact: string,
  evidence: readonly string[]
): ProgressionMilestoneEvaluation {
  return {
    status: "blocked",
    blockingConditions: [`Required information is unknown: ${fact}.`],
    evidence: [...evidence, `${fact}: unknown`],
    explanation: `Cannot evaluate this milestone because ${fact} is unknown.`,
  };
}

function blocked(
  condition: string,
  evidence: readonly string[]
): ProgressionMilestoneEvaluation {
  return {
    status: "blocked",
    blockingConditions: [condition],
    evidence,
    explanation: condition,
  };
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function formatUnknown(value: boolean | number | undefined): string {
  return value === undefined ? "unknown" : String(value);
}
