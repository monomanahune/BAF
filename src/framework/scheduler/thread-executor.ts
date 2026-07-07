import type { NS } from "@ns";
import type { ThreadSchedule } from "../scheduler/thread-scheduler";

export async function executeSchedule(
  ns: NS,
  schedule: ThreadSchedule,
  script: string,
  args: (string | number | boolean)[]
): Promise<number> {
  let launched = 0;

  if (!ns.fileExists(script, "home")) {
    ns.tprint(`[EXEC][ERROR] Missing script ${script}`);
    return 0;
  }

  for (const allocation of schedule.allocations) {
    await ns.scp(script, allocation.host, "home");

    const pid = ns.exec(script, allocation.host, allocation.threads, ...args);

    if (pid === 0) {
      ns.print(
        `[EXEC][WARN] Failed to launch ${script} on ${allocation.host} x${allocation.threads}`
      );
      continue;
    }

    launched += allocation.threads;
  }

  return launched;
}