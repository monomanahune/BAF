import type { NS, ProcessInfo } from "@ns";
import { createBootstrapConfiguration } from "../bootstrap/bootstrap-config.js";
import type {
  BootstrapCapabilityId,
  BootstrapCapabilityObservation,
  BootstrapConfiguration,
  BootstrapFactStatus,
  BootstrapObservation,
  BootstrapServerObservation,
} from "../bootstrap/bootstrap-model.js";

export const TEST_NOW = 10_000;

const CAPABILITIES: readonly BootstrapCapabilityId[] = [
  "network-discovery-available",
  "root-engine-available",
  "port-opener-available",
  "network-expansion-complete",
  "lightweight-worker-launchable",
  "lightweight-worker-active",
  "lightweight-execution-complete",
  "full-autopilot-script-available",
  "full-autopilot-dependencies-available",
  "full-autopilot-ram-available",
  "full-autopilot-active",
  "handoff-cleanup-ready",
];

export function testBootstrapConfiguration(
  overrides: Partial<BootstrapConfiguration> = {}
): BootstrapConfiguration {
  return createBootstrapConfiguration({
    homeReserve: 2,
    maxObservationAgeMs: 500,
    autopilotDependencies: ["dep.js"],
    measuredScripts: [
      "framework/bootstrap/bootstrap-entry.js",
      "farm-xp.js",
      "autopilot-v2.js",
    ],
    ...overrides,
  });
}

export function testBootstrapObservation(
  statuses: Partial<Record<BootstrapCapabilityId, BootstrapFactStatus>> = {},
  overrides: Partial<BootstrapObservation> = {}
): BootstrapObservation {
  const capabilities: readonly BootstrapCapabilityObservation[] = Object.freeze(CAPABILITIES
    .map((capability) => Object.freeze({
      capability,
      status: statuses[capability] ?? "available",
      explanation: `Fixture status for ${capability}.`,
    }))
    .sort((a, b) => a.capability.localeCompare(b.capability)));
  const servers: readonly BootstrapServerObservation[] = Object.freeze([
    Object.freeze({
      hostname: "home",
      rooted: true,
      requiredPorts: 0,
      maxRam: 64,
      usedRam: 12,
      freeRam: 52,
      lightweightWorkerDeployed: true,
      lightweightWorkerActive: statuses["lightweight-worker-active"] === "available",
    }),
    Object.freeze({
      hostname: "n00dles",
      rooted: true,
      requiredPorts: 0,
      maxRam: 4,
      usedRam: 0,
      freeRam: 4,
      lightweightWorkerDeployed: true,
      lightweightWorkerActive: statuses["lightweight-worker-active"] === "available",
    }),
  ]);
  return Object.freeze({
    observedAt: TEST_NOW,
    homeMaxRam: 64,
    homeUsedRam: 12,
    homeFreeRam: 52,
    configuredHomeReserve: 2,
    discoveredServers: Object.freeze(["home", "n00dles"]),
    rootedServers: Object.freeze(["home", "n00dles"]),
    servers,
    portPrograms: Object.freeze([]),
    availablePortPrograms: Object.freeze([]),
    bootstrapProcess: Object.freeze({
      pid: 1,
      host: "home",
      filename: "bootstrap.js",
      threads: 1,
      ramUsage: 5.25,
    }),
    managedProcesses: Object.freeze([]),
    scriptRam: Object.freeze([
      Object.freeze({ script: "autopilot-v2.js", host: "home", status: "available", ram: 40, explanation: "fixture" }),
      Object.freeze({ script: "farm-xp.js", host: "home", status: "available", ram: 1.75, explanation: "fixture" }),
      Object.freeze({ script: "framework/bootstrap/bootstrap-entry.js", host: "home", status: "available", ram: 5.25, explanation: "fixture" }),
    ]),
    autopilotDependencies: Object.freeze([
      Object.freeze({ script: "dep.js", host: "home", status: "available", ram: 1.6, explanation: "fixture" }),
    ]),
    capabilities,
    warnings: Object.freeze([]),
    errors: Object.freeze([]),
    ...overrides,
  });
}

export interface FakeBootstrapNsState {
  readonly roots: Set<string>;
  readonly files: Map<string, Set<string>>;
  readonly processes: Map<string, ProcessInfo[]>;
  readonly calls: string[];
  nextPid: number;
  execSucceeds: boolean;
}

