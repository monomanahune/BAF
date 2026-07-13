import type { NS } from "@ns";
import type { BootstrapObservation, BootstrapServerObservation } from "../bootstrap/bootstrap-model";
import { BootstrapPlanner } from "../bootstrap/bootstrap-planner";
import { createDefaultBootstrapStages } from "../bootstrap/bootstrap-stage";
import { BootstrapStageResolver } from "../bootstrap/bootstrap-stage-resolver";
import {
  assert,
  assertEqual,
  runBootstrapTests,
  testBootstrapConfiguration,
  testBootstrapObservation,
} from "./bootstrap-test-fixtures";

export async function main(ns: NS): Promise<void> {
  await runBootstrapTests(ns, "bootstrap-planner", [
    { name: "uses exact reserve and stage budget formula", run: testBudgetFormula },
    { name: "skips worker above allowed RAM", run: testOverBudget },
    { name: "plans one minimum worker only", run: testMinimumWorker },
    { name: "does not redeploy an existing worker", run: testNoRedeploy },
    { name: "does not duplicate an active worker", run: testActiveWorker },
    { name: "roots only currently rootable servers", run: testRootEligibility },
    { name: "is deterministic under server reordering", run: testDeterminism },
  ]);
}

function testBudgetFormula(): void {
  const observation = workerObservation({ homeFreeRam: 3.75 });
  const result = plan(observation);
  assertEqual(result.plan?.spendableBootstrapRam, 1.75, "Expected free minus reserve.");
  assertEqual(result.plan?.allowedRam, 1.75, "Expected min(spendable, stage budget).");
  assertEqual(result.plan?.plannedRam, 1.75, "Exact worker RAM must be accepted.");
}

function testOverBudget(): void {
  const result = plan(workerObservation({ homeFreeRam: 3 }));
  assertEqual(result.plan?.actions.some((action) => action.kind === "start-lightweight-worker"), false, "Over-budget worker must not be planned.");
  assert(result.plan?.skippedActions.some((action) => action.kind === "start-lightweight-worker"), "Expected explicit skipped action.");
}

function testMinimumWorker(): void {
  const result = plan(workerObservation());
  assertEqual(result.plan?.actions.filter((action) => action.kind === "start-lightweight-worker").length, 1, "Only one worker is required for minimum capability.");
}

function testNoRedeploy(): void {
  const result = plan(workerObservation());
  assertEqual(result.plan?.actions.some((action) => action.kind === "deploy-lightweight-worker"), false, "Deployed worker must not be copied again.");
}

function testActiveWorker(): void {
  const observation = testBootstrapObservation({
    "lightweight-worker-active": "available",
    "lightweight-execution-complete": "unavailable",
    "full-autopilot-ram-available": "unavailable",
    "full-autopilot-active": "unavailable",
  });
  const result = plan(observation);
  assertEqual(result.plan?.actions.some((action) => action.kind === "start-lightweight-worker"), false, "Active worker must not be launched twice.");
}

function testRootEligibility(): void {
  const server = (hostname: string, requiredPorts: number): BootstrapServerObservation => Object.freeze({
    hostname, rooted: false, requiredPorts, maxRam: 4, usedRam: 0, freeRam: 4,
    lightweightWorkerDeployed: false, lightweightWorkerActive: false,
  });
  const base = testBootstrapObservation({ "network-expansion-complete": "unavailable" });
  const observation = Object.freeze({
    ...base,
    availablePortPrograms: Object.freeze(["BruteSSH.exe"]),
    servers: Object.freeze([server("alpha", 1), server("beta", 2), ...(base.servers ?? [])]),
  });
  const result = plan(observation);
  const roots = result.plan?.actions.filter((action) => action.kind === "root-available-servers").map((action) => action.target);
  assertEqual(roots?.join(","), "alpha", "Only the server with enough available openers is rootable.");
}

function testDeterminism(): void {
  const first = workerObservation();
  const second = Object.freeze({ ...first, servers: Object.freeze([...(first.servers ?? [])].reverse()) });
  const firstPlan = plan(first).plan;
  const secondPlan = plan(second).plan;
  assertEqual(firstPlan?.id, secondPlan?.id, "Plan identity must ignore observation collection order.");
  assertEqual(JSON.stringify(firstPlan?.actions), JSON.stringify(secondPlan?.actions), "Planned actions must ignore observation collection order.");
  assertEqual(JSON.stringify(firstPlan?.skippedActions), JSON.stringify(secondPlan?.skippedActions), "Skipped actions must ignore observation collection order.");
}

function workerObservation(overrides: Partial<BootstrapObservation> = {}): BootstrapObservation {
  return testBootstrapObservation({
    "lightweight-worker-active": "unavailable",
    "lightweight-execution-complete": "unavailable",
    "full-autopilot-ram-available": "unavailable",
    "full-autopilot-active": "unavailable",
  }, overrides);
}

function plan(observation: BootstrapObservation) {
  const configuration = testBootstrapConfiguration();
  const resolution = new BootstrapStageResolver().resolve(observation, createDefaultBootstrapStages());
  return new BootstrapPlanner().plan(observation, resolution, configuration);
}
