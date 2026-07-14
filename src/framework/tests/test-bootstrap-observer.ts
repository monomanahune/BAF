import type { NS, ProcessInfo } from "@ns";
import { BootstrapObserver } from "../bootstrap/bootstrap-observer.js";
import {
  assert,
  assertEqual,
  fakeBootstrapNs,
  runBootstrapTests,
  TEST_NOW,
  testBootstrapConfiguration,
} from "./bootstrap-test-fixtures.js";

export async function main(ns: NS): Promise<void> {
  await runBootstrapTests(ns, "bootstrap-observer", [
    { name: "fresh immutable minimum observation", run: testFreshObservation },
    { name: "deterministic network ordering", run: testDeterministicOrdering },
    { name: "missing dependency remains unavailable", run: testMissingDependency },
    { name: "failed fact remains unknown", run: testUnknownFact },
    { name: "only marker-owned processes are managed", run: testManagedFiltering },
    { name: "single active worker does not complete unsaturated execution", run: testUnsaturatedLightweightExecution },
  ]);
}

function testFreshObservation(): void {
  const { ns } = fakeBootstrapNs();
  const observation = new BootstrapObserver(ns, testBootstrapConfiguration(), () => TEST_NOW).observe();
  assertEqual(observation.observedAt, TEST_NOW, "Expected injected observation time.");
  assertEqual(observation.homeFreeRam, 64, "Expected factual free RAM.");
  assert(Object.isFrozen(observation), "Observation must be immutable.");
  assert(Object.isFrozen(observation.capabilities), "Nested collections must be immutable.");
}

function testDeterministicOrdering(): void {
  const { ns } = fakeBootstrapNs();
  const first = new BootstrapObserver(ns, testBootstrapConfiguration(), () => TEST_NOW).observe();
  const second = new BootstrapObserver(ns, testBootstrapConfiguration(), () => TEST_NOW).observe();
  assertEqual(first.discoveredServers?.join(","), "foodnstuff,home,n00dles", "Expected lexical discovery order.");
  assertEqual(JSON.stringify(first), JSON.stringify(second), "Repeated observations must be deterministic.");
}

function testMissingDependency(): void {
  const { ns, state } = fakeBootstrapNs();
  state.files.get("home")?.delete("dep.js");
  const observation = new BootstrapObserver(ns, testBootstrapConfiguration(), () => TEST_NOW).observe();
  assertEqual(observation.autopilotDependencies[0]?.status, "unavailable", "Missing dependency must be unavailable.");
  assertEqual(observation.autopilotDependencies[0]?.ram, null, "Missing dependency RAM must remain unknown.");
  assertEqual(capability(observation, "full-autopilot-dependencies-available"), "unavailable", "Capability must reflect missing dependency.");
}

function testUnknownFact(): void {
  const { ns } = fakeBootstrapNs();
  const failingNs = Object.assign(Object.create(ns), {
    getServerMaxRam: (host: string): number => {
      if (host === "home") throw new Error("unobservable");
      return 4;
    },
  }) as NS;
  const observation = new BootstrapObserver(failingNs, testBootstrapConfiguration(), () => TEST_NOW).observe();
  assertEqual(observation.homeMaxRam, null, "Failed Home RAM must remain null.");
  assertEqual(observation.homeFreeRam, null, "Derived free RAM must remain null.");
  assert(observation.errors.some((error) => error.code === "home-max-ram-failed"), "Expected an explicit observation error.");
}

function testManagedFiltering(): void {
  const { ns, state } = fakeBootstrapNs();
  const process = (pid: number, args: Array<string | number | boolean>): ProcessInfo => ({
    filename: "farm-xp.js", threads: 1, args, pid, temporary: false,
  });
  state.processes.set("n00dles", [process(7, ["n00dles"]), process(8, ["n00dles", "--baf-bootstrap-managed"])]);
  const observation = new BootstrapObserver(ns, testBootstrapConfiguration(), () => TEST_NOW).observe();
  assertEqual(observation.managedProcesses?.length, 1, "Only explicitly marked processes are managed.");
  assertEqual(observation.managedProcesses?.[0]?.pid, 8, "Expected marked pid.");
}

function testUnsaturatedLightweightExecution(): void {
  const { ns, state } = fakeBootstrapNs();
  state.files.get("home")?.delete("autopilot-v2.js");
  state.processes.set("n00dles", [{
    filename: "farm-xp.js",
    threads: 1,
    args: ["n00dles", "--baf-bootstrap-managed"],
    pid: 8,
    temporary: false,
  }]);
  const observation = new BootstrapObserver(ns, testBootstrapConfiguration(), () => TEST_NOW).observe();

  assertEqual(capability(observation, "lightweight-worker-active"), "available", "Expected one active worker to be observed.");
  assertEqual(capability(observation, "lightweight-worker-launchable"), "available", "Home can still launch another Bootstrap worker.");
  assertEqual(capability(observation, "lightweight-execution-complete"), "unavailable", "One worker must not complete the stage while another host can launch.");
}

function capability(
  observation: ReturnType<BootstrapObserver["observe"]>,
  id: ReturnType<BootstrapObserver["observe"]>["capabilities"][number]["capability"]
): string | undefined {
  return observation.capabilities.find((entry) => entry.capability === id)?.status;
}
