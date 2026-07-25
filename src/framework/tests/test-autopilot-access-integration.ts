import type { NS } from "@ns";
import { ensureOptionalRuntime } from "../managers/optional-runtime-manager";
import { stopManagedRuntimeScriptsOnHost } from "../managers/runtime-manager";
import { assert } from "./access-test-fixtures";

export async function main(ns: NS): Promise<void> {
  const autopilot = source(ns, "autopilot-v2");
  const accessRuntime = source(ns, "access-runtime");
  const capacityRuntime = source(ns, "access-capacity-runtime");
  const manager = source(ns, "framework/managers/access-acquisition-manager");
  const capacityManager = source(ns, "framework/managers/access-runtime-capacity-manager");
  const engine = source(ns, "framework/progression/access-acquisition-engine");
  const diagnostic = source(ns, "framework/tools/access-expansion");

  assert(autopilot.includes("ensureOptionalRuntime") && autopilot.includes("access-runtime.js"), "Autopilot must supervise the isolated access runtime through the existing execution pipeline.");
  assert(autopilot.includes("ACCESS_RUNTIME_SUPERVISION_INTERVAL_MS"), "Access supervision cadence must be explicit and distinct.");
  assert(autopilot.includes("access-capacity-runtime.js"), "Autopilot must supervise the isolated capacity prerequisite when access runtime cannot fit.");
  assert(autopilot.includes("homeReservedRam: HOME_RESERVED_RAM"), "Access runtime launch must preserve Home reserve.");
  assert(!autopilot.includes("singularity.purchaseTor") && !autopilot.includes("singularity.purchaseProgram"), "Autopilot must not import direct Singularity mutation.");
  assert(accessRuntime.includes("AccessAcquisitionManager") && accessRuntime.includes("observationIntervalMs"), "Specialized access runtime must own only its explicit domain cadence.");
  assert(capacityRuntime.includes("AccessRuntimeCapacityManager") && capacityRuntime.includes("observationIntervalMs"), "Capacity prerequisite must wait outside the tactical Autopilot loop.");
  assert(capacityManager.includes("executePurchasedServerPlan") && capacityManager.includes("actionsRequested === 1"), "Capacity mutation must reuse the purchased-server executor and verify one exact action.");
  assert(diagnostic.includes("AccessRecoveryEvidenceStore") && !diagnostic.includes("AccessCapabilityRepository"), "The consolidated diagnostic must read persisted access observations without importing the expensive Singularity repository.");
  assert(diagnostic.includes("ns.hasTorRouter()") && !diagnostic.includes("ns.scan(\"home\").includes(\"darkweb\")"), "The diagnostic must use the authoritative TOR ownership API.");
  assert(!diagnostic.includes("ns.write") && !diagnostic.includes("purchaseTor") && !diagnostic.includes("purchaseProgram"), "The consolidated diagnostic must remain read-only.");
  assert(!autopilot.includes("cloud.purchaseServer"), "Autopilot must not perform purchased-server mutation directly.");
  assert(manager.includes("runRootExpansion") && manager.includes("observationAfterRoot"), "Successful acquisition must rerun RootEngine and reobserve.");
  assert(!engine.includes("farm.js") && !engine.includes("farm-xp.js") && !engine.includes("ns.exec"), "Purchase engine must never launch tactical workers.");
  for (const forbidden of ["FunctionalRecoveryCoordinator", "WorkflowEngine", "StepRegistry", "GangManager", "second Autopilot"]) {
    assert(!autopilot.includes(forbidden) && !accessRuntime.includes(forbidden) && !capacityRuntime.includes(forbidden) && !manager.includes(forbidden) && !capacityManager.includes(forbidden), `Forbidden recovery architecture found: ${forbidden}.`);
  }
  await testExternalRuntimeLaunch();
  await testManagedRuntimeReclaim();

  ns.tprint("[TEST][PASS] autopilot-access-integration: isolated cadence, managed-host reclaim, exact access manager, RootEngine handoff, no direct workers or forbidden coordinator");
  ns.tprint("[TEST] autopilot-access-integration: 2/2 PASS.");
}

