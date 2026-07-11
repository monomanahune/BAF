import type { NS } from "@ns";
import type { StrategicGoal } from "../strategy/strategic-decision";
import type { StrategicObjectiveCandidate } from "../strategy/strategic-objective";
import { LexicographicStrategicObjectiveResolver } from "../strategy/strategic-objective-resolver";
import type { BitNodeProgressionSnapshot } from "../progression/bitnode-progression-snapshot";
import { BitNodeProgressionObjectiveAdvisor } from "../progression/bitnode-progression-objective-advisor";
import {
  createAugmentationMilestone,
  createDestroyWorldDaemonMilestone,
  createFactionInvitationMilestone,
  createFactionReputationMilestone,
  createHackingLevelMilestone,
  createReachWorldDaemonMilestone,
  createResetPreparationMilestone,
  type ProgressionMilestone,
} from "../progression/progression-milestone";

type TestCase = {
  name: string;
  run: () => string;
};

const GOAL: StrategicGoal = "complete-bitnode";

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "minimal empty snapshot", run: runMinimalEmptySnapshotTest },
    { name: "default WorldDaemon threshold from snapshot", run: runDefaultWorldDaemonThresholdTest },
    { name: "default WorldDaemon threshold unknown", run: runDefaultWorldDaemonThresholdUnknownTest },
    { name: "unsupported strategic goal", run: runUnsupportedGoalTest },
    { name: "hacking level below threshold", run: runHackingBelowThresholdTest },
    { name: "hacking level equal threshold", run: runHackingEqualThresholdTest },
    { name: "hacking level above threshold", run: runHackingAboveThresholdTest },
    { name: "faction not joined and invitation absent", run: runFactionInvitationMissingTest },
    { name: "faction invitation already available", run: runFactionInvitationAvailableTest },
    { name: "faction already joined", run: runFactionAlreadyJoinedTest },
    { name: "faction reputation below threshold", run: runReputationBelowThresholdTest },
    { name: "faction reputation sufficient", run: runReputationSufficientTest },
    { name: "target augmentation missing", run: runAugmentationMissingTest },
    { name: "target augmentation owned", run: runAugmentationOwnedTest },
    { name: "target augmentation queued", run: runAugmentationQueuedTest },
    { name: "reset not ready", run: runResetNotReadyTest },
    { name: "reset ready", run: runResetReadyTest },
    { name: "WorldDaemon not reachable", run: runWorldDaemonNotReachableTest },
    { name: "WorldDaemon reachable", run: runWorldDaemonReachableTest },
    { name: "WorldDaemon not rooted", run: runWorldDaemonNotRootedTest },
    { name: "WorldDaemon already rooted", run: runWorldDaemonRootedTest },
    { name: "WorldDaemon reachable with insufficient hacking", run: runWorldDaemonReachableWithInsufficientHackingTest },
    { name: "WorldDaemon not reachable with sufficient hacking", run: runWorldDaemonNotReachableWithSufficientHackingTest },
    { name: "WorldDaemon eligible with backdoor false", run: runWorldDaemonEligibleWithBackdoorFalseTest },
    { name: "WorldDaemon backdoored observed", run: runWorldDaemonBackdooredObservedTest },
    { name: "reach has no hacking prerequisite", run: runReachHasNoHackingPrerequisiteTest },
    { name: "destroy depends on reach and hacking", run: runDestroyDependsOnParallelMilestonesTest },
    { name: "current snapshot selects hacking", run: runCurrentSnapshotSelectsHackingTest },
    { name: "sufficient hacking selects destroy", run: runSufficientHackingSelectsDestroyTest },
    { name: "final objective completed", run: runFinalObjectiveCompletedTest },
    { name: "required information unknown", run: runUnknownInformationTest },
    { name: "candidate blocked by prerequisite", run: runBlockedByPrerequisiteTest },
    { name: "explicit prerequisite chain", run: runPrerequisiteChainTest },
    { name: "stable candidate order", run: runStableOrderTest },
    { name: "identical snapshots produce identical results", run: runIdenticalSnapshotTest },
    { name: "advisor does not select", run: runAdvisorDoesNotSelectTest },
    { name: "advisor does not produce opportunities", run: runNoOpportunityTest },
    { name: "advisor calls no runtime component", run: runNoRuntimeCallTest },
    { name: "advisor to resolver integration", run: runAdvisorToResolverIntegrationTest },
    { name: "completed and blocked candidates preserved", run: runDiagnosticPreservationTest },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      const reason = test.run();
      ns.tprint(`[TEST][PASS] bitnode-progression-objective-advisor: ${test.name} | ${reason}`);
    } catch (error) {
      failures++;
      const message = error instanceof Error ? error.message : String(error);
      ns.tprint(`[TEST][FAIL] bitnode-progression-objective-advisor: ${test.name} | ${message}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} BitNode progression objective advisor test(s) failed.`);
  }

  ns.tprint(`[TEST] BitNode progression objective advisor: ${tests.length}/${tests.length} PASS.`);
}

