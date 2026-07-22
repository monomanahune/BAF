import type { NS } from "@ns";
import {
  selectTargetExecutionDecision,
} from "../decision/target-execution-decision";
import type {
  RuntimeCapability,
  RuntimeCapabilityId,
  RuntimeCapabilitySet,
} from "../context/runtime-capability";

export async function main(ns: NS): Promise<void> {
  assertEqual(
    decide(fakeNs({ prepared: false }), capabilities(["target-preparation", "normal-money-execution"])).executionMode,
    "prepare",
    "Unprepared target should select preparation."
  );
  assertEqual(
    decide(fakeNs({ prepared: true }), capabilities(["normal-money-execution"])).executionMode,
    "money-engine",
    "Prepared target should select normal money."
  );
  assertEqual(
    selectTargetExecutionDecision(fakeNs({ prepared: true }), {
      purpose: "xp",
      availableRam: 128,
      capabilities: capabilities(["normal-xp-execution"]),
    }).executionMode,
    "xp-engine",
    "XP purpose should select XP engine."
  );
  assertEqual(
    selectTargetExecutionDecision(fakeNs({ prepared: false }), {
      purpose: "xp",
      availableRam: 128,
      capabilities: capabilities(["target-preparation", "normal-xp-execution"]),
    }).executionMode,
    "prepare",
    "An unprepared XP target must transition through the existing preparation engine."
  );
  assertEqual(
    decide(fakeNs({ prepared: true }), capabilities(["distributed-lightweight-execution"])).executionMode,
    "lightweight-fallback",
    "Fallback should be used only when richer modes are unavailable."
  );
  assertEqual(
    decide(fakeNs({ prepared: true }), capabilities(["normal-money-execution"])).target,
    "omega-net",
    "Target selection must not hard-code foodnstuff."
  );
  assertEqual(
    decide(fakeNs({ prepared: true }), capabilities(["atomic-batch-execution"])).executionMode,
    "batch",
    "A complete affordable atomic group must select batch."
  );

  const previous = selectTargetExecutionDecision(multiTargetNs([["alpha", 10_000_000]]), {
    purpose: "money",
    availableRam: 128,
    capabilities: capabilities(["normal-money-execution"]),
  });
  const held = selectTargetExecutionDecision(multiTargetNs([["beta", 10_500_000], ["alpha", 10_000_000]]), {
    purpose: "money",
    availableRam: 128,
    capabilities: capabilities(["normal-money-execution"]),
    currentDecision: previous,
    minimumTargetImprovementRatio: 0.15,
  });
  assertEqual(held.target, "alpha", "Target hysteresis must retain a valid current target below the configured improvement threshold.");
  assertEqual(held.retainedCurrentTarget, true, "Hysteresis retention must be explicit.");

  const switched = selectTargetExecutionDecision(multiTargetNs([["alpha", 10_000_000], ["beta", 20_000_000]]), {
    purpose: "money",
    availableRam: 128,
    capabilities: capabilities(["normal-money-execution"]),
    currentDecision: previous,
    minimumTargetImprovementRatio: 0.15,
  });
  assertEqual(switched.target, "beta", "Target must change above the configured improvement threshold.");

  const reordered = selectTargetExecutionDecision(multiTargetNs([["beta", 20_000_000], ["alpha", 10_000_000]]), {
    purpose: "money",
    availableRam: 128,
    capabilities: capabilities(["normal-money-execution"]),
  });
  assertEqual(reordered.target, switched.target, "Reordered network inputs must produce the same target.");

  const excluded = selectTargetExecutionDecision(fakeNs({ prepared: true }), {
    purpose: "money",
    availableRam: 1,
    capabilities: capabilities([]),
  });
  assertEqual(excluded.exclusions[0]?.reason, "No affordable compatible execution mode.", "Incompatible candidates must preserve an explicit exclusion reason.");
  ns.tprint("[TEST] target-execution-decision: 12/12 PASS.");
}

function multiTargetNs(targets: readonly (readonly [string, number])[]): NS {
  const money = new Map(targets);
  return {
    scan: (host: string) => host === "home" ? targets.map(([target]) => target) : ["home"],
    hasRootAccess: () => true,
    getServerMaxMoney: (host: string) => money.get(host) ?? 0,
    getServerRequiredHackingLevel: () => 10,
    getHackingLevel: () => 500,
    hackAnalyzeChance: () => 1,
    hackAnalyze: () => 0.01,
    getServerMinSecurityLevel: () => 1,
    getServerSecurityLevel: () => 1,
    getServerMoneyAvailable: (host: string) => money.get(host) ?? 0,
    getHackTime: () => 1_000,
    getGrowTime: () => 3_000,
    getWeakenTime: () => 4_000,
    getScriptRam: (script: string) => script === "farm.js" ? 2 : 1.75,
    weakenAnalyze: () => 0.05,
    growthAnalyze: () => 10,
    hackAnalyzeSecurity: () => 0.002,
    growthAnalyzeSecurity: () => 0.004,
  } as unknown as NS;
}

function decide(ns: NS, set: RuntimeCapabilitySet) {
  return selectTargetExecutionDecision(ns, {
    purpose: "money",
    availableRam: 128,
    capabilities: set,
  });
}

function capabilities(available: readonly RuntimeCapabilityId[]): RuntimeCapabilitySet {
  const ids: readonly RuntimeCapabilityId[] = [
    "distributed-lightweight-execution",
    "target-preparation",
    "normal-money-execution",
    "normal-xp-execution",
    "atomic-batch-execution",
  ];
  return {
    observedAt: 1,
    availableRootedRam: 128,
    eligibleHosts: ["home"],
    hosts: [],
    capabilities: ids.map((id): RuntimeCapability => ({
      id,
      status: available.includes(id) ? "available" : "unavailable",
      available: available.includes(id),
      measuredRamCost: id === "normal-money-execution" ? 6 : 2,
      missingPrerequisites: [],
      reason: "test",
    })),
    warnings: [],
  };
}

function fakeNs(options: { prepared: boolean }): NS {
  return {
    scan: (host: string) => host === "home" ? ["omega-net"] : ["home"],
    hasRootAccess: () => true,
    getServerMaxMoney: (host: string) => host === "omega-net" ? 10_000_000 : 0,
    getServerRequiredHackingLevel: () => 10,
    getHackingLevel: () => 500,
    hackAnalyzeChance: () => 1,
    hackAnalyze: () => 0.01,
    getServerMinSecurityLevel: () => 1,
    getServerSecurityLevel: () => options.prepared ? 1 : 4,
    getServerMoneyAvailable: () => options.prepared ? 10_000_000 : 1_000_000,
    getHackTime: () => 1_000,
    getGrowTime: () => 3_000,
    getWeakenTime: () => 4_000,
    getScriptRam: (script: string) => script === "farm.js" ? 2 : 1.75,
    weakenAnalyze: () => 0.05,
    growthAnalyze: () => 10,
    hackAnalyzeSecurity: () => 0.002,
    growthAnalyzeSecurity: () => 0.004,
  } as unknown as NS;
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
}
