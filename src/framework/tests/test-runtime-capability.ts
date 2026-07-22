import type { NS } from "@ns";
import {
  getRuntimeCapability,
  hasRicherTacticalCapability,
  observeRuntimeCapabilities,
} from "../context/runtime-capability";

export async function main(ns: NS): Promise<void> {
  const low = observeRuntimeCapabilities(fakeNs(16, 15), { homeReservedRam: 0, observedAt: 1 });
  assertEqual(getRuntimeCapability(low, "distributed-lightweight-execution")?.available, false, "Low free RAM must block fallback.");
  assertEqual(hasRicherTacticalCapability(low), false, "Low free RAM must not expose richer tactical execution.");

  const intermediate = observeRuntimeCapabilities(fakeNs(16, 12), { homeReservedRam: 0, observedAt: 2 });
  assertEqual(getRuntimeCapability(intermediate, "target-preparation")?.available, true, "Preparation must activate independently.");
  assertEqual(getRuntimeCapability(intermediate, "normal-money-execution")?.available, false, "Money engine must remain unavailable below its own cost.");
  assertEqual(getRuntimeCapability(intermediate, "normal-xp-execution")?.available, true, "XP engine must activate at its own cost.");

  const moneyReady = observeRuntimeCapabilities(fakeNs(16, 8), { homeReservedRam: 0, observedAt: 3 });
  assertEqual(getRuntimeCapability(moneyReady, "normal-money-execution")?.available, true, "Money engine must activate after RAM increases.");

  const reclaimed = observeRuntimeCapabilities(fakeNs(16, 14, true), {
    homeReservedRam: 0,
    reclaimableScripts: ["loop.js"],
    observedAt: 4,
  });
  assertEqual(reclaimed.availableRootedRam, 4, "Managed fallback RAM must be reclaimable during capability re-observation.");
  assertEqual(reclaimed.hosts[0]?.reclaimableRam, 2, "Host diagnostics must expose reclaimable RAM.");

  const source = ns.read("autopilot-v2.js") || ns.read("autopilot-v2.ts");
  if (source.includes('from "./progression-runtime"') || source.includes('from "./framework/progression/access-capability-repository"')) {
    throw new Error("Expensive Singularity implementation imports must not enter the tactical Autopilot graph.");
  }

  ns.tprint("[TEST] runtime-capability: 9/9 PASS.");
}

function fakeNs(maxRam: number, usedRam: number, fallbackRunning = false): NS {
  const scripts: Record<string, number> = {
    "loop.js": 2,
    "grow-once.js": 2,
    "weaken-once.js": 2,
    "farm.js": 2,
    "farm-xp.js": 2,
    "hack-once.js": 2,
    "strategic-runtime.js": 20,
    "progression-runtime.js": 30,
    "access-runtime.js": 12,
  };
  return {
    scan: () => [],
    hasRootAccess: () => true,
    getServerMaxRam: () => maxRam,
    getServerUsedRam: () => usedRam,
    ps: () => fallbackRunning
      ? [{ filename: "loop.js", threads: 1, args: ["target"], pid: 1 }]
      : [],
    fileExists: (script: string) => script in scripts,
    getScriptRam: (script: string) => scripts[script] ?? 0,
  } as unknown as NS;
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
}
