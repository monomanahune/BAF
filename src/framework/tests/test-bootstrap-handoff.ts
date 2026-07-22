import type { NS, ProcessInfo } from "@ns";
import { BootstrapActionExecutor } from "../bootstrap/bootstrap-action-executor.js";
import { BootstrapHandoffEvaluator } from "../bootstrap/bootstrap-handoff-evaluator.js";
import type { BootstrapHandoff, BootstrapObservation } from "../bootstrap/bootstrap-model.js";
import { createDefaultBootstrapStages } from "../bootstrap/bootstrap-stage.js";
import { BootstrapStageResolver } from "../bootstrap/bootstrap-stage-resolver.js";
import {
  assert,
  assertEqual,
  fakeBootstrapNs,
  runBootstrapTests,
  TEST_NOW,
  testBootstrapConfiguration,
  testBootstrapObservation,
} from "./bootstrap-test-fixtures.js";

export async function main(ns: NS): Promise<void> {
  await runBootstrapTests(ns, "bootstrap-handoff", [
    { name: "missing script blocks", run: testMissingScript },
    { name: "missing dependency blocks", run: testMissingDependency },
    { name: "insufficient RAM blocks", run: testInsufficientRam },
    { name: "stale observation blocks", run: testStale },
    { name: "fresh readiness creates immutable handoff", run: testReady },
    { name: "atomic replacement counts Bootstrap RAM on 32 GB Home", run: testReplacementRam },
    { name: "cleanup is marker-owned and atomic replacement occurs once", run: testCleanupAndLaunch },
    { name: "launch failure is explicit", run: testLaunchFailure },
    { name: "active Autopilot is never duplicated", run: testAlreadyActive },
  ]);
}

function testMissingScript(): void {
  const base = readyObservation();
  const observation = Object.freeze({
    ...base,
    scriptRam: Object.freeze(base.scriptRam.map((entry) => entry.script === "autopilot-v2.js"
      ? Object.freeze({ ...entry, status: "unavailable" as const, ram: null }) : entry)),
    capabilities: replaceStatus(base, "full-autopilot-script-available", "unavailable"),
  });
  assertEqual(evaluate(observation).status, "blocked", "Missing script must block handoff.");
}

function testMissingDependency(): void {
  const base = readyObservation();
  const observation = Object.freeze({
    ...base,
    autopilotDependencies: Object.freeze(base.autopilotDependencies.map((entry) => Object.freeze({ ...entry, status: "unavailable" as const, ram: null }))),
    capabilities: replaceStatus(base, "full-autopilot-dependencies-available", "unavailable"),
  });
  assertEqual(evaluate(observation).status, "blocked", "Missing dependency must block handoff.");
}

function testInsufficientRam(): void {
  const observation = readyObservation({ homeFreeRam: 20 });
  const result = evaluate(observation);
  assertEqual(result.status, "blocked", "Insufficient RAM must block handoff.");
  assert(result.blockers.some((blocker) => blocker.code === "insufficient-handoff-ram"), "Expected RAM blocker.");
}

function testStale(): void {
  const result = evaluate(readyObservation({ observedAt: TEST_NOW - 501 }));
  assertEqual(result.status, "stale", "Old observation must be rejected.");
}

function testReady(): void {
  const result = evaluate(readyObservation());
  assertEqual(result.status, "ready", "Expected ready handoff.");
  assert(result.handoff !== null && Object.isFrozen(result.handoff), "Handoff must be immutable.");
  assertEqual(evaluate(readyObservation()).handoff?.id, result.handoff?.id, "Equivalent readiness must be deterministic.");
}

function testReplacementRam(): void {
  const base = readyObservation();
  const managed = Object.freeze({
    pid: 7,
    host: "home",
    filename: "farm-xp.js",
    threads: 14,
    args: Object.freeze(["n00dles", "--baf-bootstrap-managed"]),
    ramUsage: 24.5,
  });
  const observation = Object.freeze({
    ...base,
    homeMaxRam: 32,
    homeUsedRam: 31.5,
    homeFreeRam: 0.5,
    configuredHomeReserve: 0,
    bootstrapProcess: Object.freeze({
      pid: 1,
      host: "home",
      filename: "bootstrap.js",
      threads: 1,
      ramUsage: 7,
    }),
    managedProcesses: Object.freeze([managed]),
    scriptRam: Object.freeze(base.scriptRam.map((entry) => entry.script === "autopilot-v2.js"
      ? Object.freeze({ ...entry, ram: 31.55 })
      : entry)),
  });
  const configuration = testBootstrapConfiguration({ homeReserve: 0 });
  const resolution = new BootstrapStageResolver().resolve(observation, createDefaultBootstrapStages());
  const result = new BootstrapHandoffEvaluator().evaluate(
    observation,
    resolution,
    "cycle-32gb",
    configuration,
    TEST_NOW
  );

  assertEqual(result.availableRamAfterCleanup, 32, "Managed workers and the replaced Bootstrap process must both be reclaimable.");
  assertEqual(result.status, "ready", "A 31.55 GB Autopilot must fit on a 32 GB Home through atomic replacement.");
}

