import type { NS } from "@ns";
import { StrategicRuntimeInputAssembler } from "../runtime-integration/strategic-runtime-input-assembler";
import {
  createDefaultStrategicRuntimeConfiguration,
} from "../runtime-integration/strategic-runtime-model";

type TestCase = Readonly<{ name: string; run: () => void }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "complete infrastructure-only input", run: testCompleteInput },
    { name: "missing explicit goal is invalid", run: testMissingGoal },
    { name: "augmentation portfolio absent is partial warning", run: testAugmentationPortfolioAbsent },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] strategic-runtime-input-assembler: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] strategic-runtime-input-assembler: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} strategic runtime input assembler test(s) failed.`);
  }

  ns.tprint(`[TEST] strategic-runtime-input-assembler: ${tests.length}/${tests.length} PASS.`);
}

function testCompleteInput(): void {
  const result = assemble();
  assertEqual(result.goal, "complete-bitnode", "Expected configured goal.");
  assertEqual(result.progressionSnapshot?.worldDaemonRequiredHackingLevel, 9000, "Expected WorldDaemon requirement.");
  assertEqual(result.strategicContext?.strategicGoal, "complete-bitnode", "Expected strategic context goal.");
  assertEqual(result.opportunityEvaluators.length, 1, "Expected infrastructure evaluator only.");
}

function testMissingGoal(): void {
  const result = new StrategicRuntimeInputAssembler(fakeNs(), createDefaultStrategicRuntimeConfiguration({
    goal: null,
  })).assemble({
    assembledAt: 1000,
    runState: "bitnode-rush",
    bottleneck: "money",
  });
  assertEqual(result.status, "invalid", "Missing goal should invalidate input.");
  assertEqual(result.opportunityEvaluators.length, 0, "Invalid input must not create evaluators.");
}

function testAugmentationPortfolioAbsent(): void {
  const result = assemble();
  assertEqual(result.status, "partial", "Missing augmentation portfolio is a partial diagnostic, not a hard failure.");
  assert(result.warnings.some((warning) => warning.code === "augmentation-portfolio-absent"), "Expected explicit augmentation warning.");
}

function assemble() {
  return new StrategicRuntimeInputAssembler(fakeNs(), createDefaultStrategicRuntimeConfiguration()).assemble({
    assembledAt: 1000,
    runState: "bitnode-rush",
    bottleneck: "money",
  });
}

function fakeNs(): NS {
  const server = {
    hasAdminRights: true,
    backdoorInstalled: false,
  };

  return {
    scan: (host: string) => host === "home" ? ["n00dles", "w0r1d_d43m0n"] : ["home"],
    getServer: () => server,
    getServerRequiredHackingLevel: () => 9000,
    getResetInfo: () => ({ currentNode: 5, ownedSF: new Map<number, number>() }),
    getHackingLevel: () => 8000,
    getPlayer: () => ({ factions: ["Daedalus"] }),
    getServerMoneyAvailable: () => 1_000_000_000,
  } as unknown as NS;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, received ${String(actual)}.`);
  }
}
