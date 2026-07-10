import type { NS } from "@ns";
import {
  calculateStrategicRoi,
  compareStrategicDecisions,
  createStrategicDecision,
  isStrategicOpportunityAffordable,
  type StrategicOpportunity,
} from "../strategy/strategic-decision";
import type { StrategicOpportunityEvaluator } from "../strategy/strategic-evaluator";

export async function main(ns: NS): Promise<void> {
  runRoiTest();
  runAffordabilityTest();
  runDecisionCreationTest();
  runDeterministicOrderingTest();
  runEvaluatorContractTest();
  ns.tprint("Strategy model regression test passed.");
}

function runRoiTest(): void {
  if (calculateStrategicRoi(200, 100) !== 2) {
    throw new Error("Expected ROI to be expectedValue / cost.");
  }

  if (calculateStrategicRoi(10, 0) !== Infinity) {
    throw new Error("Expected positive zero-cost ROI to be Infinity.");
  }

  if (calculateStrategicRoi(0, 0) !== 0) {
    throw new Error("Expected empty zero-cost ROI to be 0.");
  }
}

function runAffordabilityTest(): void {
  const opportunity = createOpportunity("infra", 80, 120);

  if (!isStrategicOpportunityAffordable(opportunity, {
    availableMoney: 100,
    financialReserve: 20,
    horizonSeconds: 600,
  })) {
    throw new Error("Expected opportunity to be affordable while preserving reserve.");
  }

  if (isStrategicOpportunityAffordable(opportunity, {
    availableMoney: 99,
    financialReserve: 20,
    horizonSeconds: 600,
  })) {
    throw new Error("Expected opportunity to be unaffordable when reserve would be violated.");
  }
}

function runDecisionCreationTest(): void {
  const opportunity = createOpportunity("infra", 100, 250);
  const decision = createStrategicDecision({
    id: "decision-infra",
    kind: "investment",
    opportunity,
    priority: 5,
    reserveRequired: 20,
  });

  if (decision.domain !== "infrastructure") {
    throw new Error("Expected decision to inherit opportunity domain.");
  }

  if (decision.opportunityId !== opportunity.id || decision.roi !== 2.5) {
    throw new Error("Expected decision to preserve opportunity identity and computed ROI.");
  }

  if (decision.status !== "candidate" || decision.reserveRequired !== 20) {
    throw new Error("Expected decision defaults and reserve to be applied.");
  }
}

function runDeterministicOrderingTest(): void {
  const decisions = [
    createStrategicDecision({
      id: "b",
      kind: "investment",
      opportunity: createOpportunity("b", 100, 200),
      priority: 1,
    }),
    createStrategicDecision({
      id: "a",
      kind: "investment",
      opportunity: createOpportunity("a", 100, 200),
      priority: 1,
    }),
    createStrategicDecision({
      id: "priority",
      kind: "investment",
      opportunity: createOpportunity("priority", 500, 500),
      priority: 2,
    }),
  ].sort(compareStrategicDecisions);

  const signature = decisions.map((decision) => decision.id).join(",");

  if (signature !== "priority,a,b") {
    throw new Error(`Expected deterministic strategic ordering, got ${signature}.`);
  }
}

function runEvaluatorContractTest(): void {
  const evaluator: StrategicOpportunityEvaluator = {
    id: "test-evaluator",
    domain: "infrastructure",
    evaluate: () => ({
      evaluatorId: "test-evaluator",
      domain: "infrastructure",
      status: "completed",
      executableOpportunities: [createOpportunity("infra", 100, 150)],
      theoreticalOpportunities: [],
      skippedReason: null,
      diagnostic: "test evaluator",
      errors: [],
    }),
  };

  const result = evaluator.evaluate({
    availableMoney: 1_000,
    financialReserve: 100,
    horizonSeconds: 3_600,
  });

  if (
    result.executableOpportunities.length !== 1 ||
    result.executableOpportunities[0]?.domain !== evaluator.domain
  ) {
    throw new Error("Expected evaluator contract to return matching opportunities.");
  }
}

function createOpportunity(id: string, cost: number, expectedValue: number): StrategicOpportunity {
  return {
    id,
    domain: "infrastructure",
    title: `Opportunity ${id}`,
    cost,
    expectedValue,
    horizonSeconds: 3_600,
    impact: {
      ramGain: expectedValue,
    },
    reason: "test opportunity",
  };
}