async function testCleanupAndLaunch(): Promise<void> {
  const { ns, state } = fakeBootstrapNs();
  state.processes.set("home", [process(7, "farm-xp.js", ["n00dles", "--baf-bootstrap-managed"]), process(8, "user.js", [])]);
  state.files.get("home")?.add("user.js");
  const managed = Object.freeze({ pid: 7, host: "home", filename: "farm-xp.js", threads: 1, args: Object.freeze(["n00dles", "--baf-bootstrap-managed"]), ramUsage: 1.75 });
  const observation = readyObservation({ managedProcesses: Object.freeze([managed]) });
  const handoff = requireHandoff(observation);
  const result = await new BootstrapActionExecutor(ns, testBootstrapConfiguration()).executeHandoff(handoff, () => readyObservation());
  assertEqual(result.status, "completed", "Expected atomic replacement.");
  assertEqual(state.calls.filter((call) => call === "kill:7").length, 1, "Managed process must be stopped once.");
  assertEqual(state.calls.some((call) => call === "kill:8"), false, "Unmanaged process must survive.");
  assertEqual(state.calls.filter((call) => call === "spawn:autopilot-v2.js:home").length, 1, "Autopilot must replace Bootstrap exactly once.");
}

async function testLaunchFailure(): Promise<void> {
  const { ns, state } = fakeBootstrapNs({ execSucceeds: false });
  const result = await new BootstrapActionExecutor(ns, testBootstrapConfiguration()).executeHandoff(requireHandoff(readyObservation()), () => readyObservation());
  assertEqual(result.status, "launch-failed", "Failed atomic replacement must be explicit.");
  assertEqual(state.calls.filter((call) => call.startsWith("spawn:autopilot-v2.js")).length, 1, "Failure still permits only one replacement attempt.");
}

async function testAlreadyActive(): Promise<void> {
  const { ns, state } = fakeBootstrapNs();
  state.processes.set("home", [process(91, "autopilot-v2.js", [])]);
  const result = await new BootstrapActionExecutor(ns, testBootstrapConfiguration()).executeHandoff(requireHandoff(readyObservation()), () => readyObservation());
  assertEqual(result.status, "already-active", "Active Autopilot must be detected.");
  assertEqual(state.calls.some((call) => call.startsWith("spawn:autopilot-v2.js")), false, "No duplicate launch is allowed.");
}

function readyObservation(overrides: Partial<BootstrapObservation> = {}): BootstrapObservation {
  return testBootstrapObservation({ "full-autopilot-active": "unavailable" }, overrides);
}

function evaluate(observation: BootstrapObservation) {
  const configuration = testBootstrapConfiguration();
  const resolution = new BootstrapStageResolver().resolve(observation, createDefaultBootstrapStages());
  return new BootstrapHandoffEvaluator().evaluate(observation, resolution, "cycle", configuration, TEST_NOW);
}

function requireHandoff(observation: BootstrapObservation): BootstrapHandoff {
  const handoff = evaluate(observation).handoff;
  if (!handoff) throw new Error("Fixture did not produce a handoff.");
  return handoff;
}

function replaceStatus(
  observation: BootstrapObservation,
  id: BootstrapObservation["capabilities"][number]["capability"],
  status: BootstrapObservation["capabilities"][number]["status"]
) {
  return Object.freeze(observation.capabilities.map((entry) => entry.capability === id
    ? Object.freeze({ ...entry, status }) : entry));
}

function process(pid: number, filename: string, args: Array<string | number | boolean>): ProcessInfo {
  return {
    filename, threads: 1, args, pid, temporary: false,
  };
}