async function testManagedRuntimeReclaim(): Promise<void> {
  const processes: Record<string, { filename: string; threads: number; args: (string | number | boolean)[]; pid: number }[]> = {
    home: [],
    capacity: [
      { filename: "farm-xp.js", threads: 50, args: ["target"], pid: 7 },
      { filename: "manual-user-process.js", threads: 10, args: [], pid: 8 },
    ],
  };
  const fixture = {
    scan: (host: string) => host === "home" ? ["capacity"] : ["home"],
    hasRootAccess: () => true,
    ps: (host: string) => processes[host] ?? [],
    getScriptRam: (script: string) => script === "access-runtime.js" ? 84.55 : 1.75,
    fileExists: () => true,
    getServerMaxRam: (host: string) => host === "capacity" ? 128 : 32,
    getServerUsedRam: (host: string) => processes[host]?.reduce(
      (total, process) => total + (process.filename === "access-runtime.js" ? 84.55 : 1.75) * process.threads,
      0
    ) ?? 0,
    kill: (pid: number) => {
      processes.capacity = processes.capacity.filter((process) => process.pid !== pid);
      return true;
    },
    scp: async () => true,
    exec: (script: string, host: string) => {
      processes[host].push({ filename: script, threads: 1, args: [], pid: 9 });
      return 9;
    },
    tprint: () => undefined,
  } as unknown as NS;
  const request = {
    script: "access-runtime.js",
    args: [],
    homeReservedRam: 32,
    allowExternalHosts: true,
    reclaimableScripts: ["farm-xp.js"],
    explanation: "test reclaim",
  } as const;
  const before = await ensureOptionalRuntime(fixture, request);
  assert(before.status === "reclaim-required" && before.host === "capacity", "Managed tactical RAM must be reclaimable before another server purchase.");
  stopManagedRuntimeScriptsOnHost(fixture, "capacity", ["farm-xp.js"]);
  assert(processes.capacity.some((process) => process.pid === 8), "Reclaim must never stop a non-BAF process on the selected host.");
  const after = await ensureOptionalRuntime(fixture, request);
  assert(after.status === "launched" && after.host === "capacity", "Access runtime must launch on the reclaimed host.");
}

async function testExternalRuntimeLaunch(): Promise<void> {
  const processes: Record<string, { filename: string; threads: number; args: never[]; pid: number }[]> = { home: [], alpha: [] };
  const copied: string[][] = [];
  const fixture = {
    scan: (host: string) => host === "home" ? ["alpha"] : ["home"],
    hasRootAccess: () => true,
    ps: (host: string) => processes[host] ?? [],
    getScriptRam: () => 8,
    fileExists: () => true,
    getServerMaxRam: (host: string) => host === "home" ? 32 : 16,
    getServerUsedRam: (host: string) => host === "home" ? 31 : 0,
    scp: async (files: string | string[]) => { copied.push(typeof files === "string" ? [files] : files); return true; },
    exec: (script: string, host: string) => {
      processes[host].push({ filename: script, threads: 1, args: [], pid: 1 });
      return 1;
    },
    tprint: () => undefined,
  } as unknown as NS;
  const result = await ensureOptionalRuntime(fixture, {
    script: "access-runtime.js",
    dependencies: ["framework/managers/access-acquisition-manager.js"],
    args: [],
    homeReservedRam: 32,
    allowExternalHosts: true,
    explanation: "test",
  });
  assert(result.status === "launched" && result.host === "alpha", "Access runtime must launch on external rooted RAM when Home reserve leaves no room.");
  assert(copied[0]?.includes("framework/managers/access-acquisition-manager.js") === true, "Transitive runtime dependency must be deployed with the entry script.");
}

function source(ns: NS, path: string): string {
  return ns.read(`${path}.js`) || ns.read(`${path}.ts`);
}
