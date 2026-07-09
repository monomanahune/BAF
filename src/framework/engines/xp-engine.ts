import type { NS } from "@ns";
import type { RamBudget } from "../scheduler/ram-allocator";
import { getRamBudgetTotal } from "../scheduler/ram-allocator";
import {
  scheduleThreads,
} from "../scheduler/thread-scheduler";
import { executeSchedule } from "../scheduler/thread-executor";

export async function runXpEngine(
  ns: NS,
  target: string,
  ramBudget: RamBudget,
  homeReservedRam: number
): Promise<number> {
  const script = "farm-xp.js";
  const scriptRam = ns.getScriptRam(script, "home");
  const totalRam = getRamBudgetTotal(ramBudget);

  if (scriptRam <= 0 || totalRam <= 0) return 0;

  const requestedThreads = Math.floor(totalRam / scriptRam);
  if (requestedThreads <= 0) return 0;

  const schedule = scheduleThreads(ns, {
    script,
    requestedThreads,
    homeReservedRam,
    includeHome: true,
    ramBudget,
  });

  return await executeSchedule(ns, schedule, script, [target]);
}
