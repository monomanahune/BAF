import type { NS } from "@ns";

const TEST_SCRIPTS = [
  "framework/tests/test-augmentation-analyzer.js",
  "framework/tests/test-augmentation-planner.js",
  "framework/tests/test-augmentation-repository.js",
  "framework/tests/test-batch-atomic-plan.js",
  "framework/tests/test-batch-engine.js",
  "framework/tests/test-bottleneck-analyzer.js",
  "framework/tests/test-faction-manager.js",
  "framework/tests/test-infrastructure-upgrade-analyzer.js",
  "framework/tests/test-infrastructure-strategic-opportunity-evaluator.js",
  "framework/tests/test-prepare-engine.js",
  "framework/tests/test-purchased-server-executor.js",
  "framework/tests/test-purchased-server-planner.js",
  "framework/tests/test-ram-allocator.js",
  "framework/tests/test-run-state-machine.js",
  "framework/tests/test-strategy-models.js",
  "framework/tests/test-thread-scheduler.js",
];

export async function main(ns: NS): Promise<void> {
  for (const script of TEST_SCRIPTS) {
    if (!ns.fileExists(script, "home")) {
      ns.tprint(`[TEST][FAIL] Missing ${script}`);
      continue;
    }

    const pid = ns.run(script, 1);

    if (pid === 0) {
      ns.tprint(`[TEST][FAIL] Could not start ${script}`);
      continue;
    }

    ns.tprint(`[TEST][RUN] ${script}`);

    while (ns.isRunning(pid, "home")) {
      await ns.sleep(100);
    }

    ns.tprint(`[TEST][DONE] ${script}`);
  }

  ns.tprint("[TEST] Framework test run complete.");
}