function runMinimalEmptySnapshotTest(): string {
  const candidate = onlyCandidate(
    candidates([hackingMilestone()], {})
  );

  assertCandidate(candidate, "blocked", "increase-hacking-level");
  assertIncludes(candidate.blockingConditions, "Current hacking level is unknown", "Expected unknown hacking blocker.");
  return candidate.explanation;
}

function runDefaultWorldDaemonThresholdTest(): string {
  const candidate = find(
    new BitNodeProgressionObjectiveAdvisor().getCandidates(GOAL, {
      hackingLevel: 8246,
      worldDaemonRequiredHackingLevel: 9000,
      worldDaemonReachable: true,
      worldDaemonRooted: true,
      worldDaemonBackdoored: false,
    }),
    "progression.increase-hacking-level.world-daemon"
  );

  assertCandidate(candidate, "eligible", "increase-hacking-level");
  assertIncludes(candidate.evidence, "required hacking level: 9000", "Expected observed WorldDaemon threshold.");
  return candidate.explanation;
}

function runDefaultWorldDaemonThresholdUnknownTest(): string {
  const candidate = find(
    new BitNodeProgressionObjectiveAdvisor().getCandidates(GOAL, {
      hackingLevel: 8246,
      worldDaemonReachable: true,
    }),
    "progression.increase-hacking-level.world-daemon"
  );

  assertCandidate(candidate, "blocked", "increase-hacking-level");
  assertIncludes(candidate.blockingConditions, "Required hacking level is unknown", "Expected unknown threshold blocker.");
  return candidate.explanation;
}

function runUnsupportedGoalTest(): string {
  const candidate = onlyCandidate(
    candidates([hackingMilestone()], { hackingLevel: 1 }, "maximize-augmentations")
  );

  assertCandidate(candidate, "not-applicable", "increase-hacking-level");
  return candidate.explanation;
}

function runHackingBelowThresholdTest(): string {
  const candidate = onlyCandidate(candidates([hackingMilestone()], { hackingLevel: 99 }));
  assertCandidate(candidate, "eligible", "increase-hacking-level");
  return candidate.explanation;
}

function runHackingEqualThresholdTest(): string {
  const candidate = onlyCandidate(candidates([hackingMilestone()], { hackingLevel: 100 }));
  assertCandidate(candidate, "completed", "increase-hacking-level");
  return candidate.explanation;
}

function runHackingAboveThresholdTest(): string {
  const candidate = onlyCandidate(candidates([hackingMilestone()], { hackingLevel: 101 }));
  assertCandidate(candidate, "completed", "increase-hacking-level");
  return candidate.explanation;
}

function runFactionInvitationMissingTest(): string {
  const candidate = onlyCandidate(candidates([invitationMilestone()], {
    joinedFactions: [],
    availableFactionInvitations: [],
  }));
  assertCandidate(candidate, "eligible", "acquire-faction-invitation");
  return candidate.explanation;
}

function runFactionInvitationAvailableTest(): string {
  const candidate = onlyCandidate(candidates([invitationMilestone()], {
    joinedFactions: [],
    availableFactionInvitations: ["Daedalus"],
  }));
  assertCandidate(candidate, "completed", "acquire-faction-invitation");
  return candidate.explanation;
}

