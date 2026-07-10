import type { StrategicGoal } from "../strategy/strategic-decision";
import type {
  StrategicObjectiveCandidate,
  StrategicObjectiveCandidateSource,
} from "../strategy/strategic-objective";
import type { BitNodeProgressionSnapshot } from "./bitnode-progression-snapshot";
import {
  createDefaultBitNodeProgressionMilestones,
  type ProgressionMilestone,
} from "./progression-milestone";

const SOURCE = "BitNodeProgressionObjectiveAdvisor";

export class BitNodeProgressionObjectiveAdvisor
  implements StrategicObjectiveCandidateSource<BitNodeProgressionSnapshot> {
  private readonly milestones: readonly ProgressionMilestone[];

  constructor(milestones: readonly ProgressionMilestone[] = createDefaultBitNodeProgressionMilestones()) {
    this.milestones = Object.freeze([...milestones]);
  }

  getCandidates(
    goal: StrategicGoal,
    snapshot: Readonly<BitNodeProgressionSnapshot>
  ): readonly StrategicObjectiveCandidate[] {
    return Object.freeze(
      this.milestones.map((milestone) => createCandidate(goal, milestone, snapshot))
    );
  }
}

function createCandidate(
  goal: StrategicGoal,
  milestone: ProgressionMilestone,
  snapshot: Readonly<BitNodeProgressionSnapshot>
): StrategicObjectiveCandidate {
  if (!milestone.supportedGoals.includes(goal)) {
    return freezeCandidate({
      id: milestone.id,
      objective: milestone.objective,
      goal,
      status: "not-applicable",
      necessity: milestone.necessity,
      prerequisiteIds: milestone.prerequisiteIds,
      relevantRunStates: milestone.relevantRunStates,
      blockingConditions: [],
      source: SOURCE,
      evidence: [
        `requested goal: ${goal}`,
        `supported goals: ${milestone.supportedGoals.join(", ")}`,
      ],
      explanation: `Milestone ${milestone.id} does not apply to strategic goal ${goal}.`,
    });
  }

  const evaluation = milestone.evaluate(snapshot);
  return freezeCandidate({
    id: milestone.id,
    objective: milestone.objective,
    goal,
    status: evaluation.status,
    necessity: milestone.necessity,
    prerequisiteIds: milestone.prerequisiteIds,
    relevantRunStates: milestone.relevantRunStates,
    blockingConditions: evaluation.blockingConditions ?? [],
    source: SOURCE,
    evidence: evaluation.evidence,
    explanation: evaluation.explanation,
  });
}

function freezeCandidate(candidate: StrategicObjectiveCandidate): StrategicObjectiveCandidate {
  return Object.freeze({
    ...candidate,
    prerequisiteIds: Object.freeze([...candidate.prerequisiteIds]),
    relevantRunStates: candidate.relevantRunStates
      ? Object.freeze([...candidate.relevantRunStates])
      : undefined,
    blockingConditions: Object.freeze([...candidate.blockingConditions]),
    evidence: Object.freeze([...candidate.evidence]),
  });
}
