import type { NS } from "@ns";
import { createBatchPlan } from "../framework/common/scheduler";

export async function main(ns: NS): Promise<void> {

  const target = String(ns.args[0] ?? "n00dles");

  const plan = createBatchPlan(ns, target);

  ns.tprint(`Target: ${target}`);

//   ns.tprint(`Hack delay    : ${ns.format.time(plan.hackDelay)}`);
//   ns.tprint(`Weaken1 delay : ${ns.format.time(plan.weaken1Delay)}`);
//   ns.tprint(`Grow delay    : ${ns.format.time(plan.growDelay)}`);
//   ns.tprint(`Weaken2 delay : ${ns.format.time(plan.weaken2Delay)}`);
ns.tprint(`Hack delay ms    : ${plan.hackDelay}`);
ns.tprint(`Weaken1 delay ms : ${plan.weaken1Delay}`);
ns.tprint(`Grow delay ms    : ${plan.growDelay}`);
ns.tprint(`Weaken2 delay ms : ${plan.weaken2Delay}`);

  ns.tprint(`Hack time     : ${ns.format.time(plan.hackTime)}`);
  ns.tprint(`Grow time     : ${ns.format.time(plan.growTime)}`);
  ns.tprint(`Weaken time   : ${ns.format.time(plan.weakenTime)}`);

  
}
