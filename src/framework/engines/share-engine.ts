import type { NS } from "@ns";
import type { RamBudget } from "../scheduler/ram-allocator";
import { getRamBudgetTotal } from "../scheduler/ram-allocator";
import { scheduleThreads } from "../scheduler/thread-scheduler";
import { executeSchedule } from "../scheduler/thread-executor";

export async function runShareEngine(
  ns: NS,
  ramBudget: RamBudget,
  homeReservedRam: number
): Promise<number> {
  const script = "share-ram-loop.js";
  const scriptRam = ns.getScriptRam(script, "home");
  const totalRam = getRamBudgetTotal(ramBudget);

  if (scriptRam <= 0 || totalRam <= 0) {
    return 0;
  }

  const requestedThreads = Math.floor(totalRam / scriptRam);

  if (requestedThreads <= 0) {
    return 0;
  }

  const schedule = scheduleThreads(ns, {
    script,
    requestedThreads,
    homeReservedRam,
    includeHome: true,
    ramBudget,
  });

  const launched = await executeSchedule(ns, schedule, script, []);

  ns.print(
    `[SHARE] ${ns.format.number(launched)}/${ns.format.number(requestedThreads)} threads`
  );

  return launched;
}
