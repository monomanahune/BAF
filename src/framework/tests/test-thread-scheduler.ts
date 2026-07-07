import type { NS } from "@ns";
import {
  getMaxThreads,
  scheduleThreads,
} from "../scheduler/thread-scheduler";

export async function main(ns: NS): Promise<void> {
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