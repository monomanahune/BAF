import type { NS } from "@ns";
import {
  createDefaultStrategicRuntimeSchedule,
  createInitialStrategicRuntimeState,
  type StrategicRuntimeSchedule,
  type StrategicRuntimeState,
} from "../runtime-integration/strategic-runtime-model";
import { StrategicRuntimeScheduler } from "../runtime-integration/strategic-runtime-scheduler";

type TestCase = Readonly<{ name: string; run: () => void }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "disabled schedule prevents cycle", run: testDisabled },
    { name: "first run is due immediately", run: testFirstRunDue },
    { name: "cycle is not due inside interval", run: testNotDue },
    { name: "interval elapsed is due", run: testIntervalElapsed },
    { name: "failure retry delay is respected", run: testFailureRetry },
    { name: "invalid configuration is explicit", run: testInvalid },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] strategic-runtime-scheduler: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] strategic-runtime-scheduler: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} strategic runtime scheduler test(s) failed.`);
  }

  ns.tprint(`[TEST] strategic-runtime-scheduler: ${tests.length}/${tests.length} PASS.`);
}

function testDisabled(): void {
  const result = evaluate({ enabled: false }, createInitialStrategicRuntimeState(), 1_000);
  assertEqual(result.status, "disabled", "Expected disabled result.");
  assertEqual(result.due, false, "Disabled schedule must not be due.");
}

function testFirstRunDue(): void {
  const result = evaluate({}, createInitialStrategicRuntimeState(), 1_000);
  assertEqual(result.status, "due", "Expected first run due.");
  assertEqual(result.waitMs, 0, "Expected zero wait.");
}

function testNotDue(): void {
  const result = evaluate({ minimumIntervalMs: 10_000 }, state({ lastSuccessAt: 1_000, lastAttemptAt: 1_000 }), 5_000);
  assertEqual(result.status, "not-due", "Expected not due inside interval.");
  assertEqual(result.waitMs, 6_000, "Expected remaining wait.");
}

function testIntervalElapsed(): void {
  const result = evaluate({ minimumIntervalMs: 10_000 }, state({ lastSuccessAt: 1_000, lastAttemptAt: 1_000 }), 11_000);
  assertEqual(result.status, "due", "Expected due after interval.");
}

function testFailureRetry(): void {
  const blocked = evaluate({ minimumIntervalMs: 0, failureRetryDelayMs: 10_000 }, state({
    lastAttemptAt: 1_000,
    consecutiveFailures: 1,
  }), 5_000);
  assertEqual(blocked.status, "not-due", "Expected retry delay to block.");
  assertEqual(blocked.retryDelayActive, true, "Expected retry flag.");

  const due = evaluate({ minimumIntervalMs: 0, failureRetryDelayMs: 10_000 }, state({
    lastAttemptAt: 1_000,
    consecutiveFailures: 1,
  }), 11_000);
  assertEqual(due.status, "due", "Expected due after retry delay.");
}

function testInvalid(): void {
  const result = evaluate({ minimumIntervalMs: -1 }, createInitialStrategicRuntimeState(), 1_000);
  assertEqual(result.status, "invalid", "Expected invalid schedule.");
  assertEqual(result.errors.length, 1, "Expected one validation error.");
}

function evaluate(
  overrides: Partial<StrategicRuntimeSchedule>,
  currentState: StrategicRuntimeState,
  now: number
) {
  return new StrategicRuntimeScheduler().evaluate({
    ...createDefaultStrategicRuntimeSchedule(),
    ...overrides,
  }, currentState, now);
}

function state(overrides: Partial<StrategicRuntimeState>): StrategicRuntimeState {
  return Object.freeze({
    ...createInitialStrategicRuntimeState(),
    ...overrides,
  });
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, received ${String(actual)}.`);
  }
}
