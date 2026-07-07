import type { NS } from "@ns";
import { scheduleThreads } from "../scheduler/thread-scheduler";
import { executeSchedule } from "../scheduler/thread-executor";

export async function runShareEngine(
  ns: NS,
  ramBudget: number,
  homeReservedRam: number
): Promise<number> {
  const script = "share-ram-loop.js";
  const scriptRam = ns.getScriptRam(script, "home");

  if (scriptRam <= 0 || ramBudget <= 0) {
    return 0;
  }

  const requestedThreads = Math.floor(ramBudget / scriptRam);

  if (requestedThreads <= 0) {
    return 0;
  }

  const schedule = scheduleThreads(ns, {
    script,
    requestedThreads,
    homeReservedRam,
    includeHome: true,
  });

  const launched = await executeSchedule(ns, schedule, script, []);

  ns.print(
    `[SHARE] ${ns.format.number(launched)}/${ns.format.number(requestedThreads)} threads`
  );

  return launched;
}