function runFactionAlreadyJoinedTest(): string {
  const candidate = onlyCandidate(candidates([invitationMilestone()], {
    joinedFactions: ["Daedalus"],
    availableFactionInvitations: [],
  }));
  assertCandidate(candidate, "completed", "acquire-faction-invitation");
  return candidate.explanation;
}

function runReputationBelowThresholdTest(): string {
  const candidate = onlyCandidate(candidates([reputationMilestone()], {
    joinedFactions: ["Daedalus"],
    factionReputation: { Daedalus: 4999 },
  }));
  assertCandidate(candidate, "eligible", "increase-faction-reputation");
  return candidate.explanation;
}

function runReputationSufficientTest(): string {
  const candidate = onlyCandidate(candidates([reputationMilestone()], {
    joinedFactions: ["Daedalus"],
    factionReputation: { Daedalus: 5000 },
  }));
  assertCandidate(candidate, "completed", "increase-faction-reputation");
  return candidate.explanation;
}

function runAugmentationMissingTest(): string {
  const candidate = onlyCandidate(candidates([augmentationMilestone()], {
    ownedAugmentations: [],
    queuedAugmentations: [],
  }));
  assertCandidate(candidate, "eligible", "acquire-augmentations");
  assertIncludes(candidate.evidence, "missing augmentations", "Expected missing augmentation evidence.");
  return candidate.explanation;
}

function runAugmentationOwnedTest(): string {
  const candidate = onlyCandidate(candidates([augmentationMilestone()], {
    ownedAugmentations: ["The Red Pill"],
    queuedAugmentations: [],
  }));
  assertCandidate(candidate, "completed", "acquire-augmentations");
  return candidate.explanation;
}

function runAugmentationQueuedTest(): string {
  const candidate = onlyCandidate(candidates([augmentationMilestone()], {
    ownedAugmentations: [],
    queuedAugmentations: ["The Red Pill"],
  }));
  assertCandidate(candidate, "completed", "acquire-augmentations");
  assertIncludes(candidate.evidence, "queued target augmentations", "Expected queued augmentation evidence.");
  return candidate.explanation;
}

function runResetNotReadyTest(): string {
  const candidate = onlyCandidate(candidates([resetMilestone()], {
    resetReady: false,
    queuedAugmentations: ["The Red Pill"],
  }));
  assertCandidate(candidate, "eligible", "prepare-augmentation-reset");
  return candidate.explanation;
}

function runResetReadyTest(): string {
  const candidate = onlyCandidate(candidates([resetMilestone()], {
    resetReady: true,
    queuedAugmentations: ["The Red Pill"],
  }));
  assertCandidate(candidate, "completed", "prepare-augmentation-reset");
  return candidate.explanation;
}

function runWorldDaemonNotReachableTest(): string {
  const candidate = onlyCandidate(candidates([reachWorldDaemonMilestone()], {
    hackingLevel: 100,
    worldDaemonReachable: false,
  }));
  assertCandidate(candidate, "eligible", "reach-world-daemon");
  return candidate.explanation;
}

function runWorldDaemonReachableTest(): string {
  const candidate = onlyCandidate(candidates([reachWorldDaemonMilestone()], {
    hackingLevel: 100,
    worldDaemonReachable: true,
  }));
  assertCandidate(candidate, "completed", "reach-world-daemon");
  return candidate.explanation;
}

function runWorldDaemonNotRootedTest(): string {
  const candidate = onlyCandidate(candidates([destroyWorldDaemonMilestone()], {
    hackingLevel: 100,
    worldDaemonReachable: true,
    worldDaemonRequiredHackingLevel: 100,
    worldDaemonRooted: false,
    worldDaemonBackdoored: false,
  }));
  assertCandidate(candidate, "blocked", "destroy-world-daemon");
  assertIncludes(candidate.blockingConditions, "not rooted", "Expected root blocker.");
  return candidate.explanation;
}

function runWorldDaemonRootedTest(): string {
  const candidate = onlyCandidate(candidates([destroyWorldDaemonMilestone()], {
    hackingLevel: 100,
    worldDaemonReachable: true,
    worldDaemonRequiredHackingLevel: 100,
    worldDaemonRooted: true,
    worldDaemonBackdoored: false,
  }));
  assertCandidate(candidate, "eligible", "destroy-world-daemon");
  return candidate.explanation;
}