export function fakeBootstrapNs(
  overrides: Partial<FakeBootstrapNsState> = {}
): { readonly ns: NS; readonly state: FakeBootstrapNsState } {
  const state: FakeBootstrapNsState = {
    roots: overrides.roots ?? new Set(["home", "n00dles"]),
    files: overrides.files ?? new Map([
      ["home", new Set(["farm-xp.js", "autopilot-v2.js", "dep.js", "framework/bootstrap/bootstrap-entry.js"])],
      ["n00dles", new Set(["farm-xp.js"])],
    ]),
    processes: overrides.processes ?? new Map([["home", []], ["n00dles", []]]),
    calls: overrides.calls ?? [],
    nextPid: overrides.nextPid ?? 100,
    execSucceeds: overrides.execSucceeds ?? true,
  };
  const ram = (script: string): number => script === "autopilot-v2.js" ? 40 : script === "farm-xp.js" ? 1.75 : script.includes("bootstrap-entry") ? 5.25 : 1.6;
  const ns = {
    args: [],
    scan: (host: string) => host === "home" ? ["foodnstuff", "n00dles"] : ["home"],
    getServerMaxRam: (host: string) => host === "home" ? 64 : 4,
    getServerUsedRam: (host: string) => (state.processes.get(host) ?? []).reduce((sum, process) => sum + ram(process.filename) * process.threads, 0),
    hasRootAccess: (host: string) => state.roots.has(host),
    getServerNumPortsRequired: (host: string) => host === "foodnstuff" ? 1 : 0,
    fileExists: (file: string, host = "home") => state.files.get(host)?.has(file) ?? false,
    getScriptRam: (script: string) => ram(script),
    self: () => ({
      args: [],
      dynamicRamUsage: 1.6,
      filename: "bootstrap.js",
      logs: [],
      offlineExpGained: 0,
      offlineMoneyMade: 0,
      offlineRunningTime: 0,
      onlineExpGained: 0,
      onlineMoneyMade: 0,
      onlineRunningTime: 1,
      parent: 0,
      pid: 1,
      ramUsage: 5.25,
      server: "home",
      tailProperties: null,
      temporary: false,
      threads: 1,
      title: "bootstrap.js",
    }),
    ps: (host: string) => [...(state.processes.get(host) ?? [])],
    scp: async (script: string, host: string) => {
      state.calls.push(`scp:${script}:${host}`);
      const files = state.files.get(host) ?? new Set<string>();
      files.add(script);
      state.files.set(host, files);
      return true;
    },
    exec: (script: string, host: string, threads: number, ...args: Array<string | number | boolean>) => {
      state.calls.push(`exec:${script}:${host}`);
      if (!state.execSucceeds) return 0;
      const pid = state.nextPid++;
      const values = state.processes.get(host) ?? [];
      values.push({ filename: script, threads, args, pid, temporary: false });
      state.processes.set(host, values);
      return pid;
    },
    spawn: (script: string, options: number | { threads?: number; spawnDelay?: number } = 1, ...args: Array<string | number | boolean>) => {
      state.calls.push(`spawn:${script}:home`);
      if (!state.execSucceeds) throw new Error("spawn failed");
      const threads = typeof options === "number" ? options : options.threads ?? 1;
      const pid = state.nextPid++;
      const values = state.processes.get("home") ?? [];
      values.push({ filename: script, threads, args, pid, temporary: false });
      state.processes.set("home", values);
    },
    isRunning: (pid: number) => [...state.processes.values()].some((values) => values.some((process) => process.pid === pid)),
    kill: (pid: number) => {
      state.calls.push(`kill:${pid}`);
      for (const [host, values] of state.processes) {
        const remaining = values.filter((process) => process.pid !== pid);
        if (remaining.length !== values.length) {
          state.processes.set(host, remaining);
          return true;
        }
      }
      return false;
    },
    brutessh: (host: string) => state.calls.push(`brutessh:${host}`),
    ftpcrack: (host: string) => state.calls.push(`ftpcrack:${host}`),
    relaysmtp: (host: string) => state.calls.push(`relaysmtp:${host}`),
    httpworm: (host: string) => state.calls.push(`httpworm:${host}`),
    sqlinject: (host: string) => state.calls.push(`sqlinject:${host}`),
    nuke: (host: string) => { state.calls.push(`nuke:${host}`); state.roots.add(host); return true; },
  } as unknown as NS;
  return { ns, state };
}

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, received ${String(actual)}.`);
}

export async function runBootstrapTests(
  ns: NS,
  suite: string,
  tests: readonly Readonly<{ name: string; run: () => void | Promise<void> }>[]
): Promise<void> {
  let failures = 0;
  for (const test of tests) {
    try {
      await test.run();
      ns.tprint(`[TEST][PASS] ${suite}: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] ${suite}: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures > 0) throw new Error(`${failures} ${suite} test(s) failed.`);
  ns.tprint(`[TEST] ${suite}: ${tests.length}/${tests.length} PASS.`);
}
