import type { NS } from "@ns";

const TEST_SCRIPTS = [
  "framework/tests/test-augmentation-analyzer.js",
  "framework/tests/test-augmentation-observer.js",
  "framework/tests/test-augmentation-opportunity-evaluator.js",
  "framework/tests/test-augmentation-purchase-planner.js",
  "framework/tests/test-augmentation-planner.js",
  "framework/tests/test-augmentation-repository.js",
  "framework/tests/test-augmentation-reset.js",
  "framework/tests/test-access-program-plan.js",
  "framework/tests/test-access-capability-observation.js",
  "framework/tests/test-access-acquisition-engine.js",
  "framework/tests/test-root-expansion.js",
  "framework/tests/test-access-acquisition-manager.js",
  "framework/tests/test-access-runtime-capacity.js",
  "framework/tests/test-access-recovery-evidence.js",
  "framework/tests/test-access-recovery-diagnostic.js",
  "framework/tests/test-money-target-portfolio.js",
  "framework/tests/test-batch-atomic-plan.js",
  "framework/tests/test-batch-engine.js",
  "framework/tests/test-bitnode-progression-objective-advisor.js",
  "framework/tests/test-bottleneck-analyzer.js",
  "framework/tests/test-bootstrap-observer.js",
  "framework/tests/test-bootstrap-stage-resolver.js",
  "framework/tests/test-bootstrap-planner.js",
  "framework/tests/test-bootstrap-runtime.js",
  "framework/tests/test-bootstrap-handoff.js",
  "framework/tests/test-early-game-capability-observer.js",
  "framework/tests/test-early-game-runtime-profile-resolver.js",
  "framework/tests/test-early-game-target-policy.js",
  "framework/tests/test-early-game-distributed-deployment.js",
  "framework/tests/test-early-game-runtime-coordinator.js",
  "framework/tests/test-execution-engine.js",
  "framework/tests/test-faction-manager.js",
  "framework/tests/test-faction-access.js",
  "framework/tests/test-target-execution-decision.js",
  "framework/tests/test-tactical-manager-transitions.js",
  "framework/tests/test-infrastructure-upgrade-analyzer.js",
  "framework/tests/test-infrastructure-strategic-opportunity-evaluator.js",
  "framework/tests/test-infrastructure-strategic-execution-adapter.js",
  "framework/tests/test-prepare-engine.js",
  "framework/tests/test-purchased-server-executor.js",
  "framework/tests/test-purchased-server-planner.js",
  "framework/tests/test-progress-hacking-target.js",
  "framework/tests/test-progress-analyzer.js",
  "framework/tests/test-ram-allocator.js",
  "framework/tests/test-run-state-machine.js",
  "framework/tests/test-run-progression-cycle.js",
  "framework/tests/test-runtime-capability.js",
  "framework/tests/test-strategic-comparison-policy.js",
  "framework/tests/test-strategic-advisory-cycle.js",
  "framework/tests/test-strategic-decision-engine.js",
  "framework/tests/test-strategic-execution-gateway.js",
  "framework/tests/test-strategic-execution-readiness.js",
  "framework/tests/test-strategic-objective-cycle.js",
  "framework/tests/test-strategic-objective-resolver.js",
  "framework/tests/test-strategic-runtime-scheduler.js",
  "framework/tests/test-strategic-runtime-input-assembler.js",
  "framework/tests/test-strategic-runtime-coordinator.js",
  "framework/tests/test-strategic-runtime-history-store.js",
  "framework/tests/test-strategic-runtime-history-renderer.js",
  "framework/tests/test-strategic-runtime-readiness-input-assembler.js",
  "framework/tests/test-strategic-runtime-readiness-coordinator.js",
  "framework/tests/test-strategic-runtime-approval-policy.js",
  "framework/tests/test-strategic-runtime-execution-coordinator.js",
  "framework/tests/test-strategy-models.js",
  "framework/tests/test-autopilot-strategic-integration.js",
  "framework/tests/test-autopilot-strategic-history.js",
  "framework/tests/test-autopilot-strategic-readiness.js",
  "framework/tests/test-autopilot-strategic-execution.js",
  "framework/tests/test-autopilot-early-game.js",
  "framework/tests/test-autopilot-access-integration.js",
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
      const requiredRam = ns.getScriptRam(script, "home");
      const freeRam = ns.getServerMaxRam("home") - ns.getServerUsedRam("home");
      const reason = requiredRam > freeRam
        ? `insufficient RAM: needs ${formatRam(requiredRam)}, free ${formatRam(freeRam)}`
        : `startup failed despite enough reported RAM: required ${formatRam(requiredRam)}, free ${formatRam(freeRam)}; check missing transitive imports or parse errors`;

      ns.tprint(`[TEST][FAIL] Could not start ${script} | ${reason}`);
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

function formatRam(ram: number): string {
  if (ram >= 1024) {
    return `${(ram / 1024).toFixed(2)}TB`;
  }

  return `${ram.toFixed(2)}GB`;
}
