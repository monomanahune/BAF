import type { NS } from "@ns";
import { resolveHackingLevelTarget } from "../progress/hacking-target";

export async function main(ns: NS): Promise<void> {
  runExplicitTargetTest();
  runWorldDaemonTargetTest();
  runBitNodeMultiplierTargetTest();
  runFallbackTargetTest();

  ns.tprint("Progress hacking target regression test passed.");
}

function runExplicitTargetTest(): void {
  const target = resolveHackingLevelTarget(fakeNs({ worldDaemonRequiredLevel: 4500 }), "5000");

  if (target.value !== 5000 || target.source !== "explicit") {
    throw new Error(`Expected explicit target 5000, got ${target.value}/${target.source}.`);
  }
}

function runWorldDaemonTargetTest(): void {
  const target = resolveHackingLevelTarget(fakeNs({ worldDaemonRequiredLevel: 4500 }), undefined);

  if (target.value !== 4500 || target.source !== "world-daemon") {
    throw new Error(`Expected WorldDaemon target 4500, got ${target.value}/${target.source}.`);
  }
}

function runBitNodeMultiplierTargetTest(): void {
  const target = resolveHackingLevelTarget(fakeNs({
    worldDaemonRequiredLevel: null,
    worldDaemonDifficulty: 1.5,
  }), undefined);

  if (target.value !== 4500 || target.source !== "bitnode-multiplier") {
    throw new Error(`Expected BitNode multiplier target 4500, got ${target.value}/${target.source}.`);
  }
}

function runFallbackTargetTest(): void {
  const target = resolveHackingLevelTarget(fakeNs({
    worldDaemonRequiredLevel: null,
    worldDaemonDifficulty: null,
  }), undefined);

  if (target.value !== 9000 || target.source !== "fallback") {
    throw new Error(`Expected fallback target 9000, got ${target.value}/${target.source}.`);
  }
}

function fakeNs(options: {
  worldDaemonRequiredLevel: number | null;
  worldDaemonDifficulty?: number | null;
}): NS {
  return {
    getServerRequiredHackingLevel: () => {
      if (options.worldDaemonRequiredLevel === null) {
        throw new Error("WorldDaemon unavailable.");
      }

      return options.worldDaemonRequiredLevel;
    },
    getBitNodeMultipliers: () => {
      if (options.worldDaemonDifficulty === null) {
        throw new Error("BitNode multipliers unavailable.");
      }

      return {
        WorldDaemonDifficulty: options.worldDaemonDifficulty ?? 1,
      };
    },
  } as unknown as NS;
}