function runWorldDaemonReachableWithInsufficientHackingTest(): string {
  const result = new BitNodeProgressionObjectiveAdvisor().getCandidates(GOAL, {
    hackingLevel: 8356,
    worldDaemonRequiredHackingLevel: 9000,
    worldDaemonReachable: true,
    worldDaemonRooted: true,
    worldDaemonBackdoored: false,
  });
  const hacking = find(result, "progression.increase-hacking-level.world-daemon");
  const reach = find(result, "progression.reach-world-daemon");
  const destroy = find(result, "progression.destroy-world-daemon");

  assertCandidate(hacking, "eligible", "increase-hacking-level");
  assertCandidate(reach, "completed", "reach-world-daemon");
  assertCandidate(destroy, "blocked", "destroy-world-daemon");
  assertIncludes(
    destroy.blockingConditions,
    "Current hacking level 8356 is below required hacking level 9000.",
    "Expected precise hacking blocker."
  );
  assertNotIncludes(destroy.blockingConditions, "backdoored", "Backdoor false must not block destruction.");
  return destroy.blockingConditions.join("; ");
}

function runWorldDaemonNotReachableWithSufficientHackingTest(): string {
  const destroy = find(new BitNodeProgressionObjectiveAdvisor().getCandidates(GOAL, {
    hackingLevel: 9000,
    worldDaemonRequiredHackingLevel: 9000,
    worldDaemonReachable: false,
    worldDaemonRooted: true,
    worldDaemonBackdoored: false,
  }), "progression.destroy-world-daemon");

  assertCandidate(destroy, "blocked", "destroy-world-daemon");
  assertIncludes(destroy.blockingConditions, "WorldDaemon is not reachable.", "Expected reachability blocker.");
  return destroy.blockingConditions.join("; ");
}

function runWorldDaemonEligibleWithBackdoorFalseTest(): string {
  const destroy = find(new BitNodeProgressionObjectiveAdvisor().getCandidates(GOAL, {
    hackingLevel: 9000,
    worldDaemonRequiredHackingLevel: 9000,
    worldDaemonReachable: true,
    worldDaemonRooted: true,
    worldDaemonBackdoored: false,
  }), "progression.destroy-world-daemon");

  assertCandidate(destroy, "eligible", "destroy-world-daemon");
  assertNotIncludes(destroy.blockingConditions, "backdoored", "Backdoor false must be normal before final action.");
  return destroy.explanation;
}

function runWorldDaemonBackdooredObservedTest(): string {
  const destroy = find(new BitNodeProgressionObjectiveAdvisor().getCandidates(GOAL, {
    hackingLevel: 9000,
    worldDaemonRequiredHackingLevel: 9000,
    worldDaemonReachable: true,
    worldDaemonRooted: true,
    worldDaemonBackdoored: true,
  }), "progression.destroy-world-daemon");

  assertCandidate(destroy, "completed", "destroy-world-daemon");
  assertIncludes(destroy.evidence, "WorldDaemon backdoored: true", "Expected explicit backdoor evidence.");
  return destroy.explanation;
}

function runReachHasNoHackingPrerequisiteTest(): string {
  const reach = find(new BitNodeProgressionObjectiveAdvisor().getCandidates(GOAL, {
    hackingLevel: 8356,
    worldDaemonRequiredHackingLevel: 9000,
    worldDaemonReachable: true,
  }), "progression.reach-world-daemon");

  assertEqual(reach.prerequisiteIds.length, 0, "Expected reach milestone to have no hacking prerequisite.");
  assertCandidate(reach, "completed", "reach-world-daemon");
  return "reach-world-daemon has no prerequisite";
}

function runDestroyDependsOnParallelMilestonesTest(): string {
  const destroy = find(new BitNodeProgressionObjectiveAdvisor().getCandidates(GOAL, {
    hackingLevel: 8356,
    worldDaemonRequiredHackingLevel: 9000,
    worldDaemonReachable: true,
    worldDaemonRooted: true,
    worldDaemonBackdoored: false,
  }), "progression.destroy-world-daemon");

  assertEqual(
    destroy.prerequisiteIds.join(","),
    "progression.reach-world-daemon,progression.increase-hacking-level.world-daemon",
    "Expected destroy to depend on reach and hacking milestones."
  );
  return destroy.prerequisiteIds.join(" + ");
}

