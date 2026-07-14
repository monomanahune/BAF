import type { NS } from "@ns";
import type { BootstrapActionExecutionService } from "../bootstrap/bootstrap-action-executor.js";
import type {
  BootstrapActionResult,
  BootstrapExecutionPlan,
  BootstrapHandoff,
  BootstrapHandoffExecutionResult,
  BootstrapObservation,
} from "../bootstrap/bootstrap-model.js";
import type { BootstrapObservationSource } from "../bootstrap/bootstrap-observer.js";
import { BootstrapRuntime } from "../bootstrap/bootstrap-runtime.js";
import { createDefaultBootstrapStages } from "../bootstrap/bootstrap-stage.js";
import {
  assert,
  assertEqual,
  runBootstrapTests,
  TEST_NOW,
  testBootstrapConfiguration,
  testBootstrapObservation,
} from "./bootstrap-test-fixtures.js";

export async function main(ns: NS): Promise<void> {
  await runBootstrapTests(ns, "bootstrap-runtime", [
    { name: "ambiguity causes zero execution", run: testAmbiguousAbstention },
    { name: "fresh facts report capability progress", run: testProgress },
    { name: "valid unchanged state waits", run: testWaiting },
    { name: "dry run reports handoff without mutation", run: testDryHandoff },
    { name: "active Autopilot terminates before planning", run: testAlreadyActive },
    { name: "runtime emits no strategic operation", run: testNoStrategy },
  ]);
}

async function testAmbiguousAbstention(): Promise<void> {
  const observation = testBootstrapObservation({
    "network-discovery-available": "unavailable",
    "full-autopilot-active": "unavailable",
  });
  const stages = createDefaultBootstrapStages();
  const executor = recordingExecutor();
  const runtime = new BootstrapRuntime(
    sequenceObserver([observation]),
    [Object.freeze({ ...stages[0], id: "equivalent" }), ...stages],
    testBootstrapConfiguration(),
    executor
  );
  const result = await runtime.runCycle(true);
  assertEqual(result.status, "blocked", "Ambiguity must block the cycle.");
  assertEqual(executor.plans.length, 0, "No action may execute under ambiguity.");
}

async function testProgress(): Promise<void> {
  const before = workerObservation();
  const after = testBootstrapObservation({
    "full-autopilot-ram-available": "unavailable",
    "full-autopilot-active": "unavailable",
  });
  const result = await runtime([before, after]).runCycle(false);
  assertEqual(result.status, "progressed", "New available capability must count as progress.");
  assert(result.improvedCapabilities.includes("lightweight-execution-complete"), "Expected lightweight capability delta.");
}

async function testWaiting(): Promise<void> {
  const observation = testBootstrapObservation({
    "full-autopilot-ram-available": "unavailable",
    "full-autopilot-active": "unavailable",
  });
  const result = await runtime([observation, observation]).runCycle(false);
  assertEqual(result.status, "waiting", "Unchanged valid state must wait.");
}

async function testDryHandoff(): Promise<void> {
  const observation = testBootstrapObservation({ "full-autopilot-active": "unavailable" });
  const executor = recordingExecutor();
  const result = await runtime([observation, observation], executor).runCycle(false);
  assertEqual(result.status, "handoff-ready", "Fresh ready state must produce dry handoff.");
  assertEqual(executor.handoffs.length, 0, "Disabled handoff must not launch Autopilot.");
}

async function testAlreadyActive(): Promise<void> {
  const observation = testBootstrapObservation({
    "full-autopilot-active": "available",
    "full-autopilot-dependencies-available": "unavailable",
    "full-autopilot-ram-available": "unavailable",
  });
  const executor = recordingExecutor();
  const result = await runtime([observation], executor).runCycle(true);
  assertEqual(result.status, "handoff-completed", "Existing Autopilot must end Bootstrap ownership.");
  assertEqual(executor.plans.length, 0, "Existing Autopilot must prevent all Bootstrap actions.");
  assertEqual(executor.handoffs.length, 0, "Existing Autopilot must not be launched again.");
}

async function testNoStrategy(): Promise<void> {
  const before = workerObservation();
  const after = testBootstrapObservation({ "full-autopilot-ram-available": "unavailable", "full-autopilot-active": "unavailable" });
  const executor = recordingExecutor();
  await runtime([before, after], executor).runCycle(false);
  const allowed = new Set(["discover-network", "root-available-servers", "deploy-lightweight-worker", "start-lightweight-worker", "stop-bootstrap-process", "prepare-handoff"]);
  assert(executor.plans.flatMap((plan) => plan.actions).every((action) => allowed.has(action.kind)), "Runtime must remain capability-oriented, not strategic.");
}

function workerObservation(): BootstrapObservation {
  return testBootstrapObservation({
    "lightweight-worker-active": "unavailable",
    "lightweight-execution-complete": "unavailable",
    "full-autopilot-ram-available": "unavailable",
    "full-autopilot-active": "unavailable",
  });
}

function runtime(
  observations: readonly BootstrapObservation[],
  executor: ReturnType<typeof recordingExecutor> = recordingExecutor()
): BootstrapRuntime {
  return new BootstrapRuntime(
    sequenceObserver(observations),
    createDefaultBootstrapStages(),
    testBootstrapConfiguration(),
    executor,
    undefined,
    undefined,
    undefined,
    () => TEST_NOW
  );
}

function sequenceObserver(values: readonly BootstrapObservation[]): BootstrapObservationSource {
  let index = 0;
  return { observe: () => values[Math.min(index++, values.length - 1)] as BootstrapObservation };
}

function recordingExecutor(): BootstrapActionExecutionService & {
  readonly plans: BootstrapExecutionPlan[];
  readonly handoffs: BootstrapHandoff[];
} {
  const plans: BootstrapExecutionPlan[] = [];
  const handoffs: BootstrapHandoff[] = [];
  return {
    plans,
    handoffs,
    executePlan: async (plan) => {
      plans.push(plan);
      return Object.freeze(plan.actions.map((action): BootstrapActionResult => Object.freeze({
        action,
        status: "completed",
        changedCapabilities: action.expectedCapabilities,
        message: "fixture execution",
      })));
    },
    executeHandoff: async (handoff): Promise<BootstrapHandoffExecutionResult> => {
      handoffs.push(handoff);
      return Object.freeze({
        status: "completed",
        handoff,
        stoppedProcessIds: Object.freeze([]),
        autopilotPid: 123,
        errors: Object.freeze([]),
        explanation: "fixture handoff",
      });
    },
  };
}
