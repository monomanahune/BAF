import type { NS } from "@ns";
import { ensureOptionalRuntime } from "../managers/optional-runtime-manager";
import { assert } from "./access-test-fixtures";

export async function main(ns: NS): Promise<void> {
  const autopilot = source(ns, "autopilot-v2");
  const accessRuntime = source(ns, "access-runtime");
  const capacityRuntime = source(ns, "access-capacity-runtime");
  const manager = source(ns, "framework/managers/access-acquisition-manager");
  const capacityManager = source(ns, "framework/managers/access-runtime-capacity-manager");
  const engine = source(ns, "framework/progression/access-acquisition-engine");

  assert(autopilot.includes("ensureOptionalRuntime") && autopilot.includes("access-runtime.js"), "Autopilot must supervise the isolated access runtime through the existing execution pipeline.");
  assert(autopilot.includes("ACCESS_RUNTIME_SUPERVISION_INTERVAL_MS"), "Access supervision cadence must be explicit and distinct.");
  assert(autopilot.includes("access-capacity-runtime.js"), "Autopilot must supervise the isolated capacity prerequisite when access runtime cannot fit.");
  assert(autopilot.includes("homeReservedRam: HOME_RESERVED_RAM"), "Access runtime launch must preserve Home reserve.");
  assert(!autopilot.includes("singularity.purchaseTor") && !autopilot.includes("singularity.purchaseProgram"), "Autopilot must not import direct Singularity mutation.");
  assert(accessRuntime.includes("AccessAcquisitionManager") && accessRuntime.includes("observationIntervalMs"), "Specialized access runtime must own only its explicit domain cadence.");
  assert(capacityRuntime.includes("AccessRuntimeCapacityManager") && capacityRuntime.includes("observationIntervalMs"), "Capacity prerequisite must wait outside the tactical Autopilot loop.");
  assert(capacityManager.includes("executePurchasedServerPlan") && capacityManager.includes("actionsRequested === 1"), "Capacity mutation must reuse the purchased-server executor and verify one exact action.");
  assert(!autopilot.includes("cloud.purchaseServer"), "Autopilot must not perform purchased-server mutation directly.");
  assert(manager.includes("runRootExpansion") && manager.includes("observationAfterRoot"), "Successful acquisition must rerun RootEngine and reobserve.");
  assert(!engine.includes("farm.js") && !engine.includes("farm-xp.js") && !engine.includes("ns.exec"), "Purchase engine must never launch tactical workers.");
  for (const forbidden of ["FunctionalRecoveryCoordinator", "WorkflowEngine", "StepRegistry", "GangManager", "second Autopilot"]) {
    assert(!autopilot.includes(forbidden) && !accessRuntime.includes(forbidden) && !capacityRuntime.includes(forbidden) && !manager.includes(forbidden) && !capacityManager.includes(forbidden), `Forbidden recovery architecture found: ${forbidden}.`);
  }
  await testExternalRuntimeLaunch();

  ns.tprint("[TEST][PASS] autopilot-access-integration: isolated cadence, exact access manager, RootEngine handoff, no direct workers or forbidden coordinator");
  ns.tprint("[TEST] autopilot-access-integration: 1/1 PASS.");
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