function runCurrentSnapshotSelectsHackingTest(): string {
  const result = new LexicographicStrategicObjectiveResolver().resolve(
    GOAL,
    { availableMoney: 0, financialReserve: 0, horizonSeconds: 0, tacticalPhase: "bitnode-rush" },
    new BitNodeProgressionObjectiveAdvisor().getCandidates(GOAL, {
      hackingLevel: 8356,
      worldDaemonRequiredHackingLevel: 9000,
      worldDaemonReachable: true,
      worldDaemonRooted: true,
      worldDaemonBackdoored: false,
    })
  );

  assertEqual(result.status, "selected", "Expected resolver to select a current objective.");
  assertEqual(
    result.selectedCandidate?.id,
    "progression.increase-hacking-level.world-daemon",
    "Expected hacking milestone to be selected before destruction."
  );
  return result.diagnostic;
}

function runSufficientHackingSelectsDestroyTest(): string {
  const result = new LexicographicStrategicObjectiveResolver().resolve(
    GOAL,
    { availableMoney: 0, financialReserve: 0, horizonSeconds: 0, tacticalPhase: "bitnode-rush" },
    new BitNodeProgressionObjectiveAdvisor().getCandidates(GOAL, {
      hackingLevel: 9000,
      worldDaemonRequiredHackingLevel: 9000,
      worldDaemonReachable: true,
      worldDaemonRooted: true,
      worldDaemonBackdoored: false,
    })
  );

  assertEqual(result.status, "selected", "Expected resolver to select destroy objective.");
  assertEqual(
    result.selectedCandidate?.id,
    "progression.destroy-world-daemon",
    "Expected destroy milestone when reach and hacking are complete."
  );
  return result.diagnostic;
}

function runFinalObjectiveCompletedTest(): string {
  const candidate = onlyCandidate(candidates([destroyWorldDaemonMilestone()], {
    hackingLevel: 100,
    worldDaemonDestroyed: true,
    worldDaemonReachable: true,
    worldDaemonRequiredHackingLevel: 100,
    worldDaemonRooted: true,
    worldDaemonBackdoored: true,
  }));
  assertCandidate(candidate, "completed", "destroy-world-daemon");
  return candidate.explanation;
}

function runUnknownInformationTest(): string {
  const candidate = onlyCandidate(candidates([reputationMilestone()], {
    joinedFactions: ["Daedalus"],
  }));
  assertCandidate(candidate, "blocked", "increase-faction-reputation");
  assertIncludes(candidate.blockingConditions, "unknown", "Expected unknown information blocker.");
  return candidate.explanation;
}

function runBlockedByPrerequisiteTest(): string {
  const candidate = onlyCandidate(candidates([
    createDestroyWorldDaemonMilestone({
      id: "destroy",
      prerequisiteIds: ["hack", "reach"],
    }),
  ], {
    hackingLevel: 99,
    worldDaemonRequiredHackingLevel: 100,
    worldDaemonReachable: true,
    worldDaemonRooted: true,
    worldDaemonBackdoored: false,
  }));
  assertCandidate(candidate, "blocked", "destroy-world-daemon");
  assertEqual(candidate.prerequisiteIds.join(","), "hack,reach", "Expected explicit prerequisite ids.");
  return candidate.blockingConditions.join("; ");
}

function runPrerequisiteChainTest(): string {
  const result = candidates([
    createHackingLevelMilestone({ id: "hack", requiredHackingLevel: 100 }),
    createReachWorldDaemonMilestone({ id: "reach" }),
    createDestroyWorldDaemonMilestone({ id: "destroy", prerequisiteIds: ["reach", "hack"] }),
  ], {
    hackingLevel: 99,
    worldDaemonRequiredHackingLevel: 100,
    worldDaemonReachable: false,
    worldDaemonRooted: false,
    worldDaemonBackdoored: false,
  });

  assertEqual(find(result, "reach").prerequisiteIds.join(","), "", "Expected reach to have no hacking prerequisite.");
  assertEqual(find(result, "destroy").prerequisiteIds.join(","), "reach,hack", "Expected destroy prerequisites.");
  return result.map((candidate) => `${candidate.id}<-${candidate.prerequisiteIds.join("+") || "none"}`).join(" | ");
}

