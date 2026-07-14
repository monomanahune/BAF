import type { NS } from "@ns";
import { createDefaultBootstrapStages } from "../bootstrap/bootstrap-stage.js";
import { BootstrapStageResolver } from "../bootstrap/bootstrap-stage-resolver.js";
import {
  assertEqual,
  runBootstrapTests,
  testBootstrapObservation,
} from "./bootstrap-test-fixtures.js";

export async function main(ns: NS): Promise<void> {
  await runBootstrapTests(ns, "bootstrap-stage-resolver", [
    { name: "selects explicit first incomplete stage", run: testInitialSelection },
    { name: "reports required capability blocker", run: testBlocked },
    { name: "rejects equivalent eligible stages without mutation", run: testAmbiguity },
    { name: "registration order is irrelevant", run: testRegistrationOrder },
    { name: "invalid configuration is explicit", run: testInvalid },
  ]);
}

function testInitialSelection(): void {
  const observation = testBootstrapObservation({ "network-discovery-available": "unavailable" });
  const resolution = new BootstrapStageResolver().resolve(observation, createDefaultBootstrapStages());
  assertEqual(resolution.status, "selected", "Expected a selected stage.");
  assertEqual(resolution.selectedStage?.id, "minimal-observation", "Expected explicit order 10.");
}

function testBlocked(): void {
  const observation = testBootstrapObservation({
    "root-engine-available": "unknown",
    "network-expansion-complete": "unavailable",
  });
  const resolution = new BootstrapStageResolver().resolve(observation, createDefaultBootstrapStages());
  assertEqual(resolution.status, "blocked", "Expected blocked resolution.");
  assertEqual(resolution.blockers[0]?.capability, "root-engine-available", "Expected factual blocker.");
}

function testAmbiguity(): void {
  const observation = testBootstrapObservation({ "network-discovery-available": "unavailable" });
  const stages = createDefaultBootstrapStages();
  const duplicate = Object.freeze({ ...stages[0], id: "minimal-observation-equivalent" });
  const input = Object.freeze([duplicate, ...stages]);
  const before = JSON.stringify(input);
  const resolution = new BootstrapStageResolver().resolve(observation, input);
  assertEqual(resolution.status, "ambiguous", "Expected ambiguity.");
  assertEqual(resolution.selectedStage, null, "Ambiguity must never select by registration order.");
  assertEqual(JSON.stringify(input), before, "Resolution must not mutate stages.");
}

function testRegistrationOrder(): void {
  const observation = testBootstrapObservation({ "full-autopilot-active": "unavailable" });
  const stages = createDefaultBootstrapStages();
  const resolver = new BootstrapStageResolver();
  const forward = resolver.resolve(observation, stages);
  const reverse = resolver.resolve(observation, [...stages].reverse());
  assertEqual(forward.selectedStage?.id, "handoff", "Expected handoff stage.");
  assertEqual(reverse.selectedStage?.id, forward.selectedStage?.id, "Input order must not affect resolution.");
}

function testInvalid(): void {
  const stages = createDefaultBootstrapStages();
  const invalid = [stages[0], Object.freeze({ ...stages[1], id: stages[0].id })];
  const resolution = new BootstrapStageResolver().resolve(testBootstrapObservation(), invalid);
  assertEqual(resolution.status, "invalid", "Duplicate ids must be rejected.");
}
