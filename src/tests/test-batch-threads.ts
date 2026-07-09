import type { NS } from "@ns";
import { calculateBatchThreads } from "../framework/common/batching";

export async function main(ns: NS): Promise<void> {
  const target = String(ns.args[0] ?? "n00dles");
  const hackRatio = Number(ns.args[1] ?? 0.05);

  const threads = calculateBatchThreads(ns, target, {
    hackMoneyRatio: hackRatio,
  });

  ns.tprint(`Target: ${target}`);
  ns.tprint(`Hack ratio target : ${ns.format.percent(hackRatio)}`);
  ns.tprint(`Hack ratio actual : ${ns.format.percent(threads.hackPercent)}`);

  ns.tprint(`Hack threads      : ${threads.hackThreads}`);
  ns.tprint(`Weaken1 threads   : ${threads.weaken1Threads}`);
  ns.tprint(`Grow threads      : ${threads.growThreads}`);
  ns.tprint(`Weaken2 threads   : ${threads.weaken2Threads}`);

  ns.tprint(`Grow multiplier   : ${threads.growMultiplier.toFixed(4)}`);

  ns.tprint(`Hack sec inc      : ${threads.hackSecurityIncrease.toFixed(4)}`);
  ns.tprint(`W1 sec decrease   : ${threads.weaken1SecurityDecrease.toFixed(4)}`);
  ns.tprint(`Grow sec inc      : ${threads.growSecurityIncrease.toFixed(4)}`);
  ns.tprint(`W2 sec decrease   : ${threads.weaken2SecurityDecrease.toFixed(4)}`);

  const totalRam =
    threads.hackThreads * ns.getScriptRam("hack-once.js", "home") +
    threads.weaken1Threads * ns.getScriptRam("weaken-once.js", "home") +
    threads.growThreads * ns.getScriptRam("grow-once.js", "home") +
    threads.weaken2Threads * ns.getScriptRam("weaken-once.js", "home");

  ns.tprint(`Estimated RAM     : ${ns.format.ram(totalRam)}`);
}
