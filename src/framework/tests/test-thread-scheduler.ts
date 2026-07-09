import type { NS } from "@ns";
import { createRamBudget } from "../scheduler/ram-allocator";
import {
  getMaxThreads,
  scheduleThreads,
} from "../scheduler/thread-scheduler";

export async function main(ns: NS): Promise<void> {
  runRoleSliceIsolationRegressionTest();

  const script = String(ns.args[0] ?? "farm-xp.js");
  const homeReservedRam = Number(ns.args[1] ?? 32);

  const maxThreads = getMaxThreads(ns, script, homeReservedRam);

  ns.tprint(`Script: ${script}`);
  ns.tprint(`Max threads: ${ns.format.number(maxThreads)}`);

  const schedule = scheduleThreads(ns, {
    script,
    requestedThreads: maxThreads,
    homeReservedRam,
    includeHome: true,
  });

  ns.tprint(
    `Allocated: ${ns.format.number(schedule.allocatedThreads)}/${ns.format.number(schedule.requestedThreads)}`
  );

  for (const item of schedule.allocations.slice(0, 20)) {
    ns.tprint(`${item.host}: ${ns.format.number(item.threads)} threads`);
  }
}

function runRoleSliceIsolationRegressionTest(): void {
  const fakeNs = {
    getScriptRam: () => 2,
    getServerMaxRam: () => 64,
    getServerUsedRam: () => 0,
  } as unknown as NS;

  const xpBudget = createRamBudget([{ host: "xp-host", ram: 8 }]);
  const shareBudget = createRamBudget([{ host: "share-host", ram: 8 }]);

  const xpSchedule = scheduleThreads(fakeNs, {
    script: "farm-xp.js",
    requestedThreads: 4,
    homeReservedRam: 0,
    includeHome: true,
    ramBudget: xpBudget,
  });

  const shareSchedule = scheduleThreads(fakeNs, {
    script: "share-ram-loop.js",
    requestedThreads: 4,
    homeReservedRam: 0,
    includeHome: true,
    ramBudget: shareBudget,
  });

  if (xpSchedule.allocations.some((allocation) => allocation.host !== "xp-host")) {
    throw new Error("XP scheduler used a non-XP RAM slice.");
  }

  if (shareSchedule.allocations.some((allocation) => allocation.host !== "share-host")) {
    throw new Error("Share scheduler used a non-share RAM slice.");
  }

  if (xpSchedule.allocations.some((allocation) => allocation.host === "share-host")) {
    throw new Error("XP scheduler used a Share RAM slice.");
  }

  if (shareSchedule.allocations.some((allocation) => allocation.host === "xp-host")) {
    throw new Error("Share scheduler used an XP RAM slice.");
  }
}