function runStableOrderTest(): string {
  const result = candidates([
    createHackingLevelMilestone({ id: "first", requiredHackingLevel: 100 }),
    createReachWorldDaemonMilestone({ id: "second" }),
    createDestroyWorldDaemonMilestone({ id: "third" }),
  ], {
    hackingLevel: 99,
    worldDaemonRequiredHackingLevel: 100,
    worldDaemonReachable: false,
    worldDaemonRooted: false,
    worldDaemonBackdoored: false,
  });

  assertEqual(result.map((candidate) => candidate.id).join(","), "first,second,third", "Expected declared milestone order.");
  return "declared milestone order preserved";
}

function runIdenticalSnapshotTest(): string {
  const milestones = [hackingMilestone(), reachWorldDaemonMilestone()];
  const snapshot = { hackingLevel: 99, worldDaemonReachable: false };
  const first = candidates(milestones, snapshot);
  const second = candidates(milestones, { ...snapshot });

  assertEqual(candidateSignature(first), candidateSignature(second), "Expected deterministic candidates.");
  return candidateSignature(first);
}

function runAdvisorDoesNotSelectTest(): string {
  const result = candidates([hackingMilestone()], { hackingLevel: 99 });
  const candidate = onlyCandidate(result) as StrategicObjectiveCandidate & {
    selectedObjective?: unknown;
  };

  assertEqual(candidate.selectedObjective, undefined, "Expected no selected objective on candidate.");
  return "advisor returned candidates only";
}

function runNoOpportunityTest(): string {
  const candidate = onlyCandidate(candidates([hackingMilestone()], { hackingLevel: 99 })) as
    StrategicObjectiveCandidate & { domain?: unknown; cost?: unknown; title?: unknown };

  assertEqual(candidate.domain, undefined, "Expected no StrategicOpportunity domain.");
  assertEqual(candidate.cost, undefined, "Expected no StrategicOpportunity cost.");
  assertEqual(candidate.title, undefined, "Expected no StrategicOpportunity title.");
  return "no opportunity fields produced";
}

function runNoRuntimeCallTest(): string {
  const advisor = new BitNodeProgressionObjectiveAdvisor([hackingMilestone()]) as
    BitNodeProgressionObjectiveAdvisor & {
      execute?: unknown;
      runEngine?: unknown;
      purchase?: unknown;
      workForFaction?: unknown;
    };

  advisor.getCandidates(GOAL, { hackingLevel: 99 });

  assertEqual(advisor.execute, undefined, "Expected no executor API.");
  assertEqual(advisor.runEngine, undefined, "Expected no engine API.");
  assertEqual(advisor.purchase, undefined, "Expected no purchase API.");
  assertEqual(advisor.workForFaction, undefined, "Expected no faction work API.");
  return "advisor exposes no execution surface";
}

function runAdvisorToResolverIntegrationTest(): string {
  const advisor = new BitNodeProgressionObjectiveAdvisor([
    createHackingLevelMilestone({ id: "hack", requiredHackingLevel: 100 }),
    createReachWorldDaemonMilestone({ id: "reach" }),
  ]);
  const result = new LexicographicStrategicObjectiveResolver().resolve(
    GOAL,
    { availableMoney: 0, financialReserve: 0, horizonSeconds: 0, tacticalPhase: "bitnode-rush" },
    advisor.getCandidates(GOAL, { hackingLevel: 99, worldDaemonRequiredHackingLevel: 100, worldDaemonReachable: false })
  );

  assertEqual(result.status, "selected", "Expected resolver to select an advisor-produced candidate.");
  assertEqual(result.selectedCandidate?.id, "hack", "Expected hacking prerequisite to be selected.");
  return result.diagnostic;
}

