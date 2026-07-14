import type { NS } from "@ns";
import { EarlyGameCapabilityObserver } from "../early-game/early-game-capability-observer";

export async function main(ns: NS): Promise<void> {
  const calls: string[] = [];
  const fake = fakeNs(calls);
  const observation = new EarlyGameCapabilityObserver(fake).observe({
    homeReserve: 4,
    managedMarker: "--baf-early-game-managed",
    workerScripts: ["farm-xp.js", "loop.js"],
    normalRuntimeScripts: ["autopilot-v2.js", "farm-xp.js", "loop.js"],
    observedAt: 123,
  });

  assertEqual(observation.homeMaxRam, 16, "Expected home RAM.");
  assertEqual(observation.rootedServers.includes("foodnstuff"), true, "Expected rooted host.");
  assertEqual(observation.rootableServers.includes("nectar-net"), true, "Expected rootable host.");
  assertEqual(observation.managedProcesses.length, 1, "Expected managed worker.");
  assertEqual(observation.currentTarget, "foodnstuff", "Expected current target.");
  assertEqual(observation.scriptRam.find((entry) => entry.script === "farm-xp.js")?.available, true, "Expected worker available.");
  assertEqual(calls.some((call) => call.startsWith("nuke") || call.startsWith("exec") || call.startsWith("scp") || call.startsWith("kill")), false, "Observer must not mutate.");

  ns.tprint("[TEST][PASS] early-game-capability-observer: observation facts and read-only behavior");
  ns.tprint("[TEST] early-game-capability-observer: 1/1 PASS.");
}

function fakeNs(calls: string[]): NS {
  const servers = ["home", "foodnstuff", "nectar-net"];
  return {
    scan: (host: string) => host === "home" ? ["foodnstuff", "nectar-net"] : ["home"],
    fileExists: (file: string, host?: string) => {
      if (host && host !== "home") return file === "farm-xp.js" && host === "foodnstuff";
      return ["farm-xp.js", "loop.js", "autopilot-v2.js", "BruteSSH.exe"].includes(file);
    },
    getScriptRam: (script: string) => script === "loop.js" ? 5.25 : script === "autopilot-v2.js" ? 45 : 1.75,
    getServerMaxRam: (host: string) => host === "home" ? 16 : 8,
    getServerUsedRam: (host: string) => host === "home" ? 2 : 0,
    getServerNumPortsRequired: (host: string) => host === "nectar-net" ? 1 : 0,
    getServerRequiredHackingLevel: () => 1,
    getServerMaxMoney: (host: string) => host === "home" ? 0 : 100_000,
    hasRootAccess: (host: string) => host !== "nectar-net",
    getHackingLevel: () => 10,
    ps: (host: string) => host === "foodnstuff" ? [{
      filename: "farm-xp.js",
      threads: 2,
      args: ["foodnstuff", "--baf-early-game-managed", "xp"],
      pid: 10,
    }] : [],
    brutessh: (host: string) => calls.push(`brutessh:${host}`),
    nuke: (host: string) => { calls.push(`nuke:${host}`); return true; },
    exec: (...args: unknown[]) => { calls.push(`exec:${String(args[0])}`); return 1; },
    scp: async (...args: unknown[]) => { calls.push(`scp:${String(args[0])}`); return true; },
    kill: (pid: number) => { calls.push(`kill:${pid}`); return true; },
  } as unknown as NS;
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
}
