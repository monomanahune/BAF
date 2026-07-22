import type { NS } from "@ns";
import { executeRequest } from "../core/execution-engine";
import { createRamBudget } from "../scheduler/ram-allocator";

export async function main(ns: NS): Promise<void> {
  const fixture = fakeNs();
  const result = await executeRequest(fixture, {
    role: "xp",
    script: "farm-xp.js",
    threads: 4,
    args: ["target"],
    priority: 100,
  }, {
    homeReservedRam: 0,
    ramBudget: createRamBudget([
      { host: "alpha", ram: 4 },
      { host: "beta", ram: 4 },
    ]),
  });

  assertEqual(result.plannedThreads, 4, "The scheduler must plan all requested threads.");
  assertEqual(result.launchedThreads, 2, "Actual threads must exclude the failed host.");
  assertEqual(result.plannedRam, 8, "Planned RAM must come from the schedule.");
  assertEqual(result.launchedRam, 4, "Actual launched RAM must reflect successful exec calls only.");
  assertEqual(result.plannedHosts.join(","), "alpha,beta", "Both eligible hosts must be planned deterministically.");
  assertEqual(result.launchedHosts.join(","), "beta", "Execution must continue on beta after alpha deployment fails.");
  assertEqual(result.failedHosts[0]?.host, "alpha", "The deployment failure must remain explicit.");

  const reserve = await executeRequest(fixture, {
    role: "xp",
    script: "farm-xp.js",
    threads: 32,
    args: ["target"],
    priority: 100,
  }, {
    homeReservedRam: 16,
    ramBudget: createRamBudget([{ host: "home", ram: 64 }]),
  });
  assertEqual(reserve.plannedThreads, 24, "Home reserve must constrain the planned thread count.");

  ns.tprint("[TEST] execution-engine: 8/8 PASS.");
}

function fakeNs(): NS {
  return {
    getScriptRam: () => 2,
    fileExists: () => true,
    getServerMaxRam: (host: string) => host === "home" ? 64 : 4,
    getServerUsedRam: () => 0,
    scp: async (_script: string, host: string) => host !== "alpha",
    exec: (_script: string, host: string) => host === "beta" || host === "home" ? 1 : 0,
    tprint: () => undefined,
  } as unknown as NS;
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
}