function runDiagnosticPreservationTest(): string {
  const result = candidates([
    createHackingLevelMilestone({ id: "completed", requiredHackingLevel: 100 }),
    createDestroyWorldDaemonMilestone({ id: "blocked" }),
  ], {
    hackingLevel: 100,
    worldDaemonReachable: true,
    worldDaemonRequiredHackingLevel: 100,
    worldDaemonRooted: false,
    worldDaemonBackdoored: false,
  });

  assertEqual(find(result, "completed").status, "completed", "Expected completed candidate to remain visible.");
  assertEqual(find(result, "blocked").status, "blocked", "Expected blocked candidate to remain visible.");
  return result.map((candidate) => `${candidate.id}:${candidate.status}`).join(", ");
}

function candidates(
  milestones: readonly ProgressionMilestone[],
  snapshot: BitNodeProgressionSnapshot,
  goal: StrategicGoal = GOAL
): readonly StrategicObjectiveCandidate[] {
  return new BitNodeProgressionObjectiveAdvisor(milestones).getCandidates(goal, snapshot);
}

function hackingMilestone(): ProgressionMilestone {
  return createHackingLevelMilestone({
    id: "hack",
    requiredHackingLevel: 100,
  });
}

function invitationMilestone(): ProgressionMilestone {
  return createFactionInvitationMilestone({
    id: "invite-daedalus",
    faction: "Daedalus",
    requirementsKnown: true,
  });
}

function reputationMilestone(): ProgressionMilestone {
  return createFactionReputationMilestone({
    id: "rep-daedalus",
    faction: "Daedalus",
    requiredReputation: 5000,
    prerequisiteIds: ["invite-daedalus"],
  });
}

function augmentationMilestone(): ProgressionMilestone {
  return createAugmentationMilestone({
    id: "augment-red-pill",
    targetAugmentations: ["The Red Pill"],
    prerequisiteIds: ["rep-daedalus"],
  });
}

function resetMilestone(): ProgressionMilestone {
  return createResetPreparationMilestone({
    id: "prepare-reset",
    prerequisiteIds: ["augment-red-pill"],
  });
}

function reachWorldDaemonMilestone(): ProgressionMilestone {
  return createReachWorldDaemonMilestone({
    id: "reach-wd",
  });
}

function destroyWorldDaemonMilestone(): ProgressionMilestone {
  return createDestroyWorldDaemonMilestone({
    id: "destroy-wd",
    prerequisiteIds: ["reach-wd"],
  });
}

function onlyCandidate(
  result: readonly StrategicObjectiveCandidate[]
): StrategicObjectiveCandidate {
  assertEqual(result.length, 1, "Expected exactly one candidate.");
  return result[0];
}

function find(
  result: readonly StrategicObjectiveCandidate[],
  id: string
): StrategicObjectiveCandidate {
  const candidate = result.find((entry) => entry.id === id);
  if (!candidate) {
    throw new Error(`Expected candidate ${id}.`);
  }

  return candidate;
}

function assertCandidate(
  candidate: StrategicObjectiveCandidate,
  status: StrategicObjectiveCandidate["status"],
  objective: StrategicObjectiveCandidate["objective"]
): void {
  assertEqual(candidate.status, status, `Expected candidate status ${status}.`);
  assertEqual(candidate.objective, objective, `Expected objective ${objective}.`);
}

function assertIncludes(
  values: readonly string[],
  fragment: string,
  message: string
): void {
  if (!values.some((value) => value.includes(fragment))) {
    throw new Error(`${message} Values: ${values.join(" | ")}`);
  }
}

function assertNotIncludes(
  values: readonly string[],
  fragment: string,
  message: string
): void {
  if (values.some((value) => value.includes(fragment))) {
    throw new Error(`${message} Values: ${values.join(" | ")}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
  }
}

function candidateSignature(candidatesToSign: readonly StrategicObjectiveCandidate[]): string {
  return candidatesToSign
    .map((candidate) => [
      candidate.id,
      candidate.objective,
      candidate.status,
      candidate.necessity,
      candidate.prerequisiteIds.join("+"),
      candidate.blockingConditions.join("+"),
      candidate.evidence.join("+"),
    ].join(":"))
    .join("|");
}
