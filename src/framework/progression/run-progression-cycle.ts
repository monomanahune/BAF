import type { AccessProgramObservation } from "./access-program";

export type RunProgressionPhase =
  | "access-capability"
  | "faction-access"
  | "faction-reputation"
  | "augmentation-acquisition"
  | "reset-preparation"
  | "installation-and-restart"
  | "post-reset-recovery"
  | "final-bitnode-progression";

export interface RunProgressionObservation {
  readonly accessPrograms: AccessProgramObservation;
  readonly requiredPrograms: readonly string[];
  readonly relevantFactionsJoined: boolean;
  readonly relevantFactionInvited: boolean;
  readonly factionReputationSatisfied: boolean;
  readonly augmentationPortfolioSatisfied: boolean;
  readonly purchasedAugmentationCount: number;
  readonly resetReady: boolean;
  readonly productiveRuntime: boolean;
  readonly blockers: readonly string[];
}

export interface RunProgressionCycle {
  readonly longTermGoal: "complete-bitnode";
  readonly phase: RunProgressionPhase;
  readonly currentObjective: string;
  readonly nextAction: string;
  readonly blockers: readonly string[];
  readonly explanation: string;
}

export function resolveRunProgressionCycle(
  observation: RunProgressionObservation
): RunProgressionCycle {
  const missingPrograms = observation.requiredPrograms.filter(
    (program) => !observation.accessPrograms.ownedPrograms.includes(program)
  );

  if (missingPrograms.length > 0) {
    return cycle(
      "access-capability",
      "acquire-access-capabilities",
      `Acquire ${missingPrograms[0]}.`,
      observation.blockers,
      `Access capability precedes faction and final BitNode progression; missing ${missingPrograms.join(", ")}.`
    );
  }
  if (!observation.relevantFactionsJoined) {
    return cycle(
      "faction-access",
      "acquire-faction-access",
      observation.relevantFactionInvited ? "Join the relevant invited faction." : "Install the relevant faction-server backdoor.",
      observation.blockers,
      "A faction required by the explicit augmentation portfolio is not joined."
    );
  }
  if (!observation.factionReputationSatisfied) {
    return cycle(
      "faction-reputation",
      "increase-faction-reputation",
      "Perform supported faction work toward the explicit reputation target.",
      observation.blockers,
      "The explicit portfolio is blocked by faction reputation."
    );
  }
  if (!observation.augmentationPortfolioSatisfied) {
    return cycle(
      "augmentation-acquisition",
      "acquire-augmentation-portfolio",
      "Plan and purchase the exact explicit augmentation portfolio.",
      observation.blockers,
      "The configured augmentation portfolio is incomplete."
    );
  }
  if (observation.purchasedAugmentationCount > 0 && !observation.resetReady) {
    return cycle(
      "reset-preparation",
      "prepare-augmentation-reset",
      "Continue productive execution or satisfy reset blockers.",
      observation.blockers,
      "The portfolio is acquired but reset readiness is not yet satisfied."
    );
  }
  if (observation.resetReady) {
    return cycle(
      "installation-and-restart",
      "install-augmentations-and-restart",
      "Validate the restart entry and install queued augmentations.",
      observation.blockers,
      "The explicit reset assessment is ready-to-install."
    );
  }
  if (!observation.productiveRuntime) {
    return cycle(
      "post-reset-recovery",
      "recover-productive-runtime",
      "Resume Bootstrap and productive tactical execution.",
      observation.blockers,
      "Post-reset runtime is not yet productive."
    );
  }
  return cycle(
    "final-bitnode-progression",
    "advance-final-bitnode-progression",
    "Advance configured final BitNode milestones.",
    observation.blockers,
    "Repeatable configured progression phases are satisfied; Daedalus or WorldDaemon may now become relevant."
  );
}

function cycle(
  phase: RunProgressionPhase,
  currentObjective: string,
  nextAction: string,
  blockers: readonly string[],
  explanation: string
): RunProgressionCycle {
  return Object.freeze({
    longTermGoal: "complete-bitnode",
    phase,
    currentObjective,
    nextAction,
    blockers: Object.freeze([...blockers]),
    explanation,
  });
}